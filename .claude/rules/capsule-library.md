---
paths:
  - "capsule-library/**"
---

# capsule-library

## Rules

- `capsule-library` owns local state — SQLite, files, the `Workspace`, hardware signers — so that `capsule-core` stays stateless ([`capsule-core` crate docs](../../capsule-core/src/lib.rs)).
- Format sniffing, decoding and derivatives go through `capsule-core::media` (Rawshift); `lifecycle/derivatives` is the one place that decodes through it. EXIF goes through `capsule_core::exif` (`kamadak-exif`, transitional per its pin comment in `capsule-core/Cargo.toml` until Rawshift covers it). Add no parser or codec here; the rule is in [capsule-core.md](capsule-core.md).

## Docs

Follow:

- The pages `mise run docs-for -- <changed files>` prints. It reads each page's `governs` list, so nothing here repeats it.

Keep current:

- [Google Photos migration guide](../../capsule-docs/src/content/docs/guides/google-photos-migration.md) — any change to `import/importers/` that a user would see.
