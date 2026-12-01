//! The termination signals `serve` is stopped by, heard from before the first boot step.
//!
//! One listener for the life of the process. A container runs the server as PID 1, where the
//! kernel discards a `SIGTERM` nobody listens for, so a listener installed only once the socket
//! is bound leaves every stop during boot to the runtime's kill timeout. And one listener rather
//! than one per phase, because a signal landing between two would be heard by neither.

use std::io;

use tokio::sync::watch;

/// How many termination signals have arrived.
#[derive(Debug, Clone)]
pub(super) struct Stop {
    heard: watch::Receiver<u32>,
}

impl Stop {
    /// Start listening. Call before anything a stop should be able to interrupt.
    pub(super) fn listen() -> io::Result<Self> {
        let mut signals = Signals::new()?;
        let (count, heard) = watch::channel(0);
        tokio::spawn(async move {
            while signals.recv().await {
                count.send_modify(|signals| *signals += 1);
            }
        });
        Ok(Self { heard })
    }

    /// Resolves once a stop has been asked for.
    pub(super) async fn requested(self) {
        self.reached(1).await;
    }

    /// Resolves once a second signal asks for the stop not to wait.
    pub(super) async fn forced(self) {
        self.reached(2).await;
    }

    async fn reached(mut self, signals: u32) {
        if self
            .heard
            .wait_for(|heard| *heard >= signals)
            .await
            .is_err()
        {
            // The listening task is gone, so nothing more can be heard.
            std::future::pending::<()>().await;
        }
    }
}

/// The platform's termination signals.
#[cfg(unix)]
struct Signals {
    interrupt: tokio::signal::unix::Signal,
    terminate: tokio::signal::unix::Signal,
}

#[cfg(unix)]
impl Signals {
    fn new() -> io::Result<Self> {
        use tokio::signal::unix::{SignalKind, signal};

        Ok(Self {
            interrupt: signal(SignalKind::interrupt())?,
            terminate: signal(SignalKind::terminate())?,
        })
    }

    /// Whether another signal arrived, or no more can.
    async fn recv(&mut self) -> bool {
        tokio::select! {
            heard = self.interrupt.recv() => heard.is_some(),
            heard = self.terminate.recv() => heard.is_some(),
        }
    }
}

/// Ctrl-C alone: only Unix builds are deployed.
#[cfg(not(unix))]
struct Signals;

#[cfg(not(unix))]
impl Signals {
    #[allow(clippy::unnecessary_wraps, reason = "the Unix arm can fail")]
    fn new() -> io::Result<Self> {
        Ok(Self)
    }

    async fn recv(&mut self) -> bool {
        tokio::signal::ctrl_c().await.is_ok()
    }
}
