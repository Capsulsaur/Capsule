---
title: Signature Coverage
description: What every signature in Capsule covers, who signs it and who verifies it
maturity: tentative
audit: none
---

One row per signed object: the signer, the signed bytes and the verifiers. The scheme is [](/design/cryptography/primitives/#signature-scheme)'s; asset acceptance is [](/design/cryptography/keys/#write-authorization)'s.

## Where It Lives

| Part                     | Module                                    |
| ------------------------ | ----------------------------------------- |
| Scheme and `Signer` seam | `capsule-core::crypto::keys`              |
| Manifest acceptance      | `capsule-core::crypto::verify_asset`      |
| Derivative acceptance    | `capsule-core::crypto::verify_derivative` |
| Upgrade intents          | `capsule-core::crypto::upgrade`           |
| Server signer check      | `capsule-server::upload::signer`          |
| Server attestation       | `capsule-server::attestation`             |

- **I1.** A "core" below is the canonical CBOR of the named structure without its signatures. DSK, IK and write-tier keys are [](/design/cryptography/keys/)'s.

## Client-Signed Objects

| Object                                | Signer                                                     | Signed bytes                                                              | Client verifies                                             | Server verifies                |
| ------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------ |
| Asset manifest                        | Sealing device's DSK **and** the epoch's write-tier key    | Core                                                                      | Both, in `verify_asset`                                     | DSK, at finalize               |
| Provenance record                     | By its manifest                                            | The link is mirrored in the manifest                                      | Mirror and chain                                            | Mirror and chain advance       |
| Derivative manifest                   | Generating device's DSK **and** the epoch's write-tier key | Core                                                                      | Both, in `verify_derivative`                                | DSK, at finalize (planned, C7) |
| Sidecar                               | User IK                                                    | Map without `signature`                                                   | IK, then the manifest's hash                                | — (sealed)                     |
| Album and stack documents             | User IK                                                    | Map without `signature`                                                   | IK                                                          | — (sealed)                     |
| Album-group assertion                 | User IK                                                    | Map without `signature`, with the id of the album that carries it         | IK of the album's writer, at the open and at the merge      | — (sealed)                     |
| Device directory                      | User IK                                                    | Core                                                                      | IK, version floor                                           | IK anchor, version advance     |
| Revoke-all proof                      | User IK                                                    | `capsule/revoke-all/v1` and the challenge                                 | —                                                           | IK anchor                      |
| Album roster                          | Owner device's DSK                                         | `AlbumRoster`                                                             | DSK, unrevoked                                              | DSK, unrevoked, version step   |
| Upgrade intent                        | Proposing device's DSK                                     | `UpgradeIntent`, `album_id` included                                      | DSK, unrevoked, this album, sent by the proposer's own leaf | DSK, unrevoked, this album     |
| MLS leaf binding                      | Device's DSK                                               | User, device and MLS leaf key                                             | At admission                                                | —                              |
| Epoch attestation                     | Album admin key                                            | Album, epoch and write-tier public key                                    | `admin_chain_verifies`                                      | —                              |
| Backup MANIFEST                       | Exporting device                                           | Core, under the HMAC of [](/design/backup-recovery/#container-format) too | On restore                                                  | —                              |
| Peering hello                         | Device's DSK                                               | `capsule-peering-hello-v1/`, role and TLS exporter                        | Both peers                                                  | —                              |
| Library-settings operation (proposed) | Device                                                     | [](/design/metadata/#the-library-settings-document)                       | Specified there                                             | — (sealed)                     |

- **I2.** The upgrade intent's checks are [](/design/versioning/#album-upgrade-ceremony)'s (step 1), and the assertion's are [](/design/federation/)'s (AA4). The album id of an assertion is signed but not stored: the reader supplies the album it read it from.
- **I3.** A merge that changes an assertion drops its signature, and whoever emits it signs it again.

## Server-Signed Objects

| Object                        | Signer                 | Signed bytes                              | Verifier               |
| ----------------------------- | ---------------------- | ----------------------------------------- | ---------------------- |
| Custody receipt               | Server attestation key | Core                                      | Client, pinned key     |
| Storage attestation           | Server attestation key | Core, the client's nonce included         | Client, pinned key     |
| Owner-ledger entry            | Server attestation key | Core                                      | Server, scrub, rebuild |
| Federation requests and hints | Server operational key | Context and claim map                     | Peer server            |
| Federation report             | Server operational key | `ReportClaim`                             | Peer server            |
| Access token                  | Server token key       | Token claims; its `device_id` is advisory | Server                 |

## Coverage Rules

- **C1. Blobs are signed through their address.** The manifest signs `ciphertext_hash` and `metadata_blob_hash`, and a derivative manifest signs its own. A valid blob is one whose address a valid manifest names.
- **C2.** An address fixes the header under it, so a manifest holder can check both keylessly ([](/design/cryptography/encryption/#header-and-manifest-agreement)).
- **C3.** Bytes are attributed to a signer by the whole-blob address, or by a signed cut (proposed), and by nothing else ([](/design/core/crypto/streaming-encryption/#releasing-plaintext)).
- **C4. The signer is the sealing device.** Under delegation the uploader is another device of the account ([](/design/peering/#delegation)). Every verifier resolves the device the manifest names, and the server requires both to belong to one account.
- **C5. No timestamp authorizes.** The server judges a device by the directory in force at receipt ([](/design/threat-model/validation/#server-side-validation-invariants), 7).
- **C6. Manifest schema.** The signed `version` is judged before any other field is relied on. The schema this build implements is judged, a newer asset-manifest schema is **held** verbatim until the update, and an older or malformed one is refused ([](/design/cryptography/keys/#write-authorization), W9). A derivative manifest of any other version is refused.
- **C7.** At finalize, the derivative-manifest role runs the same signer check as the provenance role, and its `source_asset_id` is the session's asset (planned).
- **C8.** A create is judged by the epoch that admitted it, and a joiner checks its key history against the group context. Proposed: ADR-0036.
- **C9.** A guest drop has no signature until adoption. The adopter's manifest is the first, made only after the check of [](/design/web-upload/#4-review-and-adopt-in-place-native-client-provisioning-user).
- **C10.** Write-tier signatures are verified by clients only. The server does not authorize.
- **C11.** Proposed: the issuing device signs the share record and its scope, inside the sealed record.

## Invariants

- **N1.** Both hybrid halves verify, or the signature is invalid.
- **N2.** A verifier checks the canonical encoding of everything it received, unknown keys included, never of the fields it knows alone.
- **N3.** The signed records [](/design/versioning/#validation) (V9) lists keep the keys a newer writer added, nested records included, and verify only with them. A key a structure supplies from its surroundings, such as an assertion's album id, is refused when stored.
- **N4.** An unset optional has one encoding: an absent key. `revoked_at` and `dek_public` in the directory follow it ([](/design/cryptography/keys/#device-directory), Y5).
- **N5.** Nothing signs for a third party: the server never re-signs a client object.

## Validation

- **V1.** Unit: negative fixtures for manifests and derivatives.
- **V2.** Unit: each record of N3 keeps unknown keys under its signature.
- **V3.** Unit: only the current manifest schema is judged, and sync holds a newer one unapplied; the server refuses both newer and older.
- **V4.** Unit and integration: an upgrade intent for another album, or by a revoked device, is refused by member and server; one from another leaf is refused by a member.
- **V5.** Unit: an unset `revoked_at` is wire-absent.
- **V6.** Unit: an assertion verifies only for the album that carries it.
- **V7.** Conformance: the server refuses an altered, foreign or revoked manifest signer.
- **V8.** E2E: a delegated upload verifies against its origin.
- **V9.** Smoke, planned: the server refuses a derivative manifest no device signed (C7).

## Known Gaps

- Header and manifest agreement is not implemented ([#1357](https://github.com/Capsulsaurus/Capsule/issues/1357)).
- OpenMLS albums are not wired into the library ([#1359](https://github.com/Capsulsaurus/Capsule/issues/1359)).
- Key deliveries are not bound to the sender leaf ([#1360](https://github.com/Capsulsaurus/Capsule/issues/1360)).
- The server check of C7 is not implemented ([#1363](https://github.com/Capsulsaurus/Capsule/issues/1363)).
- Share records and scopes are not signed ([#1364](https://github.com/Capsulsaurus/Capsule/issues/1364)).
- Restore takes the exporter's key from its caller ([#1443](https://github.com/Capsulsaurus/Capsule/issues/1443)).
- Escrow writes are not signed ([#1444](https://github.com/Capsulsaurus/Capsule/issues/1444)).
- The group context carries no role map, so commits are not checked against roles ([#1476](https://github.com/Capsulsaurus/Capsule/issues/1476)).
- The directory version in force at receipt is not used for C5 ([#1483](https://github.com/Capsulsaurus/Capsule/issues/1483)).
- C8 is not implemented ([#1505](https://github.com/Capsulsaurus/Capsule/issues/1505)).
- Signed objects do not all state their kind ([#1507](https://github.com/Capsulsaurus/Capsule/issues/1507)).
- A document carries nothing that shows it is stale ([#1515](https://github.com/Capsulsaurus/Capsule/issues/1515)).
- Nothing in production resolves a group assertion's author ([#1516](https://github.com/Capsulsaurus/Capsule/issues/1516)).
