---
title: Cryptography
description: Capsule's cryptographic stack — the entry point to the sub-docs
audit: none
---

This subsystem owns every primitive, key-handling routine, encrypted format and signed record in `capsule-core`. All clients and the server's no-key validation path run the same code.

## Invariants

1. **Audited libraries only** ([RustCrypto](https://github.com/RustCrypto), [dalek](https://github.com/dalek-cryptography), OpenMLS over libcrux). Capsule is never the first serious user of an implementation.
2. **Memory hygiene:** the type that holds a long-lived secret zeroes it on drop (`zeroize`): the master key, AMKs and the album keystore's rows, the private halves of identity, device, write-tier and Drop keys and the seeds they are restored from, the keys of a backup, and a minted recovery secret. This clears the value the type holds. It does not cover copies made by the compiler, the allocator or a third-party crate, per-file content keys, decrypted content, or a group's serialized state, and no memory is locked.
3. **Server stores, never authorizes:** it holds ciphertext and key-free index facts. Every authorization is verified against MLS-distributed material.

## Modules

| `capsule-core` module | Holds                                                  |
| --------------------- | ------------------------------------------------------ |
| `crypto`              | Primitives, keys, encryption, provenance, verification |
| `cbor`                | Canonical encoding                                     |
| `ambient`             | Injected clock and identifier randomness               |
| `constants`           | Sidecar file extensions                                |
| `enrollment`          | Device-add ceremony payloads                           |
| `cohort`              | Device-cohort hash                                     |
| `drop`                | Guest-drop sealing                                     |
| `sharing`             | Share-link sealing                                     |
| `federation`          | Aggregated-album view                                  |
| `backup`              | Backup artifact and escrow                             |

## Pages

1. [](/design/cryptography/primitives/): every hash, KDF, AEAD, signature, KEM and version id.
2. [](/design/cryptography/keys/): key hierarchy, device directory, write authorization, rotation.
3. [](/design/cryptography/encryption/): blob header, asset and metadata encryption, blob states.
4. [](/design/cryptography/mls/): group membership, history delivery, FS/PCS.
5. [](/design/cryptography/provenance/): signed manifests, append-only chains, derivative provenance.
6. [](/design/core/crypto/owner-group-key/): the deferred co-owner key.
7. [](/design/mls-resilience/): recovering a group that diverges.
