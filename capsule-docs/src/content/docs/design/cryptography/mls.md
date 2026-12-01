---
title: MLS Group Membership
description: How Capsule binds MLS (RFC 9420) to its identity layer and uses it for album membership
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:326f610ae0883c2ad88ef77f7bcfb32d65827661a2b74618357cf9c7173ee426
  basis: sha256:0025a08f7f65cdebdea667dc3cc5cc0f90b1182f5c0ba556265f3ffc3795ba7e
---

- **B1.** Album membership is MLS (RFC 9420) over OpenMLS with the X-Wing ciphersuite `0x004D` ([](/design/cryptography/primitives/#mls-ciphersuite)).
- **B2.** `OpenMlsAuthority` (`capsule-core/src/crypto/authority/openmls_authority/`) implements `AlbumAuthority` ([](/design/cryptography/keys/#write-authority-interface)); `ReferenceAuthority` is the deterministic fixture.
- **B3.** Interop is a non-goal, so the codepoint is private. A ratified suite is a re-pin via the upgrade ceremony ([](/design/versioning/#album-upgrade-ceremony)) and `crypto_suite_id` ([](/design/cryptography/primitives/#versioning-identifiers)).
- **B4.** ChaCha20-Poly1305 ([](/design/cryptography/primitives/#mls-control-aead)) protects only control traffic. User data uses AES-GCM ([](/design/cryptography/primitives/#bulk-aead)).
- **B5.** LeafNodes are Ed25519-only, so PQ authentication lives at the identity layer: identity certificates sign the MLS key with **both** halves of the hybrid signature ([](/design/cryptography/primitives/#signature-scheme)). Peers MUST verify both before admitting a leaf. The leaf key itself is a software key ([](/design/cryptography/keys/#device-keys)).
- **B6.** Blocking a user removes all their devices in one `Commit`, so one epoch bump.

## Membership Operations

- **O1.** Every ceremony is idempotent ([](/design/threat-model/validation/#idempotency-invariants)).
- **O2.** Who may commit which ceremony, and who may send which key delivery, is owned by [](/design/cryptography/keys/#key-delivery-and-who-may-send-it). Members reject a commit that breaks it.

### Add user Bob to album

- **A1.** The owner commits it, in order:
  1. Fetch Bob's KeyPackages from the device directory ([](/design/cryptography/keys/#device-directory)).
  2. `Add` + `Commit` with all of his devices as leaves.
  3. Bob exports the new epoch's AMK from his `Welcome`. The committer sends him the older AMKs H4 allows and, if Bob is a writer, the epoch's write-tier key.

### Remove user Charlie

- **R1.** The owner commits it, in order:
  1. `Remove` + `Commit` for all of Charlie's devices. The new MLS epoch excludes him.
  2. Every remaining member exports the new epoch's AMK, which Charlie cannot compute. The committer mints the epoch's write-tier key and seals it to the remaining writers.
- **R2.** All later uploads use the new epoch.
- **R3.** Charlie keeps the AMKs he held: past access cannot be undone.

### Add new device for existing member

- **D1.** If Alice is the owner or a writer, one of her existing devices commits the new leaf. If she is a reader, her device proposes it and an owner or writer commits.
- **D2.** The new device exports the current AMK from its `Welcome`, and the committer's history bundle carries every older AMK Alice is entitled to.
- **D3.** First-device enrollment: [](/design/device-enrollment/).

### Remove lost device

- **L1.** One of the user's remaining devices commits the `Remove` or, for a reader, proposes it for an owner or writer to commit.
- **L2.** As with a user removal, the epoch MUST advance, because the lost device's keys are presumed compromised.
- **L3.** A lost device held the account master key, so the account-level response is [](/design/cryptography/keys/#master-key-compromise).

## History Delivery for New Joiners

- **H1.** A member that processed an epoch's commit, or joined at it, exports that epoch's AMK itself ([](/design/cryptography/keys/#where-an-amk-comes-from)).
- **H2.** Everything else rides four MLS application messages, canonical CBOR, whose sender rules are in [](/design/cryptography/keys/#key-delivery-and-who-may-send-it):

| Message                                                  | Carries                                                                                                                |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `AlbumKeyDistribution { amk_version, amk_bytes }`        | A receipt for the current epoch, compared against the receiver's own export                                            |
| `WriteTierDistribution { amk_version, write_tier_seed }` | The epoch's write-tier private half, sealed to each writer                                                             |
| `AlbumHistoryBundle`                                     | A joiner's prior epochs, each with its AMK and attested write-tier public key, never a private half                    |
| A signed upgrade intent                                  | The intent ([](/design/versioning/#album-upgrade-ceremony)), processed by the upgrade path and refused by key delivery |

- **H3.** Key management owns the AMK ([](/design/cryptography/keys/#album-master-keys-amks)) and encryption consumes it ([](/design/cryptography/encryption/#asset-key-derivation)).
- **H4.** `history_policy` is fixed per album, not per add, and set at creation, so a user's readable range never depends on who added them:
  - `Full`: every AMK since v1; the default for shared albums.
  - `Capped(n)`: only recent epochs; older assets show placeholders.
- **H5.** Changing the policy requires an album upgrade ceremony ([](/design/versioning/#album-upgrade-ceremony)).
- **H6. Epoch ceiling on join.** The joiner takes the highest `amk_version` attested by the Welcome's commit chain as its monotonic ceiling and rejects any manifest claiming a higher epoch. It never trusts the server's counter ([](/design/cryptography/keys/#write-authorization)).

## Comments and Reactions

- **C1.** Members of an album may comment on an asset or on the album and react to an asset. Each comment and reaction is end-to-end encrypted, authenticated by MLS and invisible to the server.

```rust
AlbumActivity {
  activity_id: UUIDv7,
  target:      Album | Asset(asset_id),
  kind:        Comment { text: String /* ≤ 4096 bytes */ } | Reaction { emoji: String /* one grapheme */ },
  replaces:    Option<activity_id>,   // an edit, by the original author only
  removes:     Option<activity_id>,   // a delete, by the author or the album owner
  _unknown:    Map,
}
```

- **C2.** It is an MLS application message of the current epoch, so the sender is authenticated by the group and only current members can read it. Any member, reader or writer, may send one.
- **C3.** The sender also posts the same record sealed under the epoch's AMK, in the metadata-blob format ([](/design/cryptography/encryption/#metadata-blob-wire-format)). A new device or a joiner reads past activity within the album's `history_policy` (H4); a removed member reads none from later epochs.
- **C4.** Activity is ordered by epoch, then by the sender's sequence within it, then by `activity_id`. Edits and deletes are later records, so replay is idempotent.
- **C5.** The owner may remove any comment; a removal hides it on every member's device. Reporting to the server operator: [](/design/moderation/).
- **C6.** A member's device raises a local alert after it syncs new activity ([](/design/notifications/#alert-classes)); no server composes or relays one.
- **C7.** A share-link viewer has no group membership and can neither read nor write activity.

## Forward Secrecy & Post-Compromise Security

- **F1.** True forward secrecy does not apply to at-rest ciphertext, which persists.
- **F2.** Each epoch bump guarantees that compromising the current epoch reveals nothing about past epochs and that removed members cannot read future epochs.
- **F3.** Forward secrecy for data in transit comes from TLS 1.3 ([](/design/networking/#transport-security)).
- **F4.** Lost commits, divergence and re-keying: [](/design/mls-resilience/).

## Validation

- **V1. Round trip:** add user, add device, remove user, remove device and AMK rotation, with all members' views agreeing after each commit.
- **V2. Welcome:** `Full` delivers every prior AMK and decrypts every prior asset; `Capped(n)` leaves exactly the last _n_ epochs readable, the joined epoch, which the joiner exports itself, included.
- **V3. Policy consistency:** the same user added through different devices or in different orders receives an identical AMK range.
- **V4. Epoch ceiling:** a manifest claiming an epoch above the chain's attested ceiling is rejected.
- **V5. Idempotency:** a replayed commit is rejected and leaves state unchanged.
- **V6. Joiner trust:** a history bundle or write-tier delivery from any leaf other than the Welcome's GroupInfo signer is rejected, even when it arrives first.
- **V7. Identity binding:** a LeafNode key without an ML-DSA identity signature is rejected.
- **V8. Concurrent commits (smoke):** parallel proposers converge without splitting the group.

End-to-end cases are in the [E2E case index](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-e2e/src/lib.rs).

## Known Gaps

- Album activity is not implemented: no `AlbumActivity` message, record or alert exists.
