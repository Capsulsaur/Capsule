//! `capsule-server healthcheck`: ask the local listener whether it is alive.
//!
//! The container image has no shell and no HTTP client, so its health check is this binary. One
//! plain HTTP/1.1 `GET /livez` over a socket: the answer needed is a status line, and the crate's
//! outbound HTTP client would build a TLS stack to read it.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::time::Duration;

use color_eyre::eyre::{Context as _, Result, bail};
use tokio::io::{AsyncReadExt as _, AsyncWriteExt as _};
use tokio::net::TcpStream;

/// How long the whole exchange may take.
pub(super) const TIMEOUT: Duration = Duration::from_secs(2);

/// The bytes of `HTTP/1.1 200`, which is all of the answer that is read.
const STATUS_LINE: usize = 12;

/// Where a server bound to `listen` is reached from its own host.
///
/// An unspecified address is every interface, so loopback is one of them.
pub(super) fn target(listen: SocketAddr) -> SocketAddr {
    let ip = match listen.ip() {
        IpAddr::V4(ip) if ip.is_unspecified() => IpAddr::V4(Ipv4Addr::LOCALHOST),
        IpAddr::V6(ip) if ip.is_unspecified() => IpAddr::V6(Ipv6Addr::LOCALHOST),
        ip => ip,
    };
    SocketAddr::new(ip, listen.port())
}

/// Succeeds when the server at `address` answers `GET /livez` with `200` within [`TIMEOUT`].
pub(super) async fn live(address: SocketAddr) -> Result<()> {
    match tokio::time::timeout(TIMEOUT, ask(address)).await {
        Ok(answer) => answer,
        Err(_) => bail!("{address} did not answer within {TIMEOUT:?}"),
    }
}

/// The exchange, without its deadline.
async fn ask(address: SocketAddr) -> Result<()> {
    let mut stream = TcpStream::connect(address)
        .await
        .with_context(|| format!("connecting to {address}"))?;
    stream
        .write_all(
            format!(
                "GET /livez HTTP/1.1\r\nHost: {address}\r\nAccept: application/json\r\n\
                 Connection: close\r\n\r\n"
            )
            .as_bytes(),
        )
        .await
        .with_context(|| format!("writing to {address}"))?;
    let mut status = [0_u8; STATUS_LINE];
    stream
        .read_exact(&mut status)
        .await
        .with_context(|| format!("reading from {address}"))?;
    if &status != b"HTTP/1.1 200" {
        bail!("{address} answered {:?}", String::from_utf8_lossy(&status));
    }
    Ok(())
}

#[cfg(test)]
mod tests;
