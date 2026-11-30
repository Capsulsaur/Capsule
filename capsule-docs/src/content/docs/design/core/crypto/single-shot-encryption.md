---
title: Single-Shot Encryption
description: One-call AEAD for metadata blobs, signed documents, share records and settings operations, with its keys, binding and release rules
maturity: tentative
audit: none
---

Single-shot AEAD seals small payloads that are always fetched whole. [](/design/cryptography/encryption/#metadata-blob-wire-format) owns the wire format, the keys and the nonce, with what is implemented of each. This page owns the **payload inventory** and the **release rules**. Key wraps are not blobs: see [](/design/core/crypto/envelopes/).

## Where It Lives

| Part                             | Module                                          | Status            |
| -------------------------------- | ----------------------------------------------- | ----------------- |
| Seal and open                    | `capsule-core::crypto::encryption::blob`        | Implemented       |
| Metadata blob and document seals | `capsule-core::crypto::encryption::rekey`       | Implemented       |
| Document kinds                   | `capsule-core::crypto::keys::album` (`DocKind`) | Implemented       |
| Album and stack documents        | `capsule-core::sidecar`                         | Implemented       |
| Group assertion                  | `capsule-library::lifecycle::groups`            | Implemented       |
| Share metadata record            | `capsule-core::sharing`                         | Implemented       |
| Library-settings operation       | —                                               | Proposed, post-v1 |

- **I1.** Public surface: `seal_metadata_blob`, `seal_document`, `open_document`, `open_blob`, `blob_nonce`, `blob_ciphertext_hash`. Errors are `CryptoError::{Malformed, UnknownSuite, Auth}`.
- **I2.** A document is sealed and opened by kind and id. No call seals a document without naming its kind.

## Payloads

The labels are [](/design/cryptography/encryption/#metadata-blob-wire-format)'s (M4, M6) and, for the share record, [](/design/share-links/#the-share-metadata-record)'s.

| Payload                               | Input key      | Scope id          | Signed inside by                                       |
| ------------------------------------- | -------------- | ----------------- | ------------------------------------------------------ |
| Sidecar (metadata blob)               | AMK            | Asset id          | User IK; its hash is under the manifest                |
| Album document                        | AMK            | Album id          | User IK                                                |
| Stack document                        | AMK            | Stack id          | User IK                                                |
| Group assertion                       | AMK            | Album id          | User IK, for that album ([](/design/federation/), AA4) |
| Share metadata record                 | Link secret    | Opaque id         | —                                                      |
| Library-settings operation (proposed) | `settings_key` | `settings_doc_id` | Device                                                 |

- **P1.** `settings_key` is a dedicated subkey of the account master key, never an AMK, so an album member cannot open the document ([](/design/metadata/#the-library-settings-document)). Its label and salt are not chosen.

## Nonce and Rewrite

- **N1.** The sidecar writer refuses the nonce of the version it replaces.
- **N2.** A link's record is sealed **once**. Changing it takes a new link.
- **N3.** A retry re-sends the stored sealed bytes and never re-seals: a re-seal is a new address.
- **N4.** The explicit-nonce entry points are for fixed vectors and the coupled writers only.

## Plaintext Release

The AEAD yields all of the plaintext or none. A successful open is necessary, not sufficient.

| Step   | Check                                                                                          | Sidecar                                                     | Documents and assertions              | Share record                       |
| ------ | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------- | ---------------------------------- |
| **1.** | The blob reads as no failing state ([](/design/cryptography/encryption/#reading-a-blob))       | Against the signed hash                                     | Against the address it was fetched by | Against the address the link names |
| **2.** | Header and manifest agree ([](/design/cryptography/encryption/#header-and-manifest-agreement)) | Required                                                    | No manifest                           | No manifest                        |
| **3.** | Canonical CBOR, known schema, declared id equals the requested id                              | Required                                                    | Required                              | Version and per-asset rules        |
| **4.** | The inner signature verifies                                                                   | Required                                                    | Required                              | See [](#known-gaps)                |
| **5.** | Agrees with the local copy                                                                     | [](/design/metadata/#local-and-server-metadata-equivalence) | Merge                                 | Not applicable                     |

- **L1.** The steps run in order. A value is shown, indexed or merged only after every required step.
- **L2.** A failure at step 1 or 2 takes the action of its state.
- **L3.** A failure at steps 3 to 5 is quarantine, never deletion. A newer schema is kept verbatim and not re-sealed ([](/design/versioning/#system-invariants)).
- **L4.** A group assertion declares no id: its album is the one it was read from, and its signature covers that album's id. An assertion that is unsigned, or does not verify under the album writer's IK, is refused at the open and at the merge.
- **L5.** A share record that does not open is shown as "unavailable", like a missing link.

## Size Bounds

- **B1.** A payload is held whole in memory, and takes a bound checked **before** allocation (proposed as a rule for every payload). The share record's bound is in [](/design/share-links/#storing-the-record); field bounds are in [](/design/threat-model/schema-rules/#schema-evolution-and-field-grammar).
- **B2.** A payload that cannot be bounded uses [](/design/core/crypto/streaming-encryption/).

## What the AEAD Provides

- **X1.** Confidentiality and integrity under the input key, for one kind and one scope id.
- **X2.** Authorship comes from the inner signature and the manifest. Order comes from the provenance chain (sidecars) or the merge rules (documents).
- **X3.** Ciphertext length is plaintext length plus a constant.

## Defers To

- Memory hygiene and its limits: [](/design/cryptography/#invariants), 2.
- Sidecar schema and canonical encoding: [](/design/metadata/#canonical-cbor-encoding).
- Document semantics: [](/design/metadata/#collaborative-metadata) and [](/design/metadata/#the-library-settings-document).

## Validation

- **V1.** Unit: round trip, tamper at every byte region, and an unknown suite refused.
- **V2.** Fuzz (`metadata_blob`): arbitrary bytes never open under a fixed key.
- **V3.** Unit: a superseded sidecar nonce is refused.
- **V4.** Unit: a sidecar survives the blob and back byte-identically.
- **V5.** Unit: every document kind derives its own key, and a group assertion opens only as one.
- **V6.** Unit: an assertion its album's writer did not sign is refused at the open and at the merge.
- **V7.** Unit: the share record's sealing vectors, shared with the browser.

## Known Gaps

- The header, its AAD, the commitment and header agreement are not implemented ([#1357](https://github.com/Capsulsaurus/Capsule/issues/1357)).
- Nonce refusal over every emitted metadata nonce is not implemented ([#1358](https://github.com/Capsulsaurus/Capsule/issues/1358)).
- Share records are not signed ([#1364](https://github.com/Capsulsaurus/Capsule/issues/1364)).
- The seals one key may make are not bounded ([#1510](https://github.com/Capsulsaurus/Capsule/issues/1510)).
- A document carries nothing that shows it is stale ([#1515](https://github.com/Capsulsaurus/Capsule/issues/1515)).
