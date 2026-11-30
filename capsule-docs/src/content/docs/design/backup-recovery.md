---
title: Backup and Recovery
description: The portable backup artifact, the master-key escrow, and the recovery flows
audit: none
---

- **G1. Rule:** holding the recovery secret restores every asset the server holds and every asset in a backup artifact, even after every device is lost.
- **G2. Custody.** The rule holds because the server never takes custody of an asset whose album key it does not also hold in escrow ([](#album-key-escrow)).
- **G3.** An asset held back for that reason exists only on its device, and only that device or an artifact it exported can return it.
- **G4.** Two separate things are called "backup":
  - **G4.1.** The **backup artifact** ([](#backup-artifact)): a portable, encrypted, signed copy of a library's assets that only Capsule restores.
  - **G4.2.** The **master-key escrow** ([](#master-key-escrow)): a small server-side blob a passphrase unwraps into the key hierarchy.
- **G5.** Neither is the plaintext copy a user takes out of Capsule, which is [](/design/export/), nor the sealed hand-off one device gives another to upload, which is a delegation bundle ([](/design/peering/#delegation)).
- **G6.** A client drops its only local copy only as [](/design/transfer/durability/#verify-before-destroy) allows: the durability endpoint's answer is one of that rule's conditions and not the whole of it.

## Backup Artifact

- **A1.** A self-describing, versioned, streamable archive, encrypted and independent of device keys and MLS ratchet state.
- **A2.** The artifact's format is a cross-platform contract: an artifact exported anywhere MUST restore everywhere.

### Container Format

- **C1.** Uncompressed POSIX tar:

```text
backup.tar
├── VERSION                    # plaintext: format version, crypto_suite_id, min_protocol_version, wrap salt + Argon2id cost
├── MANIFEST.cbor              # entry list, hashes, sizes, exporter identity; HMAC + hybrid signature
├── keys/amk-ledger.cbor       # nonce(12) || every needed AMK version, sealed under the ledger key (C2)
├── library/attestation-keys.cbor # pinned server attestation-key history, verbatim (optional)
└── <sorted by (album_id, asset_id, blob_role)>
    ├── blobs/{hash}           # ciphertext blobs
    ├── meta/{blob_id}         # encrypted metadata blobs
    ├── create-meta/{asset_id} # encrypted metadata blob the create binds, once an edit replaced it (optional)
    ├── provenance/{asset_id}  # full per-asset provenance chains
    ├── receipts/{asset_id}    # custody-receipt log, verbatim (optional)
    ├── attestations/{asset_id} # signed storage-attestation log, verbatim (optional)
    ├── authority/{album_id}   # admin verifying key + admin-signed epoch ledger
    └── docs/{album|stack}/{id} # album/stack label record, sealed under its album's AMK (optional)
```

- **C2. Self-sufficient.** The AMK ledger ([](/design/cryptography/keys/#album-master-keys-amks)) is sealed under a key of the passphrase-derived backup wrap key, not a device key, so the passphrase alone decrypts every included blob with no server or MLS state. The wrap key is only expanded, never used directly: `HKDF-SHA512(wrap_key, salt = wrap_salt)` yields the ledger key under `backup-ledger-seal/v1` and the MANIFEST key under `backup-manifest-mac/v1`. The ledger seal draws a fresh random nonce, stored in front of it, and every export draws a fresh `wrap_salt`.
- **C3.** **Uncompressed** (ciphertext is incompressible) and **streamable**: no central directory, so terabyte exports need no seeking.
- **C4.** Restore MUST stream too: it verifies the artifact in one forward pass and commits in a second, holding the manifest, the AMK ledger and one STREAM chunk at a time, never a whole entry or the whole artifact.
- **C5. Deterministic.** Sorted entries and normalized ustar headers (`mtime`/`uid`/`gid` = 0, empty names, fixed modes, no PAX), so re-exports of the same content hold the same entries in the same order. They differ only in `VERSION` (a fresh salt), the sealed ledger (a fresh nonce) and the MANIFEST that covers it, and are equal once opened.
- **C6. Manifest first.** `MANIFEST.cbor` follows `VERSION` and precedes every blob, so a streaming reader has the integrity list up front. Both checks MUST pass before restore:
  - **C6.1.** **HMAC** under the MANIFEST key of C2 ([](/design/cryptography/primitives/#password-based-kdf)) catches truncation, reordering and corruption before decrypt.
  - **C6.2.** **Hybrid signature** ([](/design/cryptography/primitives/#signature-scheme)) by the exporter's DSK ([](/design/cryptography/keys/#device-keys)) defeats a wrap-key thief who re-HMACs.
  - **C6.3.** Restore resolves the exporter's key from the account's pinned device directory ([](/design/cryptography/keys/#device-directory)) by the manifest's `exporter_device`, never from a key the caller supplies.
  - **C6.4.** An exporter absent from the directory is refused.
  - **C6.5. A revoked exporter is accepted; its artifact grants nothing on its own.** The directory retains a revoked device so that its signatures stay verifiable.
  - **C6.6.** Restore accepts an artifact whose exporter key is in the account's directory history, revoked or not, and then verifies every asset inside by its own provenance ([](#backup-verification)), never by the artifact's signature.
  - **C6.7.** No time is compared: the manifest's `export_timestamp` is self-asserted and audit-only ([](/design/threat-model/schema-rules/#timestamp-grammar)); the restore report names the exporter as revoked.
  - **C6.8.** Backdating gains nothing, because nothing reads the time: producing an artifact that opens needs the wrap key, which comes from the recovery secret no device stores, and an asset a revoked device signed is accepted or refused on its manifest and chain exactly as it would be outside the artifact.
- **C7.** **Versioned** per [](/design/cryptography/primitives/#versioning-identifiers): old artifacts stay restorable, and an unknown `crypto_suite_id` is rejected.
- **C8.** **`authority/` is public, not a capability.** It makes restored assets _verifiable_ and carries no write-tier or admin seed, so an album new to the library restores read-only.
- **C9.** Restore re-verifies the ledger's admin signature chain, adopts it only for an album with no authority of its own, and never replaces existing authority.
- **C10.** Format-1 artifacts restore readable but unverifiable.
- **C11.** The `receipts/`, `attestations/`, `docs/`, `create-meta/` and `library/attestation-keys.cbor` entries are additive within format 3, the only one read: an older reader verifies and skips them.
- **C12.** **`receipts/` and `attestations/` carry evidence verbatim**: each asset's custody-receipt log and signed storage-attestation log ([](/design/transfer/durability/#custody-receipts), [](/design/transfer/durability/#signed-storage-attestation)), so a restored library keeps its proof-of-loss evidence. Restore returns them byte for byte and never rewrites them.
- **C13.** **`docs/` carries label records sealed.** Each exported album's `AlbumDocV1` (its name and labels; [](/design/organization/#labels)) and each labelled stack's `StackDocV1` stay sealed under the album's AMK, whose epoch the ledger escrows.
- **C14.** Restore merges these label records, so a recovered album keeps its name.
- **C15.** **`create-meta/` carries the create's metadata blob sealed.** An upload carries an asset's `create`, which only the exact blob its `metadata_blob_hash` names answers, and the first edit replaces that blob in `meta/`. An asset whose create binds a blob other than its head's therefore carries that blob here.
- **C16.** Restore keeps the carried blob beside the chain before writing the chain, so an asset edited and never uploaded can still upload its create on the restoring device.
- **C17.** A carried blob that does not answer the create's signed hash is dropped with a warning, never a reason to refuse the asset.
- **C18.** An artifact without the `create-meta/` entry restores as before.
- **C19.** **`library/attestation-keys.cbor` carries key pins verbatim**: the library's pinned attestation-key history for each server ([](/design/transfer/durability/#custody-receipts)).
- **C20.** A restored library keeps checking receipts under the pinned keys instead of trusting the server's next publication on first use.
- **C21.** Restore keeps the union per server only where one history extends the other under the succession rule of [](/design/federation/#server-identity-and-key-rotation); histories that each hold a key the other lacks refuse the restore before anything is written.
- **C22.** A pin whose schema is newer than the restoring build reads is skipped with a warning, never a reason to refuse the assets.

### Command Line

- **L1.** The artifact is reached through `capsule backup`, which is separate from `capsule restore` (which downloads originals from the server) and from `capsule export` ([](/design/export/#command-line)):
  - **L1.1.** `capsule backup export --out FILE` writes an artifact of the whole library at the production wrap cost.
  - **L1.2.** `backup export` writes to a temporary name and renames only once the last entry is flushed, so a file at `FILE` is always complete.
  - **L1.3.** `capsule backup restore FILE` runs the verification stages ([](#backup-verification)) and prints the dry-run report; `--commit` applies it.
  - **L1.4.** `backup export` and `backup restore` read the recovery secret from a terminal prompt or standard input, never from an argument, and each takes `--json`.

## Master-Key Escrow

- **E1.** The account master key ([](/design/cryptography/keys/)) is escrowed server-side, wrapped by a key derived from the recovery secret via the password-based KDF ([](/design/cryptography/primitives/#password-based-kdf)).
- **E2.** The secret MUST carry **≥128 bits** (random code or BIP39-style phrase): the blob is offline-attackable and Argon2id adds only linear cost.
- **E3. No short PIN.** A PIN is safe only behind an attested enclave that rate-limits unwraps (the Signal SVR pattern), and Capsule has none.
- **E4.** A server-side rate limit on the escrow operation is not a substitute, because any session can download the blob and attack it offline.
- **E5.** An enclave-backed PIN needs its own design before any client offers one.
- **E6.** One active escrow per account; replacing it deletes the old blob.
- **E7. Any session can read the escrow.** Fetching the master-key escrow, the sealed identity and the album-key slot listing needs only an access token, because recovery runs on a new device that holds nothing else. A password alone therefore yields everything recovery needs except the secret.
- **E8.** The ≥128-bit secret is the whole defence, and it is enough.
- **E9. A session cannot write it.** Every store carries a signature over a domain-separated message binding the account, the slot, the SHA-256 of the new blob and a per-slot generation one higher than the stored one.
- **E10.** The server verifies the signature against keys it already holds, never against a key in the request, and refuses a stale or repeated generation.
- **E11.** A leaked session token therefore cannot destroy recoverability, and a captured store cannot be replayed to roll a slot back. Who may sign depends on the slot:
  - **E11.1. Master-key escrow.** Replacing it changes the recovery secret, so it follows the recovery-key change rule of [](/design/cryptography/keys/#identity-rotation): immediate when signed by the current recovery key, and otherwise subject to that rule's announced, cancellable time lock.
  - **E11.2.** The first store is signed by the recovery key that the account's first directory publish pinned, so setup publishes before it stores the escrow.
  - **E11.3.** Until setup is confirmed, a resumed setup replaces the recovery key and the escrow at once ([](/design/device-enrollment/#unconfirmed-setup)).
  - **E11.4.** **Sealed identity and album-key slots** are signed by a non-revoked device key in the account's published directory ([](/design/cryptography/keys/#device-directory)).
  - **E11.5.** Album slots are written on every push, so they cannot wait on the recovery secret.
  - **E11.6.** Setup on an account with no directory publishes the directory first (below).
- **E12. Replacement is surfaced.** Each device records the generation and blob hash it last stored or saw.
- **E13.** At every verification check ([](#recovery-verification-cadence)) it compares them with the server's, and a replacement it did not make raises an alert naming the key that signed it.
- **E14.** The server also records each replacement in the [](/design/activity-log/).
- **E15.** The CLI is `capsule auth escrow` and `capsule auth recover`. Setup:
  - binds the library to the signed-in account, and refuses a library that already holds assets (its manifests name its own id);
  - refuses to replace an existing escrow without `--replace`;
  - once the library is bound, makes its device a member of the account's published device directory (publishing the library's own when the account has none, which pins the recovery key), as recovery does for a recovered device, so the server accepts what the device uploads, and does so before it stores the escrow;
  - shows a fresh 256-bit secret once, behind a type-back gate, and records the confirmation.
- **E16.** Every refusal writes nothing.

### Album Key Escrow

- **K1.** The master key and the sealed identity ([](/design/cryptography/keys/#registered-accounts)) open a recovered library as the account, but AMKs ([](/design/cryptography/keys/#album-master-keys-amks)) are exported from each album's MLS group for its epoch and then only stored: MLS deletes the epoch secret, so nothing can re-derive them (an album under the offline reference authority mints them at random).
- **K2.** Each album's key state is therefore escrowed beside the master-key escrow, so a device recovered from the recovery secret alone can open every album.
- **K3. What is escrowed.** One blob per album: every epoch's AMK, the album's write-tier and admin seeds, and its authority, sealed under the master key for that album ([](/design/cryptography/primitives/#key-derivation), K3) and carried after the 16 bytes of the album id it was sealed for.
- **K4.** The album blob adds no root ([](#single-root-invariant)).
- **K5.** A recovered device holds the album as the device that escrowed it did, so it can still write to it.
- **K6. Where.** One opaque slot per album per account, stored or replaced individually in one operation and listed together ([](/reference/api/auth/)), under the device-signed write rule of [](#master-key-escrow).
- **K7.** Slots are never deleted, and a slot keeps only its current generation.
- **K8.** Each slot is capped at 512 KiB, and an account at 4096 slots and 32 MiB in total.
- **K9.** A store past either bound is refused with `error.escrow.album_keys_full` and writes nothing, which also bounds the listing a push reads.
- **K10. Kept current before any asset leaves.** Setup escrows every album.
- **K11.** Every push first lists the escrows, then stores each album the server lacks or that this device strictly extends (a new album or a new epoch).
- **K12.** The push does so before any asset is sent, and also when there is nothing to push.
- **K13.** A refused escrow fails the push.
- **K14.** The server must never hold an asset whose album key it does not also hold.
- **K15. Never shrunk.** An escrow is replaced only by one holding every epoch it holds, under the same keys.
- **K16.** If another device rotated further, the escrow holds epochs this device lacks, and this device's push leaves it alone; its own epochs are already covered.
- **K17. Adopted before any album is resolved.** `capsule auth recover` fetches the escrows before deriving anything and, once the library is created, adopts every escrowed album before anything calls `ensure_album`.
- **K18.** Adopting before `ensure_album` stops a recovered library minting a fresh AMK under the stored default-album id, which the account's other devices already wrote under.
- **K19. Failure handling.** An escrow that opens but is inconsistent (sealed for an album other than the id it is served under, or with an authority that does not re-verify) refuses the recovery, and the new library is removed.
- **K20.** An escrow that does not open under the recovered master key is skipped: another library sealed it before the escrow was replaced, its albums belong to that library's key, and refusing them would lock the account out for good.
- **K21. Known limit.** Two devices can each hold an album and rotate it independently, so each holds an epoch the other lacks, or the same epoch under another key.
- **K22.** Neither device may replace the other's escrow: the escrow stays as the first writer left it, and the album is uncovered on the other device.
- **K23.** The uncovered device's push holds its assets in the album back (`album_keys_not_escrowed`) rather than sending them unrecoverable.
- **K24.** The same hold-back applies to an escrow that does not open under this device's master key and to an account whose escrows are full.
- **K25.** Because the check runs before every asset is sent, nothing the server holds is ever uncovered.
- **K26.** Held-back assets are uncovered: they exist only on that device until the divergence is reconciled, and the client MUST show them as not yet recoverable from the secret.
- **K27.** Reconciling diverging epochs waits on the MLS membership work.

## Single-Root Invariant

- **I1. Every recovery path terminates at the one account master key, and the recovery secret (or a quorum of its Shamir shares) is the only user-held secret class. No feature may add a second escrowed secret class or a path that bypasses the master key.**
- **I2.** The escrow, the artifact wrap key and Shamir shares all derive from the same secret.
- **I3.** OGK and Drop-Key escrows, the album key escrows ([](#album-key-escrow)) and the sealed user identity ([](/design/cryptography/keys/#registered-accounts)) are wraps _reachable from_ the master key, not roots.
- **I4.** Sponsored accounts ([](/design/authentication/#account-types)) hold no root; they route through the sponsor's, so they are never prompted to verify.
- **I5.** An exported artifact stays bound to the secret in force at export, so rotating the secret ends with "re-export or destroy old artifacts" guidance.

## Recovery Paths

- **P1.** Independent paths; every failure mode recovers through at least one, and each row of a page's Failure Modes table is tested for its detection and its recovery:

| #   | Path                                                                                                                                             | Survives                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| 1   | [](#master-key-escrow): passphrase/seed → master key → AMK escrow                                                                                | Total device loss                                                            |
| 2   | Cross-device recovery ([](/design/device-enrollment/))                                                                                           | Partial device loss; lost master-key backup if one device survives           |
| 3   | [](/design/cryptography/keys/#owner-group-keys-ogks): any owner recovers every album's AMKs                                                      | Lost membership, AMK distribution gaps                                       |
| 4   | Offline backup artifact ([](#backup-artifact))                                                                                                   | Server loss, account compromise, escrow corruption                           |
| 5   | Filesystem rebuild: CBOR sidecars are canonical, the DB is a cache (idempotent `rebuild_index()`)                                                | DB corruption, index bugs                                                    |
| 6   | Content-addressed copies on devices or federated peers ([](/design/federation/); ciphertext, not keys)                                           | Single-server data loss                                                      |
| 7   | Trash ([](/design/organization/#recycling)): signed soft `delete` with a retention window before purge                                           | Erroneous deletes                                                            |
| 8   | Trusted-contact recovery ([](#opt-in-trusted-contact-recovery)): contacts plus a server-held half released after an owner-vetoable notice period | The owner can no longer act: lost secret and every device, incapacity, death |

- **P2. Account types.** Registered accounts have paths 1 to 7, and path 8 once enrolled. Delegated/sponsored accounts ([](/design/authentication/#account-types)) recover only through the sponsor's master key ([](/design/cryptography/keys/#delegatedsponsored-accounts)). Non-registered share-link accounts ([](/design/share-links/)) have no collection to recover.
- **P3.** Per-topic failure modes, each naming the path it recovers by: [](/design/cryptography/keys/#failure-modes), [](/design/cryptography/encryption/#failure-modes), [](/design/cryptography/provenance/#failure-modes), [](/design/mls-resilience/#failure-modes), [](/design/metadata/#failure-modes) and [](#failure-modes) below.

## Recovery Mechanisms

The user-invoked mechanisms among the recovery paths ([](#recovery-paths)).

### Default Mechanisms

- **D1.** **Recovery secret**, shown at setup, unwraps the escrow.
- **D2.** **Cross-device recovery**: a surviving signed-in device re-bootstraps a new one over a verified channel, a ceremony shared with cross-device add ([](/design/device-enrollment/#cross-device-add)).

### Opt-in: Shamir Secret Sharing

- **S1.** The recovery seed is split **2-of-3** by default (custom `m`-of-`n` allowed); fewer than `m` shares reveal nothing.
- **S2.** Each share is additionally wrapped under its own passphrase via the password-based KDF.
- **S3.** Reconstruction is client-side only; the server never sees more than one share or the seed.

#### Share Wire Format

- **W1.** A share is `x ‖ y`: one nonzero byte `x`, then one GF(256) byte per seed byte (33 bytes for a 32-byte seed), byte-wise Shamir over polynomial `0x11d` with uniformly random coefficients from a CSPRNG.
- **W2.** Malformed, zero-`x` or duplicate-`x` shares are a typed error, never a panic.
- **W3.** Shares issued by the retired `sharks` crate (RUSTSEC-2024-0398, ~0.18 bits leaked per share) use the same encoding and stay recoverable; guided re-wrap ([](#on-repeated-failure-guided-re-wrap)) re-issues them.

### Opt-in: Trusted-Contact Recovery

- **T1.** The user names one or more registered users who can recover the account when the user cannot, after a notice period the user can stop.
- **T2. What is escrowed.** A client draws a random key `K_tc` and seals the recovery seed under it. `K_tc` is split 2-of-2: the **server half** is stored with the sealed seed, and the **contact half** is split `m`-of-`n` by Shamir across the contacts ([](#share-wire-format)), each share sealed to that contact's identity key ([](/design/cryptography/keys/#device-keys)).
- **T3.** The server alone, or any set of contacts alone, learns nothing.
- **T3.1. Limit.** The notice period is the server's to enforce: nothing in the shares or the sealed seed holds time. A server that colludes with `m` contacts, or with the holder of `m` cards, can skip the notice and the veto, and holds everything a claim needs. The path protects against either side alone, not against both together; a user who cannot accept that names no contacts and prints no cards.
- **T4.** The sealed seed is a wrap of the same seed, so the single-root invariant ([](#single-root-invariant)) holds.
- **T5. Claim.** A contact starts a claim with a signed request. The server records it and starts the **notice period** the owner chose at enrollment: 7, 14 or 30 days.
- **T6. Veto.** Every owner device raises a local alert on its next sync ([](/design/notifications/#alert-classes)), and any owner device, or the recovery secret, may block the claim with a signed refusal.
- **T7.** A blocked claim ends; the contact may claim again later.
- **T8. Release.** After an unblocked notice period, the server releases the server half and the sealed seed to the claiming contact, who combines them with `m` contact shares and recovers the master key on a new device, as path 1 does with a passphrase.
- **T9. Printed cards.** A user without contacts may print the contact shares as cards. Each card also carries a **claim key** of its own, derived from that card's share with a domain separator and enrolled at setup by its public half, so a holder of `m` cards signs the claim of T5 as a contact does, under the same notice period. A card's claim key signs claims and nothing else, and T10 re-issues it with the share.
- **T10. Revocation.** Removing a contact, or a rotation of the recovery secret ([](#on-repeated-failure-guided-re-wrap)), re-issues `K_tc` and every share; the old server half is deleted, so old shares are inert.

## Recovery Verification Cadence

- **N1.** Periodically the user proves they still hold the secret. The check MUST NOT become a lock-out or a guessing oracle.

### Local Verification

- **O1. Local-only.** The client unwraps a cached copy of the escrow blob and compares an HKDF-derived tag against one derived from the device-held master key, never raw key bytes.
- **O2.** No server round-trip; a failure locks nothing.
- **O3. Stale cache.** Before recording a failure, refresh the blob and retry once.
- **O4.** If the client has seen a `stored_at` (returned when the escrow is stored) newer than its copy, refresh _before_ comparing.
- **O5.** `replaced` distinguishes first setup from rotation; only rotation shows the old-artifact guidance.
- **O6. Server copy.** The secret check never needs the server, but the same check also reads the server's escrow generation and blob hash when online and compares them with the device's record ([](#master-key-escrow)).
- **O7.** A mismatch is an alert, never a failed check, and an offline device skips it.

### Schedule and Triggers

- **Q1.** **7 days** after setup, then **90 days**, backing off to **180 days** after two consecutive successes.
- **Q2.** **Re-arm** to 7 days on: new device enrolled (prompt on the new device), secret rotated, restore from escrow.
- **Q3.** Snooze 24 h or 7 d, at most 3 in a row.
- **Q4.** Delivered as the pre-armed `recovery_check_due` alert class ([](/design/notifications/#alert-classes)); [](/design/notifications/) owns the badge; its snooze lengths are this section's.
- **Q5.** The alert's `recovery` parameter is `check` or `rewrap`; an explicit "I lost it" is due immediately.

### On Repeated Failure: Guided Re-Wrap

- **R1.** After 3 failures across ≥2 sessions, or an explicit "I lost it":
  1. Mint a fresh ≥128-bit secret and **re-wrap the same master key**.
  2. Replace the server escrow (old blob deleted) under the recovery-key change rule ([](#master-key-escrow)). A user who has lost the secret signs with the IK alone, so the replacement waits out the time lock; until it takes effect the old escrow stays in force.
  3. Repeat the type-back gate.
  4. Re-issue Shamir shares if enrolled (old ones marked invalid).
  5. Show the old-artifact guidance.
- **R2.** Guided re-wrap is **wrap rotation, not key rotation**: no re-encryption and no blob-hash changes.
- **R3.** Master-key rotation is the compromise procedure in [](/design/cryptography/keys/).

## Backup Verification

- **B1.** Restore is **dry-run by default**; writing requires explicit `--commit` (UI: typed-phrase confirm after the report).

The stages run in this order, and a stage reads nothing an earlier one has not passed:

| #   | Stage                | Checks                                                                                                                                                                                                                                                                                                                                                                                           | A failure refuses | Writes |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------- | ------ |
| 1   | Artifact             | `MANIFEST.cbor` HMAC, then the exporter's signature (C6), then every entry's hash against the manifest                                                                                                                                                                                                                                                                                           | The artifact      | No     |
| 2   | Keys                 | The AMK ledger and the album ledgers open and verify; every `amk_version` an asset references is in the artifact's own ledger                                                                                                                                                                                                                                                                    | The artifact      | No     |
| 3   | Preview              | Counts, sizes, readable titles                                                                                                                                                                                                                                                                                                                                                                   | —                 | No     |
| 4   | Each asset (dry run) | The ciphertext's hash, decryption, and decoding in the sandboxed decoder ([](/design/clients/#sandboxed-decoder)); then its provenance: every record of its chain in order through `verify_asset`, against the account's device directory, every device cert to a user IK ([](/design/cryptography/provenance/#asset-manifest)), and the album's held or carried authority; diff vs live library | That asset        | No     |
| 5   | Commit               | Stage 4 again for the asset about to be written, then the chain reconciliation below                                                                                                                                                                                                                                                                                                             | That asset        | Yes    |

- **B1.1. Per asset.** An asset that stage 4 refuses is not written, is named in the report with the reason, and never stops the assets after it. The artifact's HMAC and signature are no evidence about any one asset (C6.6).
- **B1.2.** A superseded record's bytes may be gone by design, so it is verified for its signatures and its place in the chain; the head is verified over the bytes the restore writes. A record of an epoch before the head's, whose key is not held, stands once its signatures and place verify. A record pending for any other reason, one of a later manifest schema included, refuses the asset.
- **B1.3.** Restore needs the account's device directory first: a joining device adopts it before it restores, and against a directory that does not list the signing devices every asset is refused.
- **B1.4.** A peer's artifact ([](/design/peering/)) is held to B1.1 and B1.2 before anything of it is written.

- **B2.** Commit reconciles each manifest against the live `latest_provenance_hash` and **never silently overwrites newer local state**:
  - **B2.1.** **Identical head**: no-op (idempotent).
  - **B2.2.** **Live head chains forward from restored head**: not applied; offered read-only as an older version.
  - **B2.3.** **Divergent, behind, or tombstoned later locally**: not applied; sent to the "restore conflicts" quarantine ([](/design/threat-model/scenarios/#quarantine-surfaces); Damage Scenario #23 in [](/design/threat-model/scenarios/#damage-scenario--invariant-map)).
  - **B2.4.** **Absent locally**: applied; the restored chain becomes the local chain.

## Backup Provenance

- **X1.** `MANIFEST.cbor` records exporter device, export time (`export_timestamp`, audit-only), source library version, `crypto_suite_id` and every per-asset chain head; it is itself a library-level provenance record ([](/design/cryptography/provenance/#provenance-of-library-modifications)).
- **X2.** Restore re-injects per-asset chains, so a restored library knows it was restored, when and by whom.

## Failure Modes

| Failure                                            | Detected / contained by                                                                 | Recovery                                                          |
| -------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Master key loss                                    | —                                                                                       | Path 1 or 2 ([](#recovery-paths))                                 |
| Backup missing an `amk_version`                    | AMK-completeness check ([](#backup-verification))                                       | Re-export before relying on the backup                            |
| Escrow overwritten through a leaked session        | Signed writes ([](#master-key-escrow)) refuse it                                        | None needed                                                       |
| Master-key escrow replaced by a compromised device | The time lock, announced on every device                                                | Cancel with the current recovery key                              |
| Album slot replaced by a compromised device        | Generation compare at the next verification check                                       | Re-escrow from a device holding the album ([](#album-key-escrow)) |
| A contact claims while the owner is fine           | The notice period and its local alert on every device                                   | Block the claim                                                   |
| A contact's identity key is compromised            | Fewer than `m` shares, or the notice period                                             | Block, then revoke and re-issue                                   |
| Only backup exported by a since-revoked device     | Directory-history lookup; each asset verified by its provenance ([](#container-format)) | Restores; the report names the exporter as revoked                |

## Known Gaps

- Restore resolves no exporter from the directory: the caller passes the verifying key ([#1443](https://github.com/Capsulsaurus/Capsule/issues/1443)).
- The dry-run stage decodes nothing: no decoder sandbox is in the restore path, and `import_backup` verifies each asset as it commits it, with no separate dry-run report.
- Restore reads the whole artifact into memory before verifying it, so it does not yet stream.
- Escrow writes are gated by an access token alone, with no signature, generation or time lock ([#1444](https://github.com/Capsulsaurus/Capsule/issues/1444)).
- There is no `capsule backup` command; only `capsule demo` exports an artifact ([#1445](https://github.com/Capsulsaurus/Capsule/issues/1445)).
- Trusted-contact recovery is not implemented: no enrollment, claim, veto or release route exists.

## Validation

- **V1.** Local verify is offline and side-effect free; stale-cache refresh after rotation; cadence and re-arm under a mocked clock.
- **V2.** Guided re-wrap keeps the master key (hashes unchanged) and rejects the old escrow.
- **V3.** Single-root tripwire: no second secret class in the schema.
- **V4.** Artifact round-trip; a re-export is equal once opened; deterministic dry-run report.
- **V5.** Tampering is caught by HMAC, then signature, then directory membership; a missing AMK version is caught at dry-run.
- **V6.** A revoked exporter's artifact restores whatever its `export_timestamp`, backdated or not, and an asset inside it that its provenance refuses is refused; an exporter absent from the directory history is refused.
- **V7.** Restore of an artifact larger than the test's memory cap completes within the cap.
- **V8.** An escrow store with no signature, a signature by a revoked or foreign key, or a stale or repeated generation is refused and writes nothing; an IK-signed master-key escrow replacement is not in force before its time lock; a slot replacement by another device raises the alert at the next check.
- **V9.** Each recovery path has one scenario: reach the lost state, recover, assert every asset returns. Each reconciliation case is tested; an old backup never overwrites later deletes or edits.
- **V10.** An exported artifact contains no MLS ratchet state.
- **V11.** The [E2E case index](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-e2e/src/lib.rs) covers full backup → fresh-client restore, and push → `auth recover` onto a fresh library → `restore`, where every album's originals come back byte for byte, every epoch included.
