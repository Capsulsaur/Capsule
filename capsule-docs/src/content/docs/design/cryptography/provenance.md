---
title: Signed Manifests and Provenance
description: Capsule's signed asset manifest, append-only provenance chains, and derivative provenance
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:b2a3e0c43a4e0562f8eec3f914b2cc974cee961f7447d13a27105a042f4ea507
  basis: sha256:28a5fdebf96d5ed4f5560a26a5d1f8d3ecd6d41033287be8b4228e7055fd1108
---

- **I1.** Every stored asset carries a client-signed **manifest**, and its manifests form an **append-only, hash-chained provenance log** (`capsule-core/src/crypto/provenance/`).
- **I2.** The log separates legitimate writes from malicious or buggy ones after the fact and defeats stale revival ([](/design/threat-model/scenarios/#damage-scenario--invariant-map)).
- **I3.** Verification is the `verify_asset` chokepoint ([](/design/cryptography/keys/#write-authorization)). The server-signed counterpart is the custody receipt ([](/design/transfer/durability/#custody-receipts)).

## Asset Manifest

- **M1.** The manifest is one signed record, not a Merkle tree: STREAM ([](/design/cryptography/encryption/#stream-construction)) catches chunk tampering, truncation and reordering. Load-bearing fields:

| Field                                           | Rule                                                                                                                                                                                                       |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crypto_suite_id`, `protocol_version`           | Signed suite ([](/design/cryptography/primitives/#versioning-identifiers)) and album protocol pin; not downgradable.                                                                                       |
| `file_id`, `album_id`, `amk_version`            | `amk_version` selects the epoch whose write-tier key verifies `write_sig`.                                                                                                                                 |
| `ciphertext_hash`                               | Content address of the original blob, header included ([](/design/cryptography/encryption/#content-address)), hashed while streaming.                                                                      |
| `key_commitment`                                | The original blob's key commitment, mirrored from its header ([](/design/cryptography/encryption/#key-commitment)). Present wherever `ciphertext_hash` is.                                                 |
| `metadata_blob_hash`, `metadata_key_commitment` | Content address and key commitment of the encrypted metadata blob ([](/design/cryptography/encryption/#metadata-encryption)). Present on `create`, `replace`, `metadata-update` only, and always together. |
| `plaintext_size`, `chunk_size`, `nonce_prefix`  | STREAM parameters; `nonce_prefix` is random per file and equals the blob header's.                                                                                                                         |
| `key_mode`, `wrapped_file_key`                  | `derived` (default) or `wrapped` (key sealed under the AMK); M11.                                                                                                                                          |
| `created_by_user`, `created_by_device`          | The **signer of this record**; the creator is the `create` record's signer.                                                                                                                                |
| `client_version`                                | Exact build ([](#client-build-identification)); audit-only.                                                                                                                                                |
| `timestamp`                                     | Self-asserted; audit-only.                                                                                                                                                                                 |
| `action`                                        | Closed set owned by [](/design/authorization/#the-closed-action-set).                                                                                                                                      |
| `prior_provenance_hash`                         | SHA-256 of the previous manifest. Null **only** on `create`, else rejected by client and server.                                                                                                           |
| `retention_until`                               | Set only on `delete` (retention window: [](/design/organization/#retention-window)).                                                                                                                       |
| `device_sig`, `write_sig`                       | Hybrid Ed25519 + ML-DSA-65 over all fields. **Both, and both halves, must verify.**                                                                                                                        |

- **M2.** `device_sig` proves provenance: it is by the uploading DSK ([](/design/cryptography/keys/#device-keys)), chained to the user IK via the device directory ([](/design/cryptography/keys/#device-directory)).
- **M3.** `write_sig` proves write authority at `amk_version`: it is by the epoch's write-tier key ([](/design/cryptography/keys/#album-master-keys-amks)).
- **M4. Physical placement.** The manifest is never embedded in ciphertext. It is the bundle's **envelope object**: server-visible canonical CBOR (no secrets), uploaded under the `provenance` blob role ([](/design/transfer/upload/#what-gets-uploaded)) and stored verbatim, so the index is rebuildable without PostgreSQL ([](/design/filesystem/server/#recovering-the-index-from-blobs-alone)).
- **M5.** The server also projects the fields it reads into PostgreSQL.
- **M6.** Other blobs are referenced by hash only.
- **M7. The signed bytes are the served bytes.** No surface, whether the sync feed ([](/design/sync/#discovering-what-changed)), an index rebuild or [](/design/federation/), may re-encode a manifest from the projection: the projection holds no signature, and signatures cover one exact encoding.
- **M8. Commitment mirror.** A manifest holder can check its key before fetching a byte, and the server can check each blob's header against the manifest without a key ([](/design/cryptography/encryption/#header-and-manifest-agreement)). It adds no trust: `ciphertext_hash` already covers the header.
- **M9.** A rewrite re-rolls keys ([](/design/cryptography/encryption/#re-keying-on-rewrite)).
- **M10.** The signed `metadata_blob_hash` binds server metadata to the client's sidecar ([](/design/metadata/#local-and-server-metadata-equivalence)).
- **M11.** Wrapped key mode exists only for an adopted web-upload drop ([](/design/web-upload/#why-adopt-in-place)). It is set on the adopting `create`, never on `replace`, and is authorization-neutral ([](/design/cryptography/encryption/#asset-key-derivation)).

**Wire presence rules (normative).** Present-`null` and absent keys sign differently:

- **W1.** `prior_provenance_hash` and `retention_until` encode as **present `null`** when unset.
- **W2.** `metadata_blob_hash`, `metadata_key_commitment`, `key_mode`, `wrapped_file_key`, `upgraded_from`, and the `DerivativeManifest`'s `amk_version` and `protocol_version` encode as **absent keys** when unset.
- **W3.** Absent `key_mode` means `derived`; writing it explicitly breaks verification.
- **W4.** A key the reader does not know is kept verbatim, re-emitted canonically beside the known keys, and covered by both signatures (invariant 2 of [](/design/versioning/#system-invariants)).
- **W5.** A newer writer's manifest that only adds a field verifies on an older reader; stripping the field fails verification.

## Client Build Identification

- **B1.** `client_version` and `generated_by_client` pin a write to its exact build:

```text
client_version = client_id "/" semver "+" commit [".dirty"]
client_id      capsule-ios | capsule-android | capsule-web | capsule-cli | <out-of-repo client id>
commit         git hash of the client's own tree (full, or a prefix of at least 12 hex chars)
```

Example: `capsule-ios/1.4.2+9f3a1c7d2b4e`.

- **B2.** It carries nothing else (no OS or model).
- **B3.** It is audit-only: the server enforces only the size bound ([](/design/threat-model/schema-rules/)). Parser: `capsule-core/src/client_build.rs`.

## Provenance of Library Modifications

- **P1.** Every data or metadata change appends a record anchored by its manifest ([](#asset-manifest)).

### Chained, Append-Only Structure

```text
ProvenanceRecord { version, asset_id, manifest, prior_provenance_hash }
```

- **C1.** `version` is an integer (currently `1`) that sorts first in canonical CBOR and is decoded before anything else.
- **C2.** A record of a version the reader does not implement is quarantined and kept, never applied or dropped (invariants 3 and 5 of [](/design/versioning/#system-invariants)).
- **C3.** The record's `prior_provenance_hash` mirrors the manifest's, so the link is signed. The match is a checked invariant: a record whose copies differ is **rejected**.
- **C4.** Rewriting any past record breaks the forward walk from `create`.
- **C5.** Clients cache the verified head. Full walks run on first fetch, restore, or suspected tamper.
- **C6.** A signed checkpoint record is the designated v2 extension, on which the server's compaction of superseded provenance depends ([](/design/filesystem/server/#uniform-opaque-blobs)). Until it is defined ([](#known-gaps)), a superseded record is released only by a purge.

### What an Attacker With All Current Keys Still Cannot Do

An attacker holding every current DSK, AMK and write-tier key:

- **K1.** **can** append;
- **K2.** **cannot rewrite** a past record, which needs a hybrid signature by the device that signed it, verifiable via the device directory ([](/design/cryptography/keys/#device-directory)). The attacker is one that holds only the **current** keys. Whoever also holds the past signing keys of those devices can rewrite what they signed: a sponsor holds every key of its sponsorees, past ones included ([](/design/cryptography/keys/#damage-bound-under-sponsor-compromise), S6);
- **K3.** **cannot remove** one, because successors carry its hash. History is read-only.

### Legacy Inherited-Device Records

Stored libraries hold continuations whose `created_by_*` was copied from the chain head while the current device signed. Such records from a second device of the account never verify.

- **L1.** They are quarantined in place, with a distinct signal. They are never re-signed and never accepted with a gap; there is no migration.
- **L2.** The chain stalls: later records fail as `ForgedChain` and the asset stays at its last verified state.
- **L3.** A `BadDeviceSig` becomes `LegacyInheritedDevice { named_device, signing_device, record_hash }` only when **all** of these hold, which is unreachable without an account device key:
  1. the record is a continuation;
  2. `device_sig` verifies under a **different** device of the same directory, listed in the directory version the record is checked against; no `timestamp` is compared with `added_at` (invariant 7 of [](/design/threat-model/validation/#server-side-validation-invariants));
  3. every other check passes (epoch attested, `write_sig`, chain link).
- **L4.** `record_hash` lets later `ForgedChain` verdicts be filed under the stall rather than as an attack. Reporting changes; acceptance does not.
- **L5.** A shared-album member's write cannot meet condition 2 and stays `Rejected(BadDeviceSig)`.

### Physical Storage

- **S1. Client:** append-only `media/{YYYY}/{YYYY-MM}/{uuid}.provenance.cbor`, kept as a tombstone after hard-delete. It is a **non-authoritative cache**, rebuilt from the server on mismatch.
- **S2. Server:** the append-only envelope sequence, served unchanged.
- **S3.** The server reads `prior_provenance_hash`, `action` and `retention_until` to enforce chain advance and the purge floor keylessly ([](/design/threat-model/validation/#server-side-validation-invariants)).
- **S4.** No API overwrites or deletes an entry: the action set ([](/design/authorization/#the-closed-action-set)) has no such action and invariant 17 ([](/design/threat-model/validation/#in-the-index-critical-section-every-manifest-write-upload-or-lifecycle)) refuses non-advancing writes.

## Derivative Provenance

- **D1.** Derivatives are signed so no client can silently overwrite another's.
- **D2.** `DerivativeManifest` differs from `AssetManifest` in:
  - `source_asset_id`;
  - `role`, a closed set: `thumbnail | preview | embedding` (LQIP lives in the signed sidecar instead);
  - `format`, closed, where the sentinel `original` means the tier is the original (no blob), is local, and is never shipped or accepted from a peer ([](/design/thumbnails/#derivative-provenance));
  - `generated_by_*`, `generated_at`, and `model_id`/`model_version` (embeddings);
  - `amk_version` and `protocol_version`, **required on every real write** (absent only in legacy fixtures);
  - `key_commitment` of the derivative blob, present exactly when the tier has a blob;
  - `prior_provenance_hash`, chained per `(asset_id, role)`;
  - `device_sig` and `write_sig`, under the same rules as the asset manifest.
- **D3.** It travels as the `derivative_manifest` blob, served verbatim. Only it carries the `nonce_prefix` and `amk_version` that open the derivative.
- **D4.** An overwrite is a `derivative-replace` on the role's chain.
- **D5.** `verify_derivative` checks both signatures, `source_asset_id` and the chain link.
- **D6.** The receiver walks each role's chain from its start. A refused or forked link stops the walk: the prefix is accepted and the rest quarantined and surfaced, never applied.

## Failure Modes

| Failure                                          | Detected / contained by                                                                                           | Recovery                                              |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Stale revival (an old, valid manifest re-served) | `prior_provenance_hash` chain, client and server ([](/design/threat-model/validation/))                           | Quarantine; chain advance refused                     |
| Suite downgrade                                  | Both signatures cover `crypto_suite_id` and `protocol_version`                                                    | Quarantine                                            |
| Derivative poisoning                             | `DerivativeManifest` chain ([](#derivative-provenance))                                                           | Unsigned overwrite rejected; existing derivative kept |
| Blob header disagrees with its manifest          | Keyless header check at finalize and on read ([](/design/cryptography/encryption/#header-and-manifest-agreement)) | Refused at upload; _sealed bad at source_ on read     |

## Validation

Negative cases map to [](/design/threat-model/scenarios/#damage-scenario--invariant-map).

- **V1. `verify_asset`:** fixed positive vectors, and one negative fixture each for reader-signed, retired epoch, wrong epoch, forged cert chain (an unknown device, or one not yet listed in the directory version in force at receipt, whatever its `timestamp`), replay and suite downgrade.
- **V2. Wrapped key:** tampering with `key_mode` or `wrapped_file_key` fails verification; a valid wrapped key unwraps and decrypts.
- **V3. Commitment mirror:** a manifest whose `key_commitment` or `metadata_key_commitment` differs from the blob header is refused by the server and classified by the client; `metadata_key_commitment` without `metadata_blob_hash` fails verification.
- **V4. Chain advance:** a wrong `prior_provenance_hash` is rejected by both client and server.
- **V5. Append-only:** dropped or rewritten records break the walk, the server refuses overwrite and delete, and a tampered cache is rebuilt.
- **V6. Derivative poisoning:** a `derivative-replace` that does not chain to the `(asset_id, role)` head is rejected and the existing derivative is kept.
- **V7. Client build:** producers emit the grammar with a real commit; arbitrary strings still verify.
- **V8. Byte-identical serving (smoke):** every serving surface returns uploaded bytes; a server re-encode fails the signature.
- **V9. All current keys:** rewriting a past record is detected.

The cross-module upload→verify path is in the [E2E case index](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-e2e/src/lib.rs).

## Known Gaps

- **Client ids outside the grammar.** A producer that injects no id emits `capsule-core` (`CORE_CLIENT_ID` in `capsule-core/src/client_build.rs`), and that file's comments also name `capsule-desktop`; B1 lists neither.
- **The checkpoint record has no format.** [](/design/filesystem/server/#uniform-opaque-blobs) releases superseded records against it, so until these are fixed no superseded record is compacted ([#1479](https://github.com/Capsulsaurus/Capsule/issues/1479)):
  - **Form.** Whether it is a new `action` in the closed set ([](/design/authorization/#the-closed-action-set)) or a new `ProvenanceRecord` `version`, and how a reader that does not implement it keeps it quarantined without stalling the chain ([#1479](https://github.com/Capsulsaurus/Capsule/issues/1479)).
  - **What it attests.** The hash and chain position of the record it covers, plus the state a device that first sees the asset needs without the walk: the `create` record's signer and `timestamp`, the newest `metadata_blob_hash` and `metadata_key_commitment`, the original's `ciphertext_hash` and `key_commitment`, and any open `retention_until` ([#1479](https://github.com/Capsulsaurus/Capsule/issues/1479)).
  - **Signer.** Which devices may sign it (any authorized writer, or only the asset owner's devices), and the `amk_version` whose write-tier key signs `write_sig`. This bounds the one new power it grants: an attacker holding current keys could otherwise make the server release history that [](#what-an-attacker-with-all-current-keys-still-cannot-do) says it cannot remove ([#1479](https://github.com/Capsulsaurus/Capsule/issues/1479)).
  - **Checks.** The rule a reader applies in place of the walk, and the server's keyless checks (the covered record is in the chain, and no `delete` at or before it has an open retention window), which [](/design/threat-model/validation/) must state as an invariant ([#1479](https://github.com/Capsulsaurus/Capsule/issues/1479)).
