//! Whether this process is able to serve: the readiness behind `GET /readyz`.
//!
//! Liveness needs nothing from here: a process that answers is alive, and [`crate::routes`] says
//! so without asking. Readiness is the conjunction of the [`ReadinessCheck`]s the deployment
//! assembled: the database answers and holds a schema this binary serves, and the blob root is
//! writable.
//!
//! # Safe to expose
//!
//! The routes take no credential, so a stranger may call them as fast as they like. One
//! evaluation is therefore shared by every caller for [`CACHE_FOR`], runs one at a time, and is
//! cut at [`DEADLINE`]. **Why** a server is not ready goes to the log and never to the response.

use std::fmt;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::Duration;

use sea_orm::DatabaseConnection;
use tokio::sync::Mutex;
use tokio::time::Instant;

/// How long one evaluation answers for.
pub const CACHE_FOR: Duration = Duration::from_secs(1);

/// The longest one evaluation may take. Past it the server is not ready.
///
/// Below the database pool's own acquire timeout, so an exhausted pool is reported rather than
/// waited out.
pub const DEADLINE: Duration = Duration::from_secs(2);

/// What a [`ReadinessCheck`] answers: nothing, or why it failed, for the log.
pub type CheckFuture<'a> = Pin<Box<dyn Future<Output = Result<(), String>> + Send + 'a>>;

/// One thing that must hold for this process to serve.
pub trait ReadinessCheck: fmt::Debug + Send + Sync {
    /// A short, stable name for the log.
    fn name(&self) -> &'static str;

    /// Whether it holds now.
    fn check(&self) -> CheckFuture<'_>;
}

/// The database answers, and its schema is one this binary can serve.
///
/// The rule is boot's ([`crate::postgres::verify_schema`]): a schema newer than the binary is
/// served.
#[derive(Debug)]
pub struct DatabaseReady {
    connection: DatabaseConnection,
}

impl DatabaseReady {
    /// A check on `connection`'s pool.
    #[must_use]
    pub fn new(connection: DatabaseConnection) -> Self {
        Self { connection }
    }
}

impl ReadinessCheck for DatabaseReady {
    fn name(&self) -> &'static str {
        "database"
    }

    fn check(&self) -> CheckFuture<'_> {
        Box::pin(async move {
            crate::postgres::verify_schema(&self.connection)
                .await
                .map(|_| ())
                .map_err(|error| error.to_string())
        })
    }
}

/// The blob root exists and this process may write in it.
///
/// Asks the kernel and writes nothing, so a probe never touches the store. A full volume passes:
/// reads and deletes still work there, and taking the server out of service would stop the
/// deletes that free it. A filesystem remounted read-only fails.
#[derive(Debug)]
pub struct BlobRootReady {
    root: std::path::PathBuf,
}

impl BlobRootReady {
    /// A check on `root`.
    #[must_use]
    pub fn new(root: impl Into<std::path::PathBuf>) -> Self {
        Self { root: root.into() }
    }
}

impl ReadinessCheck for BlobRootReady {
    fn name(&self) -> &'static str {
        "blob_root"
    }

    fn check(&self) -> CheckFuture<'_> {
        let root = self.root.clone();
        Box::pin(async move {
            tokio::task::spawn_blocking(move || writable(&root))
                .await
                .map_err(|error| error.to_string())?
                .map_err(|error| error.to_string())
        })
    }
}

/// Whether this process may create entries in `root`.
#[cfg(unix)]
fn writable(root: &std::path::Path) -> std::io::Result<()> {
    use rustix::fs::Access;

    rustix::fs::access(root, Access::WRITE_OK | Access::EXEC_OK)?;
    Ok(())
}

/// Whether `root` is a directory. Only Unix builds are deployed, so only they ask for more.
#[cfg(not(unix))]
fn writable(root: &std::path::Path) -> std::io::Result<()> {
    std::fs::read_dir(root).map(drop)
}

/// The last evaluation, and when it was made.
#[derive(Debug, Clone, Copy)]
struct Evaluated {
    at: Instant,
    ready: bool,
}

/// What the health routes are answered from.
#[derive(Debug, Clone)]
pub struct HealthContext {
    checks: Arc<[Arc<dyn ReadinessCheck>]>,
    /// Held across an evaluation, which is what makes it single-flight.
    last: Arc<Mutex<Option<Evaluated>>>,
}

impl HealthContext {
    /// Ready when every one of `checks` holds.
    #[must_use]
    pub fn new(checks: Vec<Arc<dyn ReadinessCheck>>) -> Self {
        Self {
            checks: checks.into(),
            last: Arc::new(Mutex::new(None)),
        }
    }

    /// Whether this process can serve, at most [`CACHE_FOR`] stale.
    pub async fn ready(&self) -> bool {
        let mut last = self.last.lock().await;
        if let Some(held) = *last
            && held.at.elapsed() < CACHE_FOR
        {
            return held.ready;
        }

        let ready = tokio::time::timeout(DEADLINE, self.evaluate())
            .await
            .unwrap_or_else(|_| {
                tracing::warn!(deadline = ?DEADLINE, "the readiness checks did not finish in time");
                false
            });
        if last.is_some_and(|before| before.ready != ready) {
            tracing::info!(ready, "readiness changed");
        }
        *last = Some(Evaluated {
            at: Instant::now(),
            ready,
        });
        ready
    }

    /// Run every check, logging each that fails.
    async fn evaluate(&self) -> bool {
        let mut ready = true;
        for check in self.checks.iter() {
            if let Err(detail) = check.check().await {
                tracing::warn!(check = check.name(), %detail, "a readiness check failed");
                ready = false;
            }
        }
        tracing::trace!(ready, checks = self.checks.len(), "evaluated readiness");
        ready
    }
}

#[cfg(test)]
mod tests;
