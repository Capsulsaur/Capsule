//! `capsule docs`: where the documentation for this build is.
//!
//! The docs domain keeps each release's docs under `/v/X.Y/`, redirects an exact version there,
//! and shows the unreleased docs for a version it has no release of, so the exact version is
//! always a working address. Nothing is fetched or opened.

/// The documentation site.
const DOCS_ORIGIN: &str = "https://capsule.justinchung.net";

/// What `capsule docs --json` prints.
#[derive(Debug, PartialEq, Eq, serde::Serialize)]
pub(crate) struct DocsReport {
    /// This build's version.
    version: &'static str,
    /// The documentation for that version.
    url: String,
}

impl DocsReport {
    /// The report for this build.
    pub(crate) fn current() -> Self {
        Self::for_version(env!("CARGO_PKG_VERSION"))
    }

    fn for_version(version: &'static str) -> Self {
        Self {
            version,
            url: format!("{DOCS_ORIGIN}/v/{version}/"),
        }
    }

    /// The documentation's address.
    pub(crate) fn url(&self) -> &str {
        &self.url
    }
}

#[cfg(test)]
mod tests;
