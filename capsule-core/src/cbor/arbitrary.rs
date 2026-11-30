//! Test support: records as a newer writer would emit them, with keys this build does not know.

use std::collections::BTreeMap;

use ciborium::Value;
use proptest::prelude::*;
use serde::Serialize;

use super::{from_slice, to_canonical_vec, value_to_canonical_vec};

/// Arbitrary CBOR a future writer might put under a new key: scalars of every major type, tagged
/// values, and nested arrays and text-keyed maps. Bignum tags (2 and 3) are left out because a
/// canonical writer only uses them for integers that do not fit the integer type.
fn value() -> impl Strategy<Value = Value> {
    let leaf = prop_oneof![
        any::<i64>().prop_map(Value::from),
        any::<u64>().prop_map(Value::from),
        any::<bool>().prop_map(Value::Bool),
        Just(Value::Null),
        any::<f64>().prop_map(Value::Float),
        ".{0,16}".prop_map(Value::Text),
        prop::collection::vec(any::<u8>(), 0..16).prop_map(Value::Bytes),
    ];
    leaf.prop_recursive(3, 24, 4, |inner| {
        prop_oneof![
            prop::collection::vec(inner.clone(), 0..4).prop_map(Value::Array),
            prop::collection::btree_map("[a-z]{1,6}", inner.clone(), 0..4).prop_map(|m| {
                Value::Map(m.into_iter().map(|(k, v)| (Value::Text(k), v)).collect())
            }),
            (4u64..100_000, inner).prop_map(|(tag, v)| Value::Tag(tag, Box::new(v))),
        ]
    })
}

/// Keys no build has defined.
pub(crate) fn unknown_keys() -> impl Strategy<Value = BTreeMap<String, Value>> {
    prop::collection::btree_map("x_[a-z0-9_]{0,12}", value(), 1..4)
}

/// `record` as a newer writer encodes it, canonically: `unknown` added to its map and to every
/// map under each `nested` path (`"a/b"`; an array along the way stands for all its elements).
pub(crate) fn from_newer_writer<T: Serialize>(
    record: &T,
    unknown: &BTreeMap<String, Value>,
    nested: &[&str],
) -> Vec<u8> {
    let encoded = to_canonical_vec(record).expect("a record encodes");
    let mut root: Value = from_slice(&encoded).expect("a record re-reads");
    let mut touched = 0;
    for path in std::iter::once(&"").chain(nested) {
        touched += splice(&mut root, path, unknown);
    }
    assert!(touched > nested.len(), "every nested path names a map");
    value_to_canonical_vec(&root)
}

/// Add `unknown` to every map at `path` below `value`; answers how many there were.
fn splice(value: &mut Value, path: &str, unknown: &BTreeMap<String, Value>) -> usize {
    if let Value::Array(items) = value {
        return items.iter_mut().map(|v| splice(v, path, unknown)).sum();
    }
    let Value::Map(entries) = value else { return 0 };
    if path.is_empty() {
        entries.extend(
            unknown
                .iter()
                .map(|(k, v)| (Value::Text(k.clone()), v.clone())),
        );
        return 1;
    }
    let (key, rest) = path.split_once('/').unwrap_or((path, ""));
    entries
        .iter_mut()
        .filter(|(k, _)| k.as_text() == Some(key))
        .map(|(_, v)| splice(v, rest, unknown))
        .sum()
}
