---
title: Version Registry
description: Every version scheme in the repository, its value, bump rule, compatibility policy and the test that enforces it
maturity: tentative
audit: none
---

One row per scheme a user, a peer or stored data depends on. Not listed: peering adverts and exporter labels, MLS group state, import scope, benchmark results and master-key seal domains, which still need rows ([](#open-decisions)). [](/design/versioning/) owns the invariants and the update policy; each scheme's owner page owns its semantics. Values are those of this revision's code.

**First available: `unreleased`. Patches: none.** Both hold for every row until the [](#the-freeze).

## Compatibility Classes

| Class | A reader that meets a newer value                           |
| ----- | ----------------------------------------------------------- |
| **R** | Refuses the whole object and leaves it untouched            |
| **Q** | Quarantines the object verbatim and continues               |
| **F** | Falls back: the object is derived or advisory               |
| **W** | Negotiates a window; refuses writes outside it, keeps reads |
| **G** | Refuses to generate or build; affects only the repository   |
| **—** | Nothing compares it                                         |

"Test" names what fails when the rule is broken; **none** is a gap.

## Wire and Protocol

| Scheme                 | Versions                     | Defined in                         | Value                    | Bump rule                                       | Class | Test                  |
| ---------------------- | ---------------------------- | ---------------------------------- | ------------------------ | ----------------------------------------------- | ----- | --------------------- |
| API path               | REST surface                 | Route attributes                   | `/v1`                    | A change the protocol window cannot span        | R     | OpenAPI snapshot      |
| OpenAPI dialect        | Document format              | `capsule-server` crate root        | 3.2.0                    | Toolchain decision                              | G     | OpenAPI snapshot      |
| OpenAPI `info.version` | The document                 | Framework default                  | `0.0.0`                  | None stated                                     | —     | OpenAPI snapshot only |
| Protocol date          | Request and record semantics | `capsule-core::crypto::primitives` | 2026-05-31               | Any semantic change, or a new closed-enum value | W     | `golden_wire`         |
| Server window          | Accepted protocol dates      | `capsule-server::upload::policy`   | 2026-01-01 to 2026-12-31 | Deprecation policy                              | W     | `protocol_contract`   |
| Minimum client build   | Advisory floor               | `capsule-server::upload::policy`   | 0.0.0                    | Deprecation policy                              | W     | None for the value    |
| Sync cursor            | Opaque cursor                | `capsule-server::sync::cursor`     | 1; 2 above epoch 0       | Layout change; old cursors answer as malformed  | R     | Unit                  |
| Peering protocol       | Peer channel                 | `capsule-sdk::peering::channel`    | 2026-10-23 to 2026-10-29 | Frame or order change                           | W     | Unit                  |
| Hand-off container     | Delegation bundle            | `capsule-sdk::peering::delegation` | 1 (`CAPSHOF1`)           | Layout change                                   | R     | Unit                  |
| Enrollment payload     | Add ceremony                 | `capsule-core::enrollment`         | 1                        | Payload change                                  | R     | Unit, fuzz            |
| Federation contexts    | Signed peer messages         | `capsule-server::federation`       | `-v1`                    | Signed bytes change                             | R     | Unit                  |

## Signed and Sealed Formats

| Scheme              | Versions             | Defined in                                                 | Value                    | Bump rule                         | Class | Test              |
| ------------------- | -------------------- | ---------------------------------------------------------- | ------------------------ | --------------------------------- | ----- | ----------------- |
| Crypto suite        | All primitives       | `capsule-core::crypto::primitives`                         | 0x0001                   | Any primitive changes             | R     | Unit              |
| MLS ciphersuite     | Group crypto         | `capsule-core::crypto::authority`                          | 0x004D                   | New suite id                      | R     | Unit              |
| HKDF labels         | Each derivation      | `capsule-core::crypto::primitives`                         | `/v1` each               | Salt, input or output change      | R     | Distinctness only |
| Blob header         | Blob layout          | Planned ([](/design/cryptography/encryption/#blob-header)) | 1                        | Layout, geometry or AAD change    | R     | Planned           |
| Provenance record   | Record envelope      | `capsule-core::crypto::provenance::record`                 | 1                        | Field meaning change              | Q     | `golden_wire`     |
| Asset manifest      | Signed core          | `capsule-core::crypto::provenance::manifest`               | `asset-manifest/v1`      | Non-additive change               | —     | Golden fixtures   |
| Derivative manifest | Signed core          | `capsule-core::crypto::provenance::manifest`               | `derivative-manifest/v1` | Non-additive change               | R     | Unit              |
| Sidecar             | Metadata map         | `capsule-core::sidecar::sidecar_v1`                        | 1                        | Non-additive change               | Q     | Unit              |
| Album document      | Label record         | `capsule-core::sidecar::album_doc`                         | 1                        | Non-additive change               | Q     | Unit              |
| Stack document      | Label record         | `capsule-core::sidecar::stack_doc`                         | 1                        | Non-additive change               | Q     | Unit              |
| LQIP                | Placeholder encoding | `capsule-core::lqip`                                       | 1                        | Any encoding change               | F     | Unit              |
| Share metadata      | Share record         | `capsule-core::sharing`                                    | `share-metadata/v1`      | Non-additive change               | R     | Unit              |
| Custody receipt     | Receipt              | `capsule-server::attestation`                              | `custody-receipt/v1`     | Non-additive change               | —     | Writer only       |
| Storage attestation | Verdict              | `capsule-core::crypto::storage_attestation`                | `storage-attestation/v1` | Any change: unknown keys are lost | R     | Unit              |
| Owner ledger        | Ledger entry         | `capsule-server::ledger`                                   | `owner-ledger/v1`        | New kind or field                 | R     | Conformance       |
| Directory copy      | Ledger attachment    | `capsule-server::ledger::directory`                        | 1                        | Encoding change                   | R     | Unit              |
| Backup artifact     | Portable archive     | `capsule-core::backup`                                     | 2                        | Required entry or crypto change   | R     | Unit              |
| Device cohort       | Cohort hash          | `capsule-core::cohort`                                     | `/v1`                    | Input change                      | —     | None for the bump |

## Local Storage

| Scheme               | Versions            | Defined in                               | Value    | Bump rule                | Class        | Test                     |
| -------------------- | ------------------- | ---------------------------------------- | -------- | ------------------------ | ------------ | ------------------------ |
| Library layout       | Directory tree      | `capsule-core::sidecar::library_version` | 1        | Incompatible layout      | R, older too | **None** for the refusal |
| Library config       | Config file         | `capsule-core::sidecar::library_config`  | 1        | None stated              | —            | **None**                 |
| Catalog              | SQLite index        | `capsule-library::db`                    | 7        | One appended step        | R            | Step fingerprints        |
| CLI database         | Sync, peering state | `capsule-cli::db`                        | 1        | One appended step        | R            | Unit                     |
| Album store          | Sealed keystore     | `capsule-core::crypto::keys::albumstore` | 1        | Encoding change          | R            | Unit                     |
| Device signer record | Hardware key record | `capsule-library::account`               | 1        | Encoding change          | R            | Unit                     |
| Attestation key pins | Pin file            | `capsule-library::library::key_pins`     | 1        | Encoding change          | R            | Unit                     |
| Server migrations    | PostgreSQL schema   | `capsule-server/migration/src`           | 32 steps | Append only, checksummed | R            | Migration tests          |

## Machine Learning

| Scheme               | Versions         | Defined in                                                            | Value             | Bump rule               | Class | Test    |
| -------------------- | ---------------- | --------------------------------------------------------------------- | ----------------- | ----------------------- | ----- | ------- |
| Model version        | Weights per task | `capsule-core::ml::Registry`                                          | `1` for each task | New weights or pipeline | F     | Unit    |
| Weight registry      | Signed log       | `capsule-core::ml::weights`                                           | Planned           | Record format change    | R     | Planned |
| Derivative generator | Generated output | Planned ([](/design/core/media/derivative-versions/#generator-tuple)) | none              | Output change           | F     | Planned |

## Product and Tooling Surfaces

| Scheme                | Versions        | Defined in                                                                 | Value          | Bump rule                                | Class | Test                     |
| --------------------- | --------------- | -------------------------------------------------------------------------- | -------------- | ---------------------------------------- | ----- | ------------------------ |
| Workspace             | Every crate     | `Cargo.toml`                                                               | 0.1.0          | Semver at release                        | —     | None                     |
| Web and docs packages | npm packages    | their `package.json`                                                       | 0.1.0          | With the workspace                       | —     | None                     |
| CLI tree              | Command surface | `capsule-cli::cli`                                                         | 1              | Rename or removal in the document format | G     | Surface snapshot         |
| CLI `--json`          | Command output  | Unversioned ([#1385](https://github.com/Capsulsaurus/Capsule/issues/1385)) | none           | Undefined                                | —     | Snapshots pin shape only |
| FFI surface           | Dump format     | `xtask/src/bindings_surface.rs`                                            | 1              | Reader would misread                     | G     | Surface snapshot         |
| wasm surface          | Declarations    | `capsule-wasm/wasm-surface.d.ts`                                           | Unversioned    | None stated                              | —     | Surface snapshot         |
| Android `versionCode` | Store ordering  | `gradle.properties`                                                        | 1 (name 0.1.0) | Every upload, strictly up                | —     | `xtask` unit             |
| Apple build number    | Store ordering  | `capsule-swift/Project.swift`                                              | 1 (name 0.1.0) | Every upload, strictly up                | —     | **None**                 |
| Docs versions         | Published sites | `capsule-docs/public/versions.json`                                        | none           | One per minor release                    | F     | Docs unit tests          |

## What Forces What

```mermaid title="Which version bump forces which"
flowchart TB
    prim["A primitive changes"] --> suite["Crypto suite"]
    suite --> proto["Protocol date"]
    suite --> backup["Backup artifact"]
    header["Blob header"] --> proto
    enum["Closed enum value"] --> proto
    sidecar["Sidecar schema"] --> proto
    manifest["Manifest or record version"] --> proto
    lqip["LQIP format"] -.-> sidecar
    proto --> golden["New golden fixtures"]
    proto --> window["Server window"]
    window --> client["Client releases:<br/>versionCode, build number"]
    weights["Model version"] --> gen["Derivative generator"]
    path["API path"] --> window
    cli["CLI tree or --json"] --> docs["Docs version"]
    client --> docs
```

An arrow means the bump is not complete until the target is raised or re-recorded. LQIP forces a sidecar bump only if the map's shape changes. Catalog, CLI database and migrations stand alone.

## Before the Freeze

1. Nothing is released, so any format may change in place with no bump, reader or migration.
2. A breaking change carries the `format-break` label and discards test data.
3. Vectors and golden fixtures are re-recorded in the same change. `CAPSULE_GOLDEN_RECORD=overwrite` is legitimate only here.
4. Version literals stay at their first value, except those already past it (catalog, migrations, backup artifact).

## The Freeze

The freeze is the commit that tags the first release holding real data ([#687](https://github.com/Capsulsaurus/Capsule/issues/687)). At that commit:

- every row gains a first-available version, and each **none** is closed or accepted;
- golden fixtures become append-only;
- blob header, label, signature-context and generator changes are in, because none is additive.

## After the Freeze

| Stage      | Meaning                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------ |
| Added      | New value, readers first, writers one release later                                        |
| Current    | The only value new writes use                                                              |
| Superseded | Readable forever; no new writes                                                            |
| Deprecated | Announced ([](/design/threat-model/schema-rules/#min-supported-client-deprecation-policy)) |
| Withdrawn  | Writes refused, reads kept                                                                 |

A patch never changes bytes; one that does is a new version. No value is reused or edited.

## Defers To

Suites: [](/design/cryptography/primitives/#versioning-identifiers). Albums: [](/design/versioning/#album-upgrade-ceremony). Peers: [](/design/peering/#versioning). Docs: [](/design/developer-docs/#hosting-and-versions).

## Validation

A registry test (Planned) fails when a constant differs from its row or has none.

## Open Decisions

1. Decided: `info.version` is the protocol date, since the document is the contract.
2. Decided: a verifier refuses an unknown receipt version, as [](/design/principles/) P12 says of every structure, and keeps the bytes.
3. Decided: store build numbers come from the release workflow's run number and attempt, so a rebuild never repeats one.
4. Decided: the first layout change after the freeze ships with a migrator; until then a newer layout is refused.
5. Rows for the schemes the introduction leaves out; the MLS group state carries no format version at all.
