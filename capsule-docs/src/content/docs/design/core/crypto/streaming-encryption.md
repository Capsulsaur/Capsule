---
title: Streaming Encryption
description: Where the STREAM construction lives, which key and prefix each payload uses, and when its plaintext may be released
maturity: tentative
audit: none
---

STREAM seals every payload too large to hold: originals, derivatives and guest drops. [](/design/cryptography/encryption/) owns the header, the construction, the formulas and the reading states, with what is implemented of each. This page owns the **modules**, the **keys per payload** and the **release rules**.

## Where It Lives

| Part                               | Module                                     |
| ---------------------------------- | ------------------------------------------ |
| Seal, open, ranged read, re-derive | `capsule-core::crypto::encryption::stream` |
| Fresh draw folded into the key     | `capsule-core::crypto::encryption::rekey`  |
| File-key derivation                | `capsule-core::crypto::keys::album`        |
| Derivative sealer                  | `capsule-library::lifecycle::derivatives`  |
| Re-seal of an unpublished create   | `capsule-library::lifecycle::reseal`       |
| Guest seal and open                | `capsule-core::drop`                       |

- **I1.** Public surface: `encrypt_asset`, `decrypt_asset`, `encrypt_chunk`, `decrypt_chunk`, `CiphertextReader` (re-derives any ciphertext range from plaintext) and `StreamDecryptor` (opens ciphertext arriving in pieces).
- **I2.** Errors are `StreamError::Io` and `StreamError::Auth(chunk)`; `decrypt_chunk` returns `CryptoError::Auth`.
- **I3.** The header, the commitment and the typed states change every content address. No reader accepts both forms: the change lands before the [](/design/foundations/version-registry/#the-freeze).

## Keys per Payload

| Payload      | Content key                                                                 | Scope id          | Prefix drawn by      |
| ------------ | --------------------------------------------------------------------------- | ----------------- | -------------------- |
| Original     | Derived ([](/design/cryptography/encryption/#asset-key-derivation), K1)     | `file_id`         | The sealing device   |
| Derivative   | Derived, under the original's label                                         | `source_asset_id` | The sealing device   |
| Guest drop   | The guest's random `K`                                                      | None              | The guest            |
| Adopted drop | The same `K`, wrapped ([](/design/core/crypto/envelopes/#inventory), row 1) | None              | The guest, unchanged |

- **K1.** A derivative and a never-published create being re-sealed draw against the prefixes already spent under their scope id, with at most eight draws before a hard failure.
- **K2.** A plaintext needing more chunks than the counter can number is refused.

## Random Access

- **A1.** The chunk index, its length and the last flag come from signed facts, never from a response length. For an original they are `plaintext_size` and `chunk_size`.
- **A2.** A derivative is opened whole, or as a signed cut once cuts exist ([](/design/protocol/transfer/image-latency/#may-a-prefix-be-rendered), proposed).
- **A3.** A chunk is opened only at the index it was asked for. A ranged reader never retries another index or the other last flag.
- **A4.** A range serves resume repair and reads into the spool (L2). It is never rendered or returned to a consumer.

## Releasing Plaintext

Proposed: L1 to L4 and the table are the contract every reader is to meet; V5 tests it.

- **L1.** Plaintext leaves the decryptor only after the last chunk's tag **and** the whole-blob address verify, or, for a progressive preview, after the digest of a signed cut (proposed) matches.
- **L2.** Until then it rests only in the decryptor's own spool: a private temporary file or buffer that no decoder, indexer, thumbnailer or other process reads, renamed into place only after L1's check.
- **L3.** The spool is discarded on any failure.
- **L4.** A release requires an accepted manifest ([](/design/cryptography/keys/#write-authorization)). A _pending_ or rejected manifest releases nothing.

| Sink                                          | Chunk tags only | Matched signed cut (proposed) | Last tag and whole-blob address                                                                    |
| --------------------------------------------- | --------------- | ----------------------------- | -------------------------------------------------------------------------------------------------- |
| The decryptor's own spool (L2)                | Allowed         | Allowed                       | Allowed                                                                                            |
| On-screen rendering, in the sandboxed decoder | Never           | Allowed, marked provisional   | Allowed                                                                                            |
| A final file name, catalog row or media store | Never           | Never                         | Allowed                                                                                            |
| Export, share, edit, OS intent, clipboard     | Never           | Never                         | Allowed                                                                                            |
| Derivative, LQIP or embedding generation      | Never           | Never                         | Allowed                                                                                            |
| Drop preview or adoption                      | Never           | Never: a drop has no cuts     | Allowed, after [](/design/web-upload/#4-review-and-adopt-in-place-native-client-provisioning-user) |
| Release of a local original                   | Never           | Never                         | Only through [](/design/transfer/durability/#verify-before-destroy)                                |

- **L5.** `StreamDecryptor` and `decrypt_asset` write each opened chunk to the caller's writer. That writer is the spool, and L2 and L3 are the caller's to keep.

## Defers To

- Memory hygiene and its limits: [](/design/cryptography/#invariants), 2.
- Re-keying and upload re-derivation: [](/design/cryptography/encryption/#re-keying-on-rewrite), [](/design/cryptography/encryption/#encryption-workflow).
- Ranges and resumption: [](/design/transfer/upload/#idempotency-and-resumption), [](/design/transfer/download/#resumption-and-verification).
- What signs the result: [](/design/core/crypto/signature-coverage/).
- Drop lifecycle: [](/design/web-upload/#drop-and-adoption-lifecycle).

## Validation

- **V1.** Unit: round trip, empty file and exact chunk boundaries.
- **V2.** Unit: flip, swap, drop, truncation and a toggled last flag are refused.
- **V3.** Unit: `CiphertextReader` equals the sequential seal at every range.
- **V4.** Unit: the cross-language drop vector (`drop_adopt_kat`).
- **V5.** Smoke, planned: bytes that fail the address reach no sink but the spool, and a late failure leaves neither a spool nor a final name.
- **V6.** Unit, planned: the last flag is taken from the signed size.

## Known Gaps

- The header, the commitment and the reading states are not implemented ([#1357](https://github.com/Capsulsaurus/Capsule/issues/1357)).
- Open after seal, and the spent-prefix check on every writer, are not implemented ([#1358](https://github.com/Capsulsaurus/Capsule/issues/1358)).
- Whether derivatives get their own label is undecided ([#1362](https://github.com/Capsulsaurus/Capsule/issues/1362)).
- Production fetches do not use ranged decryption ([#1388](https://github.com/Capsulsaurus/Capsule/issues/1388)).
- The server's repeated-prefix check is not implemented ([#1409](https://github.com/Capsulsaurus/Capsule/issues/1409)).
- Adoption holds the whole drop in memory ([#1474](https://github.com/Capsulsaurus/Capsule/issues/1474)).
- Where plaintext may go before the whole-blob check is not settled across pages ([#1508](https://github.com/Capsulsaurus/Capsule/issues/1508)).
- Explicit-nonce entry points are not limited to tests ([#1509](https://github.com/Capsulsaurus/Capsule/issues/1509)).
- The seals one key and prefix may make are not bounded ([#1510](https://github.com/Capsulsaurus/Capsule/issues/1510)).
