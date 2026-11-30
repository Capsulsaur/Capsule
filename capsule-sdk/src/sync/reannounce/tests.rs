//! The pure half of re-announce: which held assets to send, how they are batched, and how an
//! answer decodes.

use super::*;

fn held(id: &str, size: usize) -> HeldManifest {
    HeldManifest {
        asset_id: id.to_owned(),
        manifest: vec![0; size],
        earlier: HashSet::new(),
    }
}

#[test]
fn what_the_feed_does_not_list_is_reannounced_in_the_order_held() {
    let held = [held("a", 1), held("b", 1), held("c", 1)];
    let listed = HashMap::from([("b".to_owned(), Some(Hash32([1; 32])))]);
    let ids: Vec<&str> = behind(&held, &listed)
        .iter()
        .map(|manifest| manifest.asset_id.as_str())
        .collect();
    assert_eq!(ids, ["a", "c"]);
}

/// An asset listed at a record the held chain has moved past is re-announced; one listed at its
/// held head, at a head the held chain does not contain, or with no record is not.
#[test]
fn what_the_feed_lists_behind_the_held_chain_is_reannounced() {
    let (old, head, other) = (Hash32([1; 32]), Hash32([2; 32]), Hash32([3; 32]));
    let held = ["behind", "level", "ahead", "bare"].map(|id| HeldManifest {
        earlier: HashSet::from([old]),
        ..held(id, 1)
    });
    let listed = HashMap::from([
        ("behind".to_owned(), Some(old)),
        ("level".to_owned(), Some(head)),
        ("ahead".to_owned(), Some(other)),
        ("bare".to_owned(), None),
    ]);
    let ids: Vec<&str> = behind(&held, &listed)
        .iter()
        .map(|manifest| manifest.asset_id.as_str())
        .collect();
    assert_eq!(ids, ["behind"]);
    assert!(batches(&[]).is_empty());
}

#[test]
fn batches_are_cut_by_count() {
    let held: Vec<HeldManifest> = (0..=MAX_BATCH_MANIFESTS * 2)
        .map(|n| held(&n.to_string(), 10))
        .collect();
    let refs: Vec<&HeldManifest> = held.iter().collect();
    let sizes: Vec<usize> = batches(&refs).iter().map(Vec::len).collect();
    assert_eq!(sizes, [MAX_BATCH_MANIFESTS, MAX_BATCH_MANIFESTS, 1]);
}

#[test]
fn batches_are_cut_by_bytes_and_an_oversized_manifest_rides_alone() {
    let half = MAX_BATCH_BYTES / 2;
    let held = [
        held("a", half),
        held("b", half),
        held("c", 1),
        held("huge", MAX_BATCH_BYTES + 1),
        held("d", 1),
    ];
    let refs: Vec<&HeldManifest> = held.iter().collect();
    let ids: Vec<Vec<&str>> = batches(&refs)
        .iter()
        .map(|batch| batch.iter().map(|m| m.asset_id.as_str()).collect())
        .collect();
    assert_eq!(
        ids,
        vec![vec!["a", "b"], vec!["c"], vec!["huge"], vec!["d"]]
    );
}

#[test]
fn a_wire_answer_decodes_into_its_outcome() {
    let restored = decode_result(rest::types::ReannounceResult {
        asset_id: rest::Nullable::Value("a".to_owned()),
        outcome: rest::types::ReannounceOutcome::Restored,
        sync_seq: rest::Nullable::Value(7),
        missing: None,
        code: rest::Nullable::Absent,
    });
    assert_eq!(
        restored.outcome,
        ReannounceOutcome::Restored { sync_seq: Some(7) }
    );
    let missing = decode_result(rest::types::ReannounceResult {
        asset_id: rest::Nullable::Value("b".to_owned()),
        outcome: rest::types::ReannounceOutcome::MissingBlobs,
        sync_seq: rest::Nullable::Absent,
        missing: Some(vec!["ab".to_owned()]),
        code: rest::Nullable::Absent,
    });
    assert_eq!(
        missing.outcome,
        ReannounceOutcome::MissingBlobs(vec!["ab".to_owned()])
    );
    let refused = decode_result(rest::types::ReannounceResult {
        asset_id: rest::Nullable::Absent,
        outcome: rest::types::ReannounceOutcome::Refused,
        sync_seq: rest::Nullable::Absent,
        missing: None,
        code: rest::Nullable::Value("error.sync.reannounce_malformed".to_owned()),
    });
    assert_eq!(
        refused.outcome,
        ReannounceOutcome::Refused {
            code: "error.sync.reannounce_malformed".to_owned()
        }
    );
}
