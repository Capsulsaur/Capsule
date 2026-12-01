---
title: Asset and Metadata Encryption
description: How Capsule encrypts asset bytes and metadata blobs, the blob header and key commitment, and how a reader classifies a blob that will not open
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:a52c1876b7cda838a23063a6741a9da31e088aeb47c4c90704bb529619a29227
---

A **blob** is an encrypted byte string stored under its content address: one header, then one construction's output.

| Payload                                                                                            | Construction                                      |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Asset bytes: original, derivative                                                                  | [](#stream-construction)                          |
| Metadata blob, signed album and group documents, share metadata record, library-settings operation | Single-shot AEAD ([](#metadata-blob-wire-format)) |

- **G1.** All asset bytes and metadata blobs are encrypted client-side before crossing a network boundary.
- **G2.** `capsule-core::crypto::encryption` is the only caller of AES-256-GCM for user data.

## Shared Header and Reading Rules

### Blob Header

```text
offset len field          value
0      4   magic          0x89 'C' 'P' 'B'
4      1   format_version 0x01
5      1   kind           0x01 = STREAM, 0x02 = single-shot
6      2   suite_id       crypto_suite_id, u16 BE
8      4   key_epoch      amk_version the key is derived from, u32 BE; 0 = not AMK-derived
12     12  nonce          STREAM: nonce_prefix(7) || 0x00 x 5; single-shot: GCM nonce
24     32  commitment
```

- **H1.** Both constructions use this 56-byte layout.
- **H2.** A reader checks the content address first where one is known (state 1; a ranged read follows R3), then `magic`, `format_version`, `kind` and `suite_id`, before any other use of the blob. An unknown `format_version`, `kind` or `suite_id` is _unsupported_, never a guess; a wrong `magic` is state 3, or R2.
- **H3.** Version 1 fixes this header, 65,520-byte plaintext chunks and A1. Changing any is a new `format_version`; changing a primitive is a new `suite_id` ([](/design/cryptography/primitives/#versioning-identifiers)).
- **H4.** A STREAM header with a non-zero nonce byte 7–11 is malformed.
- **H5.** An asset blob's `key_epoch` is `key_mode = wrapped ? 0 : amk_version`; a metadata blob's is always `amk_version`. Every blob whose key is not AMK-derived, such as a share metadata record or a library-settings operation, carries `0`. It discloses nothing new: the server already sees `amk_version`.
- **H6.** The header is a deterministic function of the key, `kind`, `suite_id`, `key_epoch` and nonce.

### Key Commitment

`K` is the content key (K1, K2, M4, M6); `H24` is the first 24 header bytes.

```text
aead_key   = HKDF-SHA512(ikm = K, salt = H24, info = "blob-aead/v1",   L = 32)
commitment = HKDF-SHA512(ikm = K, salt = H24, info = "blob-commit/v1", L = 32)
```

- **C1.** `K` itself never keys AES.
- **C2.** A reader MUST compare the derived commitment with the header's in constant time **before** opening any chunk, and MUST NOT decrypt on a mismatch.
- **C3.** The signed manifest mirrors every blob's commitment ([](/design/cryptography/provenance/#asset-manifest)).
- **C4.** Assumption: the commitment is one-way in `K`, and two keys sharing one is a 256-bit HKDF collision, so the server may see it.

### Header as AAD

- **A1.** The full header is the AAD of **every** AEAD call: each STREAM chunk and the single-shot seal.

### Content Address

- **D1.** The content address is SHA-256 over the **whole blob, header included**; `ciphertext_hash`, `metadata_blob_hash` and **every** custody receipt over them cover it.
- **D2.** Blob length is `56 + ciphertext length`; server ciphertext size, quota and upload offsets count the header.

### Reading a Blob

- **R1.** A blob that will not open is in exactly one state: the first failing test, in order. Each has one action.

| #   | State                                 | Test                                                                                                                  | Client action                                                                                                                                                                                                                                                       |
| --- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Corrupt**                           | SHA-256 differs from the expected address                                                                             | Never decrypt. Discard, re-fetch from another copy ([](/design/backup-recovery/#recovery-paths), path 6), report the bad copy's holder. With a valid receipt: R6.                                                                                                   |
| 2   | **Unsupported**                       | `magic` right; `format_version`, `kind` or `suite_id` unknown                                                         | Never delete. Keep blob and records untouched; prompt an upgrade ([](/design/versioning/#system-invariants) 2, 5).                                                                                                                                                  |
| 3   | **Sealed bad at source** (structural) | Address matches; `magic` wrong, reserved bytes set, or N1–N4 fail                                                     | As 6.                                                                                                                                                                                                                                                               |
| 4   | **Key not held**                      | Not held: the AMK for `key_epoch`; wrapped asset: for the manifest's `amk_version`; share record: the share-scope key | Within the attested epoch range: _pending_ (K6), obtain the key (the missing commits, a history bundle or album escrow), retry. Outside the album's history entitlement: placeholder, not an error. Beyond the attested ceiling: terminal-reject.                   |
| 5   | **Wrong key**                         | Derived commitment differs                                                                                            | Do not decrypt. Re-obtain the AMK from the authority or album escrow; retry once. A surviving mismatch is a key divergence: surface it and run the [](/design/mls-resilience/#group-re-keying-ceremony).                                                            |
| 6   | **Sealed bad at source**              | Commitment matches, a tag fails                                                                                       | A re-fetch cannot help. Mark the asset unreadable, surface it against `created_by_device`, report it to the uploader, which re-seals with a `replace` if it holds the plaintext. A derivative is instead regenerated from the original with a `derivative-replace`. |

- **R2.** Without an expected address, test 1 cannot run: a wrong `magic` is _corrupt_.
- **R3.** A ranged read that meets a tag failure MUST escalate to a whole-blob address check (or the server's storage verify, [](/design/transfer/durability/)) before reporting state 6, and treats the window as corrupt until then.
- **R4.** A decrypting writer MUST discard plaintext emitted from a blob later classified 1, 5 or 6.
- **R5.** States, and R6, are typed outcomes across SDK, FFI and `--json`.
- **R6. Address disagreement.** A state 1 blob whose expected address a valid custody receipt names ([](/design/transfer/durability/#custody-receipts)) is kept, not discarded, and reported as an address disagreement ([](/design/threat-model/risks/)). It is still never decrypted.

### Header and Manifest Agreement

A manifest-holding reader, and the server at finalize, check keylessly each blob's header against its signed manifest:

- **N1.** `suite_id` = `crypto_suite_id`.
- **N2.** Asset blob: `key_epoch` = `0` if `key_mode = wrapped`, else `amk_version`. Metadata blob: always `amk_version`.
- **N3.** STREAM nonce prefix = `nonce_prefix`.
- **N4.** `commitment` = the mirrored commitment.
- **N5.** On disagreement the server refuses the bundle; a client classifies state 3.

### Key Envelopes

- **E1.** A key envelope (`nonce || ciphertext || tag` around a key: wrapped file key, drop KEM-DEM wrap, share scope wrap, master-key seal, password-wrapped secret) is a field of a signed or server-held record, never a blob. It has no blob header; its record names the opening key.
- **E2.** An envelope MUST NOT carry an unauthenticated selector. An in-band suite id or KDF parameters are bound as AAD; Argon2id parameters may instead be bounded ([](/design/cryptography/primitives/#password-based-kdf)).

## STREAM: Originals, Derivatives and Drops

### STREAM Construction

- **S1.** AES-256-GCM under STREAM (Hoang–Reyhanitabar–Rogaway–Vizár 2015), RustCrypto `aead::stream::{EncryptorBE32, DecryptorBE32}<Aes256Gcm>`, keyed by `aead_key`. It detects truncation, reordering and chunk deletion. Nonces: [](#stream-nonces).
- **S2.** A 65,520 B plaintext chunk becomes a 64 KiB ciphertext chunk (16-byte tag). Empty plaintext is one empty last chunk (a bare tag).
- **S3.** The upload protocol counts blob bytes, not STREAM chunks.
- **S4.** Plaintext byte `B` is in chunk `i = B / plaintext_chunk`, at blob offset `56 + i × ciphertext_chunk`. Any other stride or offset is a bug.
- **S5.** Chunk `i` decrypts independently. A ranged reader first rebuilds the header from the manifest, or reads bytes `0..56` once and caches them with the asset.

### Asset Key Derivation

AMKs (32 bytes, one version per epoch bump, held on member devices and escrowed): [](/design/cryptography/keys/#album-master-keys-amks).

- **K1. Derived mode** (default). Never stored; unique per encryption:

```text
file_key = HKDF-SHA512(ikm = AMK_v{amk_version}, salt = file_id || nonce_prefix, info = "asset-file/v1", L = 32)
```

- **K2. Wrapped mode**, only for external-origin assets such as an adopted drop ([](/design/web-upload/)). The guest's random `K` is the only stored per-file key ([](/design/cryptography/keys/#key-chain)):

```text
wrap_key         = HKDF-SHA512(AMK_v{n}, salt = file_id || wrap_nonce, info = "asset-keywrap/v1")
wrapped_file_key = wrap_nonce || AES-256-GCM(wrap_key, K)
```

- **K3.** The signed manifest records `key_mode = wrapped` ([](/design/cryptography/provenance/#asset-manifest)). Only the adopting `create` sets it; a later `replace` uses a derived key.
- **K4.** The adopter does not rewrite the guest's blob, whose `key_epoch` is `0`; the manifest's `amk_version` names the unwrapping AMK, and a reader takes the epoch from there.
- **K5.** A wrong wrapped key is _wrong key_, not _sealed bad at source_.
- **K6.** A manifest whose `amk_version` is within the MLS-attested epoch range ([](/design/cryptography/keys/#write-authorization)) but whose AMK has not arrived is _pending_ and retried. Only a version beyond the attested epoch, or still missing after the retry timeout, is escalated.

### STREAM Nonces

- **P1.** `nonce_prefix` is 7 bytes, a fresh CSPRNG draw on **every** encryption.
- **P2.** The chunk nonce is `prefix(7) || counter(4) || last_flag(1)`; the counter starts at zero.

### Encryption Workflow

W1–W5 run in order.

- **W1.** Derive `file_key` from the current AMK with a fresh `nonce_prefix`; build the header; derive `aead_key` and commitment.
- **W2.** Write the header, then STREAM-encrypt, hashing header and ciphertext incrementally (algorithm fixed by `crypto_suite_id`).
- **W3. Open after seal.** Decrypt every chunk just produced, at the offsets a reader uses, and compare the plaintext digest with the source's. Failure aborts the write. Releasing the original requires this check's record for the exact addressed bytes ([](/design/transfer/durability/#verify-before-destroy)).
- **W4.** Build and sign the manifest with device and write-tier signatures.
- **W5.** [](/design/transfer/upload/), re-deriving each range from the plaintext on disk.
- **U1.** The plaintext MUST NOT change under an upload: that would put two ciphertexts under one nonce. U2 and U3 run before any re-derived byte is sent.
- **U2. Source identity** (best-effort). Building the bundle records the source's size, modification time and file identifier; every later read checks them first.
- **U3. Chunk tags** (authoritative). The hashing pass records every chunk's tag; a re-derived chunk whose tag differs is never sent.
- **U4.** The bundle persists the tags, recorded under its key and prefix, until every blob of the bundle is `Completed` or the bundle is abandoned. A re-created session reuses the same key and prefix; the key is re-derived (K1), never persisted.
- **U5.** A range is sent only from whole chunks re-derived and checked, even where the range starts or ends inside a chunk.
- **U6.** Either mismatch aborts the blob with a typed source-changed error before that read's bytes are sent.
- **U7.** The finalize address check is the backstop: no bytes are stored under a wrong address.

## Single-Shot: Metadata

### Metadata Encryption

| Data                                                                        | Server view                                                    |
| --------------------------------------------------------------------------- | -------------------------------------------------------------- |
| CBOR metadata blob, incl. `dominant_color` and [](/design/thumbnails/#lqip) | Encrypted under the AMK; versioned and signed like a manifest  |
| `owner_id`, blob hash, blob size                                            | Plaintext                                                      |
| AI embeddings (search, faces)                                               | Plaintext locally only; always encrypted at rest on the server |

- **M1.** The plaintext is the signed `SidecarV1` ([](/design/metadata/#sidecar-schema-v1)) in canonical CBOR ([](/design/metadata/#canonical-cbor-encoding)); deterministic encoding is mandatory.

### Metadata Blob Wire Format

- **M2.** Implementations MUST produce and consume exactly `header (56, kind = 0x02) || AES-256-GCM(aead_key, nonce, plaintext, aad = header) || tag (16)`. Its `suite_id` MUST equal the manifest's `crypto_suite_id`.
- **M3.** `metadata_blob_hash` is committed with C3's commitment on every `create`, `replace` and `metadata-update`, under both manifest signatures.
- **M4. Key.** `K = HKDF-SHA512(AMK_v{n}, salt = blob_id || nonce, info = "metadata-blob/v1", L = 32)`.
- **M5. Nonce.** The 12-byte header nonce is a fresh CSPRNG draw.
- **M6.** Signed album and group documents, the share metadata record ([](/design/share-links/)) and library-settings operations ([](/design/metadata/#the-library-settings-document)) use this format with their own content keys. A signed document's key is M4's with the document's own id and its kind's label, so one kind never opens as another: `album-doc/v1` (`AlbumDocV1`), `stack-doc/v1` (`StackDocV1`), `group-assertion/v1` (the album-group assertion, under its album's id).
- **M7.** On decoding a **metadata blob**, the plaintext MUST equal the locally stored signed sidecar byte-for-byte and the hash MUST equal `metadata_blob_hash`, otherwise quarantine ([](/design/metadata/#local-and-server-metadata-equivalence)).

## Re-keying on Rewrite

`replace`, `derivative-replace` and `metadata-update` keep the same id and may land in the same epoch.

- **Q1.** A fresh nonce in the KDF salt re-rolls **both** key and nonce, so identical plaintext yields a different ciphertext and commitment.
- **Q2.** A prior `(key, nonce)` pair MUST NOT be reused.
- **Q3.** The writer refuses a `nonce_prefix` or metadata nonce it has already emitted for that id.
- **Q4.** At finalize the server refuses, keylessly, a manifest repeating a prior manifest's `(asset_id, amk_version, nonce_prefix)` with a different ciphertext hash, logs it at `ERROR` and reports it to the writer. An identical hash passes. This detects reuse across devices; it cannot contain it.

## Failure Modes

- **F1.** A blob that will not open recovers by its state ([](#reading-a-blob)):
  - corruption, truncation, reordering, a tampered or swapped header: state 1, path 6 of [](/design/backup-recovery/#recovery-paths);
  - unknown format: state 2;
  - wrong, stale or forged AMK: state 5;
  - bytes that disagree with a valid receipt's address: R6;
  - sealed bad by the uploader: state 6.
- **F2. Nonce reuse:** the writer re-seals with a `replace` under a fresh prefix; exposure is confined to that file key.
- **F3. Sealed bytes that do not open** (W3): the write aborts; the source is kept.

## Validation

- **V1.** Round-trip and fixed vectors for both constructions, header included, from an independent AES-GCM and HKDF implementation.
- **V2.** STREAM bit flip, swap, drop, last-flag toggle and every single-byte header change, on every chunk, are rejected.
- **V3.** Ranged reads (S4) match the plaintext slice; stitched ranges equal sequential decrypt.
- **V4.** One fixture per state maps to its typed outcome; a ranged tag failure stays unclassified until R3's check.
- **V5.** A ciphertext opening under two keys is rejected under the uncommitted key; the compare is constant-time.
- **V6.** Each N1–N4 disagreement triggers N5, including a wrapped asset's asset blob with `key_epoch = amk_version` and its metadata blob with `key_epoch = 0`; its asset blob with `key_epoch = 0` and non-zero `amk_version` agrees.
- **V7.** Metadata blob determinism against the shared canonical-CBOR vectors: a **blocking** cross-language gate.
- **V8.** Rewriting one id and epoch changes key, nonce and commitment; a reused nonce is refused.
- **V9.** Sidecar → blob → sidecar is byte-identical and hash-matches; a one-byte local mutation fails.

## Status

### Known Gaps

| Surface                                                                                                                                             | Status                                                                               | Issue                                                        |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| S2, P1, P2; the K1, K2 and M4 derivations (their result keys AES directly until the header lands; K2 has no production caller); U2–U6 for originals | Implemented                                                                          |                                                              |
| H1–H6, C1–C3, A1, header-inclusive D1–D2, R1–R6, N1–N5, M2, the commitment part of M3                                                               | Planned; blobs are headerless STREAM, or `suite, nonce, ciphertext, tag` with no AAD | [#1357](https://github.com/Capsulsaurus/Capsule/issues/1357) |
| W3; Q3 over every emitted prefix or metadata nonce                                                                                                  | Planned; the base guard compares one superseded prefix                               | [#1358](https://github.com/Capsulsaurus/Capsule/issues/1358) |
| S4, S5 in production fetches                                                                                                                        | Planned                                                                              | [#1388](https://github.com/Capsulsaurus/Capsule/issues/1388) |
| Whether derivatives get their own KDF label                                                                                                         | Undecided                                                                            | [#1362](https://github.com/Capsulsaurus/Capsule/issues/1362) |
| Q4                                                                                                                                                  | Planned                                                                              | [#1409](https://github.com/Capsulsaurus/Capsule/issues/1409) |
| E2                                                                                                                                                  | Planned; drop and share scope wraps carry an unauthenticated suite prefix            | [#1410](https://github.com/Capsulsaurus/Capsule/issues/1410) |
