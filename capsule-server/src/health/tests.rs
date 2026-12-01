//! The readiness rules, over scripted checks, a real directory and a real database.

use std::sync::atomic::AtomicUsize;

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

/// A migrated database is ready, and so is one a newer binary migrated; one that lost a
/// migration record is not. (`mise run test-image` stops a database under a running server.)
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
        .execute_unprepared("INSERT INTO seaql_migrations VALUES ('m99991231_000001_newer', 0)")
        .await
        .expect("a newer migration is recorded");
    assert_eq!(check.check().await, Ok(()));
    database
        .connection()
        .execute_unprepared("DELETE FROM seaql_migrations WHERE version LIKE 'm9999%'")
        .await
        .expect("it is removed");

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

#[tokio::test(start_paused = true)]
async fn a_caller_that_hangs_up_still_leaves_one_shared_answer() {
    let check = Arc::new(Scripted {
        takes: Duration::from_millis(500),
        ..Scripted::default()
    });
    let health = HealthContext::new(vec![check.clone()]);

    for _ in 0..20 {
        let abandoned = tokio::time::timeout(Duration::from_millis(1), health.ready()).await;
        assert!(abandoned.is_err(), "the caller left before the answer");
    }
    assert!(health.ready().await);
    assert_eq!(check.asked.load(Ordering::SeqCst), 1);
}

/// One check that hangs does not stop another from being asked, so the log names both.
#[tokio::test(start_paused = true)]
async fn a_hung_check_does_not_hide_the_others() {
    let hung = Arc::new(Scripted {
        takes: Duration::from_hours(1),
        ..Scripted::default()
    });
    let other = failing();
    let health = HealthContext::new(vec![hung, other.clone()]);

    assert!(!health.ready().await);
    assert_eq!(other.asked.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn a_hung_filesystem_holds_one_thread_and_recovers() {
    let check = BlobRootReady::new("/");
    let (release, held) = std::sync::mpsc::channel::<()>();
    let hung = check.ask(move |_| {
        held.recv().expect("released");
        Ok(())
    });
    assert!(
        tokio::time::timeout(Duration::from_millis(50), hung)
            .await
            .is_err()
    );
    assert!(
        check
            .ask(|_| panic!("a second thread was taken"))
            .await
            .is_err()
    );

    release.send(()).expect("the thread is waiting");
    while check.outstanding.load(Ordering::SeqCst) {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    assert_eq!(check.ask(|_| Ok(())).await, Ok(()));
}

#[tokio::test]
async fn a_probe_that_panics_is_not_ready_and_does_not_stick() {
    let check = BlobRootReady::new("/");
    assert!(check.ask(|_| panic!("scripted")).await.is_err());
    while check.outstanding.load(Ordering::SeqCst) {
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    assert_eq!(check.ask(|_| Ok(())).await, Ok(()));
}

/// The runtime waits for its own blocking threads when it stops, and must not wait for this one.
#[test]
fn a_hung_filesystem_does_not_hold_the_process_open() {
    let (_never_released, held) = std::sync::mpsc::channel::<()>();
    let runtime = tokio::runtime::Runtime::new().expect("a runtime");
    runtime.block_on(async {
        let check = BlobRootReady::new("/");
        let hung = check.ask(move |_| {
            let _ = held.recv();
            Ok(())
        });
        assert!(
            tokio::time::timeout(Duration::from_millis(50), hung)
                .await
                .is_err()
        );
    });
    let started = std::time::Instant::now();
    drop(runtime);
    assert!(started.elapsed() < Duration::from_secs(5));
}
