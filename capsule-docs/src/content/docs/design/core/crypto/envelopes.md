---
title: Key Envelopes
description: Every key wrap and small AEAD use, with its key, nonce, associated data and what binds it to its place
maturity: tentative
audit: none
---

An envelope seals a key, or a record of keys, inside another record. [](/design/cryptography/encryption/#key-envelopes) owns what an envelope is and the selector rule. This page owns the **inventory** and each envelope's binding.

## Where It Lives

| Envelope family               | Module                                                         |
| ----------------------------- | -------------------------------------------------------------- |
| File-key wrap                 | `capsule-core::crypto::encryption::keywrap`                    |
| Drop key wrap                 | `capsule-core::drop`, KEM in `capsule-core::crypto::keys::kem` |
| Share scope                   | `capsule-core::sharing`                                        |
| Master-key seal               | `capsule-core::crypto::keys::master`                           |
| Sealed identity, account file | `capsule-core::crypto::keys::keystore`                         |
| Album store, album escrow     | `capsule-core::crypto::keys::albumstore`                       |
| Hardware signer's seed        | `capsule-library::account`                                     |
| Drop Key seed                 | `capsule-library::lifecycle::drops`                            |
| Password wrap                 | `capsule-core::crypto::pwkdf`                                  |
| Backup ledger                 | `capsule-core::backup::artifact`                               |

- **I1.** Primitives are [](/design/cryptography/primitives/#bulk-aead)'s. Rows marked proposed or planned are not in code.

## Inventory

Every nonce is 96 random bits, drawn per seal. "Binding" is what ties the envelope to its place.

| #   | Envelope                                         | Key                                                             | Binding                                                       |
| --- | ------------------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------- |
| 1   | File key of an adopted drop                      | [](/design/cryptography/encryption/#asset-key-derivation), K2   | `file_id` and nonce in the salt; both manifest signatures     |
| 2   | Drop: `K` to the Drop Key                        | X-Wing shared secret                                            | The KEM ciphertext                                            |
| 3   | Share scope                                      | HKDF of the link secret, `share-scope-wrap/v1`                  | Opaque id in the salt                                         |
| 4   | Share passphrase layer                           | Argon2id of the passphrase                                      | Seals row 3                                                   |
| 5   | Sealed identity                                  | Master-key seal, `identity-escrow`                              | `user_id`                                                     |
| 6   | Album key escrow                                 | Master-key seal, `album-escrow`                                 | `album_id`                                                    |
| 7   | Hardware signer's ML-DSA seed                    | Master-key seal, `device-signer-seed`                           | `device_id`                                                   |
| 8   | Account file: IK seeds                           | Master-key seal, `account-identity`                             | `user_id`                                                     |
| 9   | Account file: software DSK seeds                 | Master-key seal, `device-signing`                               | `device_id`                                                   |
| 10  | Account file: software DEK seed                  | Master-key seal, `device-encryption`                            | `device_id`                                                   |
| 11  | Album store                                      | Master-key seal, `album-store`                                  | `device_id`                                                   |
| 12  | Drop Key seed                                    | Master-key seal, `drop-key`                                     | `link_id`                                                     |
| 13  | Master-key escrow; the account file's master key | Argon2id of the recovery secret or passphrase                   | The secret, salt and parameters                               |
| 14  | Backup AMK ledger                                | Ledger key ([](#backup-ledger))                                 | Entry hash under the MANIFEST; the artifact's salt in the key |
| 15  | Write-tier private half (planned)                | [](/design/cryptography/keys/#key-delivery-and-who-may-send-it) | Specified there                                               |

- **I2.** Rows 4 and 13 share `WrappedSecret`, which carries the Argon2id parameters, the salt and the nonce.
- **I3.** The Drop Key's private half is under the master key only: the OGK wrap is deferred ([](/design/core/crypto/owner-group-key/)).
- **I4.** Row 3 is in the share record only when the link has no passphrase. With one, it is served separately, inside row 4 ([](/design/share-links/#the-share-metadata-record), M4).
- **I5.** The library-settings document (proposed) is **not** an envelope: it is a single-shot blob ([](/design/core/crypto/single-shot-encryption/#payloads)).

## Master-Key Seals

[](/design/cryptography/primitives/#key-derivation) (K3) owns the formula and the labels of rows 5 to 12.

- **S1.** `MasterKey::seal` and `open` take a `SealPurpose`. No seal without a purpose and an id exists, so a seal opens only as its kind and for its id.
- **S2.** A new sealed secret takes a new purpose and label, never an existing one. `ogk` is reserved ([](/design/core/crypto/owner-group-key/#reserved-format-space)).
- **S3.** Row 6 carries the 16 bytes of its album id in front of the seal. The opener authenticates that id, and refuses an escrow whose id, sealed or inner, is not the one it was served under.
- **S4.** Row 11 is bound to the device, because a library's account id is replaced once, when the library is bound to a server account. That change re-seals row 8 under the new id.
- **S5.** The master key's other derivations are `default-album-id/v1`, an identifier, and `capsule-recovery-verify/v1`, a comparison tag. Neither is a key.

## Password Wrap

- **W1.** Read the parameters, salt and nonce; check the parameters against [](/design/cryptography/primitives/#password-based-kdf) **before** running Argon2id; then derive and open. Out of bounds is its own error, never "wrong passphrase".
- **W2.** The upload-link passphrase verifier is an authenticator, not an envelope. Its proof is [](/design/web-upload/#security-contract)'s (C13).

## Backup Ledger

[](/design/backup-recovery/#container-format) (C2, C6.1) owns the derivation.

- **B1.** The passphrase-derived wrap key is expanded, never used directly: the ledger key only seals, and the MANIFEST key only authenticates.
- **B2.** The ledger is stored as `nonce(12) || ciphertext || tag(16)`, with a nonce drawn per seal.
- **B3.** Every export draws a fresh salt. An entry point taking a chosen salt or cost exists only under `cfg(test)` or the `test-support` feature.

## Rules

- **R1.** One key, one purpose: a key that seals data never also authenticates or derives an identifier. The master key and the wrap key are only expanded.
- **R2.** A nonce is random, or derived under a key used for exactly one plaintext.
- **R3.** Rows 1, 3 and 5 to 12 name their scope in the salt or the AAD, so one moved to another record does not open.
- **R4.** An opened key is checked for exact length before use and is never logged.
- **R5.** An envelope that does not open is kept, and is overwritten only when the owner explicitly replaces it.

## Defers To

- Memory hygiene and its limits: [](/design/cryptography/#invariants), 2.
- Escrow slots and their write rules: [](/design/backup-recovery/#album-key-escrow).
- Album links and their scope: [](/design/share-links/#security-contract).

## Validation

- **V1.** Unit: round trip, wrong key and tamper of each wrap function.
- **V2.** Unit: a wrapped file key is refused under another `file_id`.
- **V3.** Unit: share vectors opened by the browser (`cargo xtask share-kat`).
- **V4.** Unit: a seal opens only for its own purpose and id, over every pair of purposes; exchanged account-file seals do not unlock.
- **V5.** Unit: an escrow of another album, a store of another device and a Drop Key of another link are refused.
- **V6.** Unit: the ledger and MANIFEST keys differ, every ledger seal draws its own nonce, and a truncated ledger is refused.
- **V7.** Unit, planned: Argon2id parameters outside the bounds are refused before any work.

## Known Gaps

- The write-tier private half is not yet sealed per writer ([#1360](https://github.com/Capsulsaurus/Capsule/issues/1360)).
- Album share scopes hold one key per epoch instead of one per asset ([#1365](https://github.com/Capsulsaurus/Capsule/issues/1365)).
- The suite id of rows 2 and 3 is not bound as AAD ([#1410](https://github.com/Capsulsaurus/Capsule/issues/1410)).
- Escrow writes carry no signature, generation or time lock ([#1444](https://github.com/Capsulsaurus/Capsule/issues/1444)).
- The upload-link proof of W2 is not implemented ([#1473](https://github.com/Capsulsaurus/Capsule/issues/1473)).
- The parameter check of W1 is not implemented ([#1478](https://github.com/Capsulsaurus/Capsule/issues/1478)).
- The drop wrap does not bind the link and descriptor ([#1511](https://github.com/Capsulsaurus/Capsule/issues/1511)).
- Password wraps do not bind their context ([#1512](https://github.com/Capsulsaurus/Capsule/issues/1512)).
- Passphrase verifiers use a 16-byte salt ([#1513](https://github.com/Capsulsaurus/Capsule/issues/1513)).
- The enrollment channel's key agreement and seal are not specified ([#1514](https://github.com/Capsulsaurus/Capsule/issues/1514)).
