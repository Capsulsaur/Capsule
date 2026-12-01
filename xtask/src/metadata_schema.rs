//! The committed description of the sidecar's types, which the docs render.
//!
//! `capsule_core::sidecar::schema` describes the types from the types themselves; this task
//! writes that to `capsule-core/metadata-schema.json` with the SHA-256 of every file it came
//! from. The docs build has no cargo, so those hashes are how it knows, and refuses to publish,
//! a description older than the code (`capsule-docs/scripts/lib/metadata-schema.mjs`).

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;

use capsule_core::sidecar::schema::{Description, describe};
use eyre::{Context, ContextCompat, Result, bail, eyre};
use serde::Serialize;
use sha2::{Digest, Sha256};
use tracing::{debug, info};

/// Repo-relative path of the committed artifact.
pub(crate) const ARTIFACT: &str = "capsule-core/metadata-schema.json";

/// The artifact's own format version, which the docs renderer checks.
const FORMAT: u16 = 1;

/// Files that shape the description without declaring a described type.
const ALWAYS: [&str; 5] = [
    "capsule-core/src/content_type.rs",
    "capsule-core/src/sidecar/planned.rs",
    "capsule-core/src/sidecar/schema.rs",
    "capsule-core/src/sidecar/sidecar_v1.rs",
    "xtask/src/metadata_schema.rs",
];

#[derive(Serialize)]
struct Artifact {
    schema: u16,
    schemars: String,
    sources: BTreeMap<String, String>,
    #[serde(flatten)]
    description: Description,
}

/// Write the artifact, or in `check` mode verify the committed one is current.
pub(crate) fn run(root: &Path, check: bool) -> Result<()> {
    let rendered = render(root)?;
    let path = root.join(ARTIFACT);
    if check {
        let committed = fs::read_to_string(&path).with_context(|| format!("reading {ARTIFACT}"))?;
        if committed != rendered {
            bail!("{ARTIFACT} is stale; run `mise run metadata-schema` and commit the result");
        }
        info!(artifact = ARTIFACT, "metadata schema is up to date");
    } else {
        fs::write(&path, &rendered).with_context(|| format!("writing {ARTIFACT}"))?;
        info!(artifact = ARTIFACT, "wrote the metadata schema");
    }
    Ok(())
}

/// The artifact for the tree at `root`.
fn render(root: &Path) -> Result<String> {
    let description = describe().map_err(|e| eyre!(e))?;
    let mut files: BTreeSet<String> = ALWAYS.map(String::from).into();
    for described in &description.types {
        files.insert(source_file(&described.module)?);
    }
    let mut sources = BTreeMap::new();
    for file in files {
        let bytes = fs::read(root.join(&file)).with_context(|| format!("reading {file}"))?;
        debug!(file, bytes = bytes.len(), "hashed a schema source");
        sources.insert(file, hex::encode(Sha256::digest(&bytes)));
    }
    let lock = fs::read_to_string(root.join("Cargo.lock")).context("reading Cargo.lock")?;
    let artifact = Artifact {
        schema: FORMAT,
        schemars: locked_version(&lock, "schemars")?,
        sources,
        description,
    };
    Ok(serde_json::to_string_pretty(&artifact)? + "\n")
}

/// The file a `capsule_core` module is written in.
fn source_file(module: &str) -> Result<String> {
    let path = module
        .strip_prefix("capsule_core::")
        .with_context(|| format!("`{module}` is not a capsule_core module"))?;
    Ok(format!("capsule-core/src/{}.rs", path.replace("::", "/")))
}

/// The version of `package` in a `Cargo.lock`.
fn locked_version(lock: &str, package: &str) -> Result<String> {
    let header = format!("name = \"{package}\"\nversion = \"");
    lock.split_once(&header)
        .and_then(|(_, rest)| rest.split_once('"'))
        .map(|(version, _)| version.to_string())
        .with_context(|| format!("{package} is not in Cargo.lock"))
}

#[cfg(test)]
mod tests;
