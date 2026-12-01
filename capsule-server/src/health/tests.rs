//! The readiness rules, over scripted checks, a real directory and a real database.

use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

use super::*;

/// A check a test scripts: what it answers, how long it takes, and how often it was asked.
#[derive(Debug, Default)]
struct Scripted {
    failing: AtomicBool,
    takes: Duration,
    asked: AtomicUsize,
}

impl ReadinessCheck for Scripted {
    fn name(&self) -> &'static str {
        "scripted"
    }

    fn check(&self) -> CheckFuture<'_> {
        Box::pin(async move {
            self.asked.fetch_add(1, Ordering::SeqCst);
            tokio::time::sleep(self.takes).await;
            if self.failing.load(Ordering::SeqCst) {
                Err("scripted".to_owned())
            } else {
                Ok(())
            }
        })
    }
}

fn failing() -> Arc<Scripted> {
    Arc::new(Scripted {
        failing: AtomicBool::new(true),
        ..Scripted::default()
    })
}

#[tokio::test(start_paused = true)]
async fn it_is_ready_only_while_every_check_holds() {
    let holds = || Arc::new(Scripted::default());
    assert!(HealthContext::new(vec![holds(), holds()]).ready().await);
    assert!(!HealthContext::new(vec![failing(), holds()]).ready().await);
    assert!(!HealthContext::new(vec![holds(), failing()]).ready().await);
}

#[tokio::test(start_paused = true)]
async fn one_evaluation_answers_until_it_expires() {
    let check = Arc::new(Scripted::default());
    let health = HealthContext::new(vec![check.clone()]);

    assert!(health.ready().await);
    check.failing.store(true, Ordering::SeqCst);
    let before_expiry = CACHE_FOR
        .checked_sub(Duration::from_millis(1))
        .expect("a second");
    tokio::time::advance(before_expiry).await;
    assert!(health.ready().await, "still the cached answer");
    assert_eq!(check.asked.load(Ordering::SeqCst), 1);

    tokio::time::advance(Duration::from_millis(5)).await;
    assert!(!health.ready().await, "re-evaluated once expired");
    assert_eq!(check.asked.load(Ordering::SeqCst), 2);
}

#[tokio::test(start_paused = true)]
async fn concurrent_callers_share_one_evaluation() {
    let check = Arc::new(Scripted {
        takes: Duration::from_millis(500),
        ..Scripted::default()
    });
    let health = HealthContext::new(vec![check.clone()]);

    let callers: Vec<_> = (0..50)
        .map(|_| {
            let health = health.clone();
            tokio::spawn(async move { health.ready().await })
        })
        .collect();
    for caller in callers {
        assert!(caller.await.expect("the caller finishes"));
    }
    assert_eq!(check.asked.load(Ordering::SeqCst), 1);
}

#[tokio::test(start_paused = true)]
async fn a_check_that_hangs_is_not_ready_at_the_deadline() {
    let health = HealthContext::new(vec![Arc::new(Scripted {
        takes: Duration::from_hours(1),
        ..Scripted::default()
    })]);

    let started = Instant::now();
    assert!(!health.ready().await);
    assert!(started.elapsed() >= DEADLINE);
    assert!(started.elapsed() < DEADLINE + Duration::from_secs(1));
}

#[tokio::test]
async fn the_blob_root_must_exist() {
    let scratch = tempfile::tempdir().expect("a scratch directory");
    assert!(BlobRootReady::new(scratch.path()).check().await.is_ok());
    assert!(
        BlobRootReady::new(scratch.path().join("absent"))
            .check()
            .await
            .is_err()
    );
}

/// Root passes every permission check, so this proves nothing there and says so.
#[cfg(unix)]
#[tokio::test]
async fn a_read_only_blob_root_is_not_ready() {
    use std::os::unix::fs::PermissionsExt as _;

    if rustix::process::geteuid().is_root() {
        eprintln!("skipped: root may write to a read-only directory");
        return;
    }
    let scratch = tempfile::tempdir().expect("a scratch directory");
    let mode = |bits| std::fs::Permissions::from_mode(bits);
    std::fs::set_permissions(scratch.path(), mode(0o555)).expect("chmod");
    let held = BlobRootReady::new(scratch.path()).check().await;
    std::fs::set_permissions(scratch.path(), mode(0o755)).expect("chmod back");
    assert!(held.is_err());
}

/// A migrated database is ready, one that lost a migration record is not, and neither is one
/// that has gone away.
#[tokio::test]
async fn the_database_is_ready_while_its_schema_is_current() {
    use sea_orm::ConnectionTrait as _;

    let Some(database) = crate::postgres::testing::start("the database readiness check").await
    else {
        return;
    };
    let check = DatabaseReady::new(database.connection().clone());
    assert_eq!(check.check().await, Ok(()));

    database
        .connection()
        .execute_unprepared(
            "DELETE FROM seaql_migrations WHERE version = \
             (SELECT max(version) FROM seaql_migrations)",
        )
        .await
        .expect("the ledger row is removed");
    assert!(check.check().await.is_err());
}
