---
title: Core Principles
description: The core principles that guide the design and development of Capsule
audit: none
---

- **G1.** These principles bind every Capsule component, client and server. The rules after them bind every doc in `design/`.

## Principles

- **P1. Determinism and idempotency.** Raw original data is the source of truth. Every process is repeatable from its inputs.
- **P2. 4 KiB alignment.** Data crossing disk or memory boundaries is processed and written 4 KiB-aligned unless a concrete case demands otherwise.
- **P3. Forward and backward compatibility.** Old clients ignore new fields and new clients tolerate missing ones, subject to the asymmetry below ([](#postels-law-asymmetric)).
- **P4. Data integrity.** Capsule never deletes data unexpectedly. It acts only in strict scenarios and otherwise crashes early. Client data is assumed losable, and server durability is checked before a client relies on it ([](/design/transfer/durability/#verify-before-destroy)).
- **P5. Ephemeral derived data.** Anything that is not an original asset is rebuildable and treated as such.
- **P6. Encryption and compartmentalization.** Metadata is encrypted alongside data. Every boundary (album, peer, event, user, version) is a failure-containment boundary.
- **P7. Offline/online divide.** A feature works either solely online or solely offline, never differently by connectivity.
- **P8. Recovery-first.** The filesystem is reconstructible from partial corruption. Sidecars are the canonical metadata store; the database is a rebuildable query cache.
- **P9. Self-describing.** Each media file is paired with a CBOR sidecar holding all user-editable and stable metadata, interpretable without a database.
- **P10. Atomic writes.** Temp file and rename everywhere. Never overwrite in place.

### Postel's Law (asymmetric)

- **P11.** Within a known schema version Capsule is liberal: unknown sidecar fields are preserved verbatim and missing optional fields are tolerated.
- **P12. Across versions it is closed.** A structure announcing a schema version (`sidecar_schema`, `crypto_suite_id`, `protocol_version`) above the receiver's maximum is never applied, written or best-effort parsed: a client keeps its bytes verbatim, and a server refuses the write. See [](/design/threat-model/schema-rules/).

## Single Source of Truth

- **S1.** Every primitive, construction, format or component identity is **declared in exactly one owner doc**.
- **S2.** Other docs link the declaration and never restate the choice.
- **S3.** Explaining a behaviour elsewhere ("STREAM tags catch chunk reordering") is fine; restating the choice ("we use SHA-256") is not. When in doubt, link.

<!-- map:start -->

| Domain                                                                     | Owner doc                              |
| -------------------------------------------------------------------------- | -------------------------------------- |
| Principles, Audit status                                                   | [](/design/principles/)                |
| System invariants, Album protocol version pinning                          | [](/design/versioning/)                |
| Outbound licence, Dependency-licence policy                                | [](/design/licensing/)                 |
| Component dependencies                                                     | [](/development/components/)           |
| Cryptographic primitives, Constructions, Version identifiers               | [](/design/cryptography/primitives/)   |
| Key hierarchy, Device coordination                                         | [](/design/cryptography/keys/)         |
| Asset and metadata encryption                                              | [](/design/cryptography/encryption/)   |
| MLS membership, Ciphersuite binding                                        | [](/design/cryptography/mls/)          |
| Provenance chains, Signed manifests                                        | [](/design/cryptography/provenance/)   |
| MLS resilience                                                             | [](/design/mls-resilience/)            |
| CRDTs, Identifiers, Geolocation, Sidecar schema                            | [](/design/metadata/)                  |
| LQIP, Thumbnail and preview formats                                        | [](/design/thumbnails/)                |
| ML pipelines, Weight registry, Model identities, Embedding provenance      | [](/design/ai/)                        |
| Alerts, Delivery, Wake tier                                                | [](/design/notifications/)             |
| Catalogs, Locale resolution, Error codes                                   | [](/design/i18n/)                      |
| API surface to transport map                                               | [](/design/api-surfaces/)              |
| Connection and retry classes, Transport security                           | [](/design/networking/)                |
| Tokens, Identity binding, Auth flow                                        | [](/design/authentication/)            |
| Device enrollment                                                          | [](/design/device-enrollment/)         |
| Transfer failure model                                                     | [](/design/transfer/)                  |
| Upload protocol                                                            | [](/design/transfer/upload/)           |
| Download, Transfer scheduler                                               | [](/design/transfer/download/)         |
| Storage durability, Verify-before-destroy                                  | [](/design/transfer/durability/)       |
| Sync feed, Auto-sync                                                       | [](/design/sync/)                      |
| Share links                                                                | [](/design/share-links/)               |
| Upload links, Guest drops                                                  | [](/design/web-upload/)                |
| Federation trust, Capability tokens                                        | [](/design/federation/)                |
| Client filesystem, Local index                                             | [](/design/filesystem/client/)         |
| Library self-maintenance, Atomic-write granularity                         | [](/design/filesystem/maintenance/)    |
| Offline-first requirements                                                 | [](/design/local-gallery/)             |
| Import pipeline                                                            | [](/design/import/pipeline/)           |
| Tethered camera import                                                     | [](/design/import/camera-import/)      |
| Plaintext export, Archive format                                           | [](/design/export/)                    |
| Backup container, Escrow, Recovery paths                                   | [](/design/backup-recovery/)           |
| Stacking, Trash retention                                                  | [](/design/organization/)              |
| Search grammar, Search index                                               | [](/design/search/)                    |
| Places, Map clustering, Geocoding                                          | [](/design/places/)                    |
| Face clustering, People corrections                                        | [](/design/people/)                    |
| Memory generators, Memory state                                            | [](/design/memories/)                  |
| Server filesystem, Required services                                       | [](/design/filesystem/server/)         |
| Quota accounting and enforcement                                           | [](/design/quota/)                     |
| Lifecycle action set, Rate limits, Freshness gates, Server-side membership | [](/design/authorization/)             |
| Account activity log                                                       | [](/design/activity-log/)              |
| Moderation, Reporting, Blocklists                                          | [](/design/moderation/)                |
| LAN discovery, Peer channel                                                | [](/design/peering/)                   |
| Client validation duties, Sandboxed decoder                                | [](/design/clients/)                   |
| Brand and docs-site presentation                                           | [](/development/visual-language/)      |
| OS integrations                                                            | [](/design/platform-integrations/)     |
| Client classes                                                             | [](/design/threat-model/)              |
| Risk register                                                              | [](/design/threat-model/risks/)        |
| Damage scenarios                                                           | [](/design/threat-model/scenarios/)    |
| Schema evolution, Deprecation                                              | [](/design/threat-model/schema-rules/) |
| Refuse-by-default validation invariants                                    | [](/design/threat-model/validation/)   |
| Test layers                                                                | [](/development/testing/)              |
| Performance metrics, Benchmarks                                            | [](/development/performance/)          |
| Supply-chain policy                                                        | [](/development/supply-chain/)         |
| Developer-reference generation                                             | [](/design/developer-docs/)            |

<!-- map:end -->

## Doc Structure

- **D1.** Design docs are not templated, but each must answer four questions: **where it lives** (crate or module), **what its public surface is** (schema, wire format, trait, error domain), **what it defers to** (owner-doc links) and **how it is validated** (a tier from [](#validation-tiers), where non-obvious).
- **D2.** The code is the source of truth for module layout.
- **D3.** Docs state contracts, not restated code. A reason is at most one sentence, and only where the rule is unusable without it ([ADR-0034](https://github.com/Capsulsaurus/Capsule/blob/master/adr/0034-design-pages-state-contracts-and-blog-posts-tell-the-story.md)).

### Implementation Status

- **D4.** A doc naming an implementing module states per surface whether it is **Implemented** (module exists, its tier runs in CI), **Planned** (contract designed, no code) or **Blocked** (planned, with a named external blocker).
- **D5.** A planned contract is written in normative present tense but must not claim the code exists.
- **D6.** Every module a doc names that does not exist yet must be listed in `capsule-docs/planned-modules.txt`.

### Audit Status

- **A1.** Every authored page carries a required `audit` frontmatter field pinning its last human audit. It holds either `audit: none`, an explicit statement that the page has never been audited, or a stamp:

```yaml
audit:
    commit: <40-hex sha> # the commit whose copy of the page was audited
    date: YYYY-MM-DD # when, in UTC
    digest: sha256:<64-hex> # of the page with this field removed
    basis: sha256:<64-hex> # optional: of its docs-map row and the pages it directly needs
```

- **A2.** The status a reader sees is never written down. The site computes it by comparing the stamped digest, and the basis where one is stamped, with the page and what it rests on as they are now:

| Status              | When                                                                      | Shown                                       |
| ------------------- | ------------------------------------------------------------------------- | ------------------------------------------- |
| Audited             | The digest and basis match: the page is exactly what was audited.         | "Audited as of `<commit>` on `<date>`"      |
| Changed since audit | The page, or the basis where one is stamped, has changed since its stamp. | "Last audited as of `<commit>` on `<date>`" |
| Unaudited           | `audit: none`                                                             | "Unaudited"                                 |

- **A3.** A page that is not settled says so with `maturity`, which is shown instead of an audit status and keeps the page out of every audit count. A stable page omits it.

| `maturity`  | Meaning                                                              | Audit                 |
| ----------- | -------------------------------------------------------------------- | --------------------- |
| `draft`     | Work in progress. Not a contract; nothing may be built on it.        | Must be `audit: none` |
| `tentative` | A proposed contract waiting for the owner's decision. It may change. | Must be `audit: none` |
| _(absent)_  | Stable: the contract, open to audit.                                 | Computed as above     |

- **A4.** Maturity says whether the text is settled. Whether the code exists is [](#implementation-status).
- **A5.** Any edit after an audit therefore shows at once, with no one having to remember to flip a flag, and the computation needs no git history.
- **A6.** An auditor commits their edits, reviews the page as committed, then stamps it with `mise run audit-docs -- <page>` (`bun run audit-page <page>` inside `capsule-docs`) and commits the stamp. The tool refuses a page that differs from HEAD, so the pinned commit always holds the audited text.
- **A7.** `test-docs` fails on a missing or malformed field, and wherever the stamped commit is in local history it checks that the digest matches that commit's copy of the page.
- **A8.** Unaudited and changed pages still publish, and the docs site badges each of them in its navigation ([](/development/visual-language/#docs-site)).
- **A9.** A translation is audited on its own.
- **A10.** A locale route with no translation shows the English page and that page's status.
- **A11.** Generated reference pages carry no audit: they track their artifact, not a review.
- **A12.** A splash page such as the support page has no sidebar to badge, so it may leave the field out.

## Validation Tiers

- **T1.** The tier is decided by **what is mocked**, not by where the test lives.
- **T2. Unit:** in-module tests against the contract, with peers and externals mocked. Deterministic and fast.
- **T3. Smoke:** one module's real implementation with real I/O and backing services (e.g. a Postgres container), peers mocked.
- **T4. E2E:** several modules wired against real infrastructure. The list is **bounded** in the [E2E case index](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-e2e/src/lib.rs); growth past it signals unwanted coupling.

## Damage Containment

- **C1.** A faulty, malicious or version-mismatched client must not inflict irreparable damage on user data.
- **C2.** These principles name the posture and the [](/design/threat-model/) owns the defenses: the client-class taxonomy, the damage-scenario-to-invariant map, validation invariants, fail-closed protocol negotiation, and the cross-cutting idempotency, atomicity and quarantine rules.
