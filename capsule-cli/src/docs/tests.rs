use super::DocsReport;

#[test]
fn the_address_names_the_exact_version() {
    for (version, url) in [
        ("0.1.2", "https://capsule.justinchung.net/v/0.1.2/"),
        (
            "0.2.0-rc.1",
            "https://capsule.justinchung.net/v/0.2.0-rc.1/",
        ),
    ] {
        assert_eq!(DocsReport::for_version(version).url(), url);
    }
}

#[test]
fn the_current_report_is_this_build() {
    assert_eq!(DocsReport::current().version, env!("CARGO_PKG_VERSION"));
}
