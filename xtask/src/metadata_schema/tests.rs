use super::*;

/// The comparison `mise run metadata-schema-check` makes, run by `cargo test` too.
#[test]
fn the_committed_artifact_is_current() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
    run(&root, true).expect("run `mise run metadata-schema`");
}

#[test]
fn a_module_maps_to_its_file() {
    let file = source_file("capsule_core::sidecar::region").unwrap();
    assert_eq!(file, "capsule-core/src/sidecar/region.rs");
    assert!(source_file("std::string").is_err());
}

#[test]
fn the_locked_version_is_the_packages_own() {
    let lock =
        "name = \"schemars_derive\"\nversion = \"9\"\n\nname = \"schemars\"\nversion = \"1.2\"\n";
    assert_eq!(locked_version(lock, "schemars").unwrap(), "1.2");
    assert!(locked_version(lock, "absent").is_err());
}
