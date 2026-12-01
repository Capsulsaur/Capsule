---
title: Cryptographic Primitives
description: Single-source-of-truth inventory of every cryptographic primitive Capsule uses
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:e1ad95437c68f670a0cdd436c3ef6a7287ee5676eeb684e388879145813f634b
  basis: sha256:5eac6ba753a4d8bb09a98fa7dbde2b1ee8102d3a8b38496d70d54402c4f56008
---

- **I1.** This page is the single source of truth for primitives: other docs link here and never restate. Constants: `capsule-core/src/crypto/primitives.rs`.

## Primitives Inventory

| Primitive                                  | Choice                                                                                                                    | Used for                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| [](#cryptographic-hash)                    | SHA-256                                                                                                                   | Content addressing, integrity                             |
| [](#key-derivation)                        | HKDF-SHA512                                                                                                               | Per-file, per-blob, per-album keys                        |
| [](#password-based-kdf)                    | Argon2id, device-tier parameters                                                                                          | Escrow and backup unwrap, share-link and drop passphrases |
| [](#bulk-aead)                             | AES-256-GCM (+ STREAM, [](/design/cryptography/encryption/#stream-construction))                                          | Asset and metadata ciphertext                             |
| [](#mls-control-aead)                      | ChaCha20-Poly1305                                                                                                         | MLS's own messages                                        |
| [](#signature-scheme)                      | Hybrid Ed25519 + ML-DSA-65; ECDSA P-256 for Ed25519 in a hardware device key ([](/design/cryptography/keys/#device-keys)) | Identity, device, manifest, write tier                    |
| [](#kem)                                   | X-Wing (X25519 + ML-KEM-768); P-256 for X25519 in a hardware DEK ([](/design/cryptography/keys/#device-keys))             | MLS HPKE, DEKs, Drop Keys                                 |
| [](#mls-ciphersuite)                       | `MLS_256_XWING_CHACHA20POLY1305_SHA256_Ed25519` (`0x004D`)                                                                | Group key management                                      |
| [](#randomness)                            | OS CSPRNG (`getrandom`)                                                                                                   | All keys, salts, nonces                                   |
| [](/design/networking/#transport-security) | TLS 1.3, hybrid X25519+ML-KEM                                                                                             | Client–server, server–server                              |

## Versioning Identifiers

- **S1.** Mismatches **fail closed**.

| Identifier            | Type         | Owner                                            | Carried in                                                                                                                                                                                           |
| --------------------- | ------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `crypto_suite_id`     | `u16`        | this doc                                         | every AssetManifest ([](/design/cryptography/provenance/#asset-manifest)), every blob header ([](/design/cryptography/encryption/#blob-header)), backup MANIFEST.cbor ([](/design/backup-recovery/)) |
| blob `format_version` | `u8`         | [](/design/cryptography/encryption/#blob-header) | every blob header                                                                                                                                                                                    |
| `protocol_version`    | `YYYY-MM-DD` | [](/design/versioning/)                          | every AssetManifest, every request (negotiation: [](/design/threat-model/validation/#protocol-and-capability-negotiation)), the album's MLS pin                                                      |
| `sidecar_schema`      | `u16`        | [](/design/metadata/#sidecar-schema-v1)          | CBOR sidecar field 0                                                                                                                                                                                 |

- **S2.** `crypto_suite_id = 0x0001` is exactly the inventory above. Retiring a primitive adds a new suite id and never edits the existing row. Old suite ids stay verifiable and decryptable forever.
- **S3.** Suite ids are a Capsule namespace, unrelated to MLS ciphersuite codepoints.
- **S4.** Manifest signatures cover `crypto_suite_id` and `protocol_version`, so a downgrade cannot be produced silently.
- **S5.** A blob's `suite_id` is authenticated as AEAD associated data, so it cannot be swapped even where no manifest is at hand ([](/design/cryptography/encryption/#header-as-aad)).

## Per-Primitive Choices

### Cryptographic Hash

- **H1.** SHA-256 everywhere.
- **H2.** The content-address hash is the value the signed manifest commits to and upload verifies ([](/design/cryptography/provenance/#asset-manifest)).

### Key Derivation

- **K1.** HKDF-SHA512, for a ~256-bit margin under Grover.
- **K2.** Every derivation MUST use a versioned `info` string and a scope-unique salt.
- **K3. Master-key seals.** The master key never keys an AEAD directly. Each kind of secret it seals has its own subkey, and the kind and the id the secret belongs to (user, device, album or upload link) are authenticated, so a seal opens only as the kind and for the id it was made for:

```text
aad      = label || id(16)
seal_key = HKDF-SHA512(ikm = master_key, salt = id, info = label, L = 32)
sealed   = nonce(12) || AES-256-GCM(seal_key, nonce, aad, plaintext)
```

| `label`                             | Seals                                         | `id`        |
| ----------------------------------- | --------------------------------------------- | ----------- |
| `master-seal/account-identity/v1`   | IK seeds in the account file                  | `user_id`   |
| `master-seal/identity-escrow/v1`    | The sealed identity beside the escrow         | `user_id`   |
| `master-seal/device-signing/v1`     | Software DSK seeds in the account file        | `device_id` |
| `master-seal/device-encryption/v1`  | Software DEK seed in the account file         | `device_id` |
| `master-seal/device-signer-seed/v1` | ML-DSA seed of a hardware-bound device signer | `device_id` |
| `master-seal/album-store/v1`        | The device's album keystore file              | `device_id` |
| `master-seal/album-escrow/v1`       | One album's key escrow                        | `album_id`  |
| `master-seal/drop-key/v1`           | Private half of an upload link's Drop Key     | `link_id`   |

### Password-based KDF

- **P1.** Argon2id with a 32-byte random salt, only for secrets a person types: the recovery secret, and share-link and drop passphrases ([](/design/share-links/), [](/design/web-upload/)).
- **P2.** Cost is chosen by device tier at **wrap** time (`DeviceTier::params`), stored in-band, and honoured at unwrap on any device **within fixed bounds**:

| Parameter       | Floor                       | Ceiling |
| --------------- | --------------------------- | ------- |
| Memory `m`      | 128 MiB (the `LowRam` tier) | 1 GiB   |
| Iterations `t`  | 3                           | 8       |
| Parallelism `p` | 1                           | 4       |

- **P3.** Trust boundary: the unwrapping device does not control where the parameters come from. The server serves the escrow and share-link wrapped secrets, and a link issuer mints a drop passphrase.
- **P4. Wrap** refuses parameters below the floor or above the ceiling.
- **P5. Unwrap** checks the declared parameters against both bounds **before** running Argon2id. It refuses out-of-bounds ones with a typed `params out of bounds` error, distinct from a wrong passphrase.
- **P6.** The floor is consistency, not the brute-force defence, which is fixed by the cost the honest writer chose. Rewriting the declared cost of an existing blob only yields a wrong key, because the attacker cannot re-wrap a secret it does not hold.
- **P7.** Raising the ceiling is a release decision, made in this table. A writer never emits parameters an older reader in the supported window would refuse ([](/design/versioning/#update-policy)).

### Bulk AEAD

- **A1.** AES-256-GCM, hardware-accelerated on every target.
- **A2.** Nonce misuse is closed structurally: STREAM gets a fresh file key per encryption and each metadata blob a fresh CSPRNG nonce ([](/design/cryptography/encryption/#re-keying-on-rewrite)).
- **A3.** GCM is not key-committing, so every blob carries an HKDF key commitment and keys AES with a subkey of its content key ([](/design/cryptography/encryption/#key-commitment)).

### MLS Control AEAD

- **M1.** Fixed by the [](#mls-ciphersuite). MLS messages only, never user data.

### Signature Scheme

The boundary is signature **lifetime**, not signer:

| Scheme                                                      | Lifetime                         | Signatures                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **G1.** Hybrid Ed25519 + ML-DSA-65, both halves MUST verify | Long-lived identity and evidence | User IK, the recovery key ([](/design/cryptography/keys/#identity-rotation)), device keys, manifests, write-tier keys, custody receipts and storage attestations ([](/design/transfer/durability/#custody-receipts)), the weight registry's root and delegated signatures ([](/design/cryptography/keys/#project-release-keys)) |
| **G2.** Ed25519 only                                        | Short-lived, operational         | Server–server federation, federation capabilities ([](/design/federation/#federation-capabilities)), access-token JWTs ([](/design/authentication/#access-token))                                                                                                                                                               |
| **G3.** Ed25519, ciphersuite-pinned                         | —                                | The MLS LeafNode; its ML-DSA half lives at the identity layer ([](/design/cryptography/mls/))                                                                                                                                                                                                                                   |

### KEM

- **E1.** X-Wing is defined by the MLS ciphersuite. The hardware DEK's P-256 variant: [](/design/cryptography/keys/#device-keys).

### MLS Ciphersuite

- **C1.** `0x004D`, the X-Wing suite from `draft-mahy-mls-xwing` that OpenMLS ships via libcrux, not `draft-ietf-mls-pq-ciphersuites`.
- **C2.** Its SHA-256 is MLS-internal and independent of the content-address hash.
- **C3.** Migration posture: [](/design/cryptography/mls/).

### Randomness

- **R1.** OS CSPRNG only, never a self-seeded PRNG or hand-rolled nonce.

## Validation

- **V1.** Known-answer vectors (RFC, RustCrypto, OpenMLS) for every primitive.
- **V2.** Suite-id round-trip: a persisted `crypto_suite_id` dispatches to exactly its row.
- **V3.** Downgrade rejection: a manifest whose declared suite differs from its signed envelope is rejected.
- **V4.** Argon2id bounds: a wrapped secret one step outside each floor and ceiling is refused before any Argon2id work, with the bounds error, on every platform including the browser.

## Known Gaps

The Argon2id bounds are not enforced: `capsule-core/src/crypto/pwkdf.rs` runs whatever parameters a wrapped secret declares, and wrap accepts any ([#1478](https://github.com/Capsulsaurus/Capsule/issues/1478)).
