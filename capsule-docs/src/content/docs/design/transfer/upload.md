---
title: Upload
description: Resumable, content-addressed upload sessions — chunk rules, session states, finalization, staged tiers and the error codes a client branches on
audit: none
---

The client-to-server half of the [](/design/transfer/), bound by its invariants ([](/design/transfer/#invariants)). Server: `capsule-server::upload`; client: `capsule-sdk::upload`. [](/reference/api/upload/) owns shapes, headers and status codes, `capsule-server::limits` the constants, and this page their semantics. No TUS compatibility is claimed.

## What Gets Uploaded

- **B1.** The client encrypts and signs everything before transmission; the server never decodes, extracts or thumbnails.
- **B2.** One asset is a **bundle** of blobs ([](/design/filesystem/server/#uniform-opaque-blobs)), each its own session with its own upload id.
- **B3.** Every session declares its `blob_role`, a closed enum, at creation:

| `blob_role`           | Content                                                                                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `original`            | The source, under the bulk AEAD ([](/design/cryptography/primitives/#bulk-aead)) with the STREAM construction ([](/design/cryptography/encryption/#stream-construction))      |
| `derivative`          | Thumbnails and previews ([](/design/thumbnails/)), each encrypted independently                                                                                               |
| `metadata`            | The encrypted CBOR metadata document ([](/design/metadata/)), including the LQIP ([](/design/thumbnails/#lqip))                                                               |
| `provenance`          | The asset's signed manifest ([](/design/cryptography/provenance/#asset-manifest)), the one non-ciphertext member: server-visible signed CBOR, stored and served byte-for-byte |
| `derivative_manifest` | The signed `DerivativeManifest` for one derivative tier ([](/design/cryptography/provenance/#derivative-provenance))                                                          |
| `backup`              | A backup artifact ([](/design/backup-recovery/)), covered by the library-level backup manifest instead of per-asset provenance                                                |

- **B4. No wire ordering for a `create`.** Members land in any order into an invisible pending asset, which becomes **visible** to other devices once its **provenance and metadata blobs** are finalized (`capsule-server::upload::visibility`). Whether the original has landed travels separately on the sync feed as `original_held` ([](/design/transfer/download/#awaiting-original)).
- **B5. Two manifest paths.** The `manifest_envelope` on `POST /v1/upload` is a key-free **projection** the server validates ([](/design/threat-model/validation/#server-side-validation-invariants)); the signed bytes are the provenance blob. The server MUST NOT serve the projection, or anything re-encoded from it, where a manifest is expected.
- **B6. Derivative format.** A `derivative` session's envelope MUST declare `derivative_role` and `derivative_format`, and every other role is refused them (`error.upload.envelope_mismatch`). A `thumbnail` or `preview` format outside the closed still set is `error.upload.unknown_derivative_format`.
- **B7.** Every member counts toward the uploader's quota ([](/design/quota/#accounting-model)).

### Replace

- **R1.** Only `create` and `replace` move blob bytes; every other action is a lifecycle write ([](/design/authorization/#the-lifecycle-write-surface)).
- **R2.** A replace mutates an already-visible asset, so it is applied as one act **when its manifest lands**; the other members commit bytes but change nothing observable.
- **R3.** The manifest therefore lands **last**, the protocol's only ordering rule: the client opens the manifest's session only once every other member reads `Completed` on `HEAD`.
- **R4.** The manifest names the bundle it commits to via `original_blob_hash`, required on a replace. An early manifest is refused `409 error.upload.replace_incomplete` and retried.
- **R5.** Stale-chain and epoch checks (invariants 17 and 18 of [](/design/threat-model/validation/#server-side-validation-invariants)) run inside the index's critical section that re-points roles and mints the sequence number. A stale chain is `409 error.upload.stale_revival`.
- **R6.** GC collects an abandoned replace's committed-but-unreferenced blobs and credits the quota back.

### Stale-Epoch Create

- **E1.** A `create` is sealed under the album epoch current on the device that wrote it. If the album's epoch has moved past it by the time its manifest lands, invariant 18 refuses it at finalization with `error.upload.envelope_rejected`, final for that envelope.
- **E2.** The check runs only on a row with no chain head and writes nothing, so a refused create was never published.
- **E3.** The client recovers by **re-sealing** the create at the album's current epoch and pushing it again, once. A second refusal fails the push.
- **E4.** Only a lone, unpublished, key-derived `create` is re-sealed. The refusal must be of its provenance blob, since a later member's refusal can follow a provenance blob that landed. Its chain must hold no later record, and the library no custody receipt for it.
- **E5.** Everything sealed under the old epoch is sealed again: the original under a fresh `nonce_prefix`, the unchanged signed sidecar under a fresh metadata-blob nonce, and its derivatives regenerated as fresh chains. No prefix or nonce the asset has spent is drawn again, and no blob sealed under the old epoch stays reachable from the library.
- **E6.** The new genesis keeps the `file_id`, self-verifies before anything is written, and replaces the refused one.
- **E7. Known gap: a device without the new key.** A device learns of a newer epoch only from its own album keystore. If another device rotated the album and the new key has not reached this one, there is no epoch to re-seal at. The push fails with the server's code and a detail saying there is no newer epoch to re-seal at, and the asset stays local with its original untouched. The detail names no missing key, because the server refuses a revoked device, withdrawn write access and a role conflict the same way ([#1491](https://github.com/Capsulsaurus/Capsule/issues/1491)).

## Endpoints

- **N1.** Every endpoint requires a bearer token and the protocol handshake ([](/design/threat-model/validation/#protocol-and-capability-negotiation)).

| #   | Endpoint                      | Contract                                                                                                                                                                                                                                                  |
| --- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N2  | `POST /v1/upload`             | Creates a session for a declared ciphertext `size` and `hash`, reserving the pending asset and its quota. An active duplicate returns that session's state instead of a second one.                                                                       |
| N3  | `HEAD /v1/upload/{id}`        | The resumption primitive: the committed prefix and set, declared length, status, expiry, server advice ([](/design/networking/#server-advice)), and for `FailedProcessing` the failure's `error.*` code.                                                  |
| N4  | `PATCH /v1/upload/{id}`       | Writes one range.                                                                                                                                                                                                                                         |
| N5  | `DELETE /v1/upload/{id}`      | Cancels, removing the staged file, session and pending reservation. Refused `409 error.upload.session_not_active` while finalizing or once terminal. Serialised with admission, so a range still in flight when its session is deleted is never recorded. |
| N6  | `GET /v1/upload/sessions`     | Lists the **uploader's** live sessions, for resume. An unknown `?status=` is refused, never ignored.                                                                                                                                                      |
| N7  | `GET /v1/upload/{id}/receipt` | Returns the session's custody receipt ([](/design/transfer/durability/#custody-receipts)) once `Completed`.                                                                                                                                               |

## Chunk Rules and Strictness

- **C1.** Strictness covers the transport: JSON bodies (unknown fields rejected) and headers. Inside signed CBOR, unknown keys are preserved ([](/design/principles/#postels-law-asymmetric)).
- **C2.** A session's bytes are the whole blob, its header included: the declared `size` and `hash`, every offset and the quota charge count from the header's first byte ([](/design/cryptography/encryption/#content-address)).
- **C3.** They sit on a **4 KiB grid**, a protocol constant. A chunk is a contiguous range of whole grid blocks whose length the client picks per request and may change between requests without changing any address. Any order of ranges is valid.
  C4–C8 are protocol surface:

- **C4.** A `PATCH` body MUST be `application/octet-stream` and non-empty.
- **C5.** `X-Capsule-Offset` names the range's first byte and MUST be a multiple of 4 KiB. The range's length MUST be a multiple of 4 KiB, except a range ending exactly at the declared `size`. A chunk is at most 16 MiB.
- **C6.** A range that would end past the declared `size` is refused `400 error.upload.size_exceeded` and nothing is written.
- **C7.** Every `PATCH` MUST carry `X-Capsule-Checksum`, the chunk's SHA-256, which the server verifies **before writing**.
- **C8.** The server's **committed set**, the coalesced ranges it has made durable, is the only truth. Staged bytes outside it are garbage, whatever the staging file holds.
- **C9. Admission** is decided atomically per session against the committed set and the ranges in flight, **before any byte is written**:

| The range is…                                       | Answer                                                                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| disjoint from every committed and in-flight range   | claimed in flight, written, fsynced, recorded as committed, then `204`                                           |
| wholly inside the committed set                     | `204` with the session's current state; nothing is written                                                       |
| exactly an in-flight range (same offset and length) | waits a bounded time for that attempt to end, then is decided again: a duplicate if it committed, a claim if not |
| overlapping an in-flight range                      | `409 error.upload.range_conflict` with `X-Capsule-Committed` and `Retry-After`; nothing is written               |
| partly committed and partly not                     | `409 error.upload.range_conflict` with `X-Capsule-Committed`; nothing is written                                 |

- **C10.** No write can touch a committed byte, and no two requests write the same byte concurrently.
- **C11.** A claim is released only once every write issued under it has returned, so a write its request abandoned never lands after a retry of the same range commits.
- **C12.** A range wholly inside the committed set is a duplicate without any byte comparison. The server keeps no per-write record; different bytes re-sent over committed ones are never written, and the client is told nothing. The source guards ([](/design/cryptography/encryption/#encryption-workflow)) stop a changed source on the client; the finalize re-hash refuses a blob whose newly committed ranges came from one. Idempotency contract: [](/design/threat-model/validation/#idempotency-invariants).
- **C13. Bounded fan-in.** A session's in-flight cap is fixed at creation, at most 16, and advertised as the advice's `ranges` member on create and `HEAD`. One range more is `409 error.upload.too_many_in_flight` with `Retry-After`: narrow the window, do not back off the lane. A request the client abandoned can hold a claim until its write returns.
- **C14. Bounded fragments.** The committed set holds at most 64 fragments after coalescing; a write that would exceed that is `409 error.upload.too_fragmented`, with `Retry-After` when other ranges of the session are in flight. Admission counts the fragments the committed set would have with the new range merged, plus one per other range in flight. With nothing else in flight a gap-filling write is therefore always admissible, and a failed write never leaves more than 64.
- **C15. Lowest gap first.** A client that fills its lowest gap first holds at most its window plus one fragments, so within the cap it never meets the fragment bound. It can still meet `too_many_in_flight` (C13).
- **C16.** The session finalizes automatically when the committed set is exactly `[0, size)`.

## Hostile Clients

- **H1.** The server assumes any client may be broken, outdated or malicious. No request, request sequence or connection behaviour may corrupt stored data, wedge another request's session, exhaust shared resources, or reveal whether a session it does not own exists.
- **H2. A session never wedges.** Admission to one session is serialised; admitted disjoint ranges are written concurrently. A failed or partial write (I/O error, full disk, dropped connection mid-body) releases its claim and commits nothing, so the retry of the same range succeeds.
- **H3. No request waits on finalization.** The completing `PATCH` and every `HEAD` answer with the status as it stands, never held open for a re-hash.
- **H4. Disk full is the client's to wait out.** The blob root keeps a free-space reserve ([](/design/quota/#enforcement-points)): below it, session creation and chunk writes answer `507 error.upload.storage_full` with `Retry-After`, and finalization still runs, so no client's traffic can fail another's finalization midway.
- **H5.** A blob store or index outage, or a blob root marked degraded, is `503 error.upload.unavailable` with `Retry-After`. A failed flush is `500 error.upload.storage_failed` and fails its session ([](/design/transfer/#failure-model)). `500 error.upload.storage_inconsistent` is reserved for a state the server cannot explain. Both `500` codes are logged at `ERROR`.
- **H6. Bounded per client.** Session creation and chunk writes are rate-limited per account and per source address (`429` with `Retry-After`), and live sessions per account are capped ([](/design/authorization/#rate-limits)). The source address is the client the deployment's trusted proxies resolve, never a forwarding header taken on its word. The account's budget is charged first; a request it refuses spends nothing of the address's.
- **H7. Bounded per connection.** Header and idle timeouts close a connection that sends too slowly. A chunk body is cut when it **stalls** (no bytes for the stall bound) or falls below a minimum sustained rate, never for its total duration. A cut chunk is `408 error.upload.chunk_timeout` and commits nothing. A request body is never buffered beyond the chunk maximum.
- **H8. Requests never panic.** Every reachable failure is a typed rejection. A handler panic is a bug, caught at the router and answered `500` without leaking state.
- **H9. Foreign is unknown.** A session the caller may not read or cancel (Q4) is the same `404` as one that never existed, and only the uploader may write to a session. An upload id is never authority on its own: every request also carries the credential of an account Q4 admits. A session is bound to its uploader's account, never to an access token, so refreshing a token never ends an upload.
- **H10.** Every rejection is logged with the upload id, account, offset and code.

### Protocol Versioning

- **V1.** The upload surface is gated once by the protocol handshake ([](/design/threat-model/validation/#protocol-and-capability-negotiation)): a date-versioned `X-Capsule-Protocol` with the accepted window advertised on every response ([](/reference/api/conventions/#protocol-negotiation)). There is no capability negotiation, and a version outside the window is `426` before anything is reserved.
- **V2.** The date is bumped only for an incompatible change: range or admission semantics, the 4 KiB grid, lowering the 16 MiB maximum or the 64-fragment bound, raising the in-flight cap's ceiling of 16, finalization, or the state machine. Server advice ([](/design/networking/#server-advice)) is tunable, not protocol.
- **V3.** A session is frozen at creation: its `size`, `hash`, in-flight cap and protocol version hold until it reaches a terminal state or its cap, and a server upgraded mid-session keeps serving it under them.

## Session State Machine

```mermaid title="Upload session states"
stateDiagram-v2
    [*] --> Pending: create
    Pending --> Uploading: first accepted chunk
    Uploading --> WaitingForProcessing: committed set is [0, size), finalize claim
    Pending --> [*]: lifetime cap or pressure discard
    Uploading --> [*]: lifetime cap or pressure discard
    WaitingForProcessing --> Completed: finalization succeeded
    WaitingForProcessing --> FailedProcessing: hash, size or envelope failure
```

- **S1.** `WaitingForProcessing` is neither evictable nor cancellable and always reaches a terminal state ([](#finalization-and-integrity)).
- **S2.** `FailedProcessing` removes the staged bytes and reservation but keeps the status record.
- **S3.** Session state lives in the session store (PostgreSQL, or in-memory in development), in its own table apart from the asset index ([](/design/filesystem/server/#required-services)).

## Session Lifetime and Discard

- **L1. Survival floor.** A `Pending` or `Uploading` session survives at least 1 hour after its last accepted chunk, or creation.
- **L2. Cap.** No session outlives 24 hours from creation.
- **L3. Advertised, relative.** Create and `HEAD` state the cap and the floor as seconds remaining (`X-Capsule-Session-Expires-In`, `X-Capsule-Session-Idle-Expires-In`), never as wall-clock instants.
- **L4. Discard window.** Between floor and cap the server MAY discard sessions under pressure, least-recently-progressed first.
- **L5. Uniform `404`.** Discarded, expired and never-existent sessions are indistinguishable: `404 error.upload.session_not_found` ([](/reference/api/conventions/#errors)). The client re-creates the session and restarts that blob, with bounded backoff.
- **L6. Terminal records** are exempt from pressure discard and live to the cap.
- **L7. Startup scrub**, on boot, before boot recovery and before the listener accepts a request:
  - A staged file with no session is deleted. A stage is kept while its session exists in any status.
  - A `Pending` or `Uploading` session whose staged file is missing is discarded as a cancellation is: under its admission turn, with its reservation released and, for a guest drop, its held descriptor taken and the link's reservation given back.
  - `WaitingForProcessing` and terminal sessions are left to finalization ([](#finalization-and-integrity)) and their cap.
  - There is no length check: the stage's length says nothing about what is committed.
  - A store that cannot list stages skips the scrub, and one that cannot list or read sessions keeps what it could not read. Either is logged, and the next boot scrubs again.
  - In-flight claims do not survive a restart: a range written but never recorded is outside the committed set and is simply sent again.

## Staging

- **T1.** Each session owns one staged file, sized to the declared `size` and written positionally; there is no per-chunk file and no assembly step.
- **T2.** A range's bytes are written at their offset and fsynced, and only then recorded in the committed set and answered `204`. The record is the commit point.
- **T3.** A write that fails before the record leaves bytes the committed set does not cover, which the next write of that range overwrites.
- **T4.** A record the session store loses is a range the client sends again. The finalize re-hash, not the record, admits bytes to a content address.
- **T5.** Recording a range MAY therefore commit without waiting for its write-ahead log to be flushed (PostgreSQL's `synchronous_commit = off`). A crash may forget the last ranges recorded; the client's next `HEAD` reports them uncommitted and it sends them again. Creating, claiming, failing and discarding a session commit synchronously.
- **T6.** A discarded or deleted session takes no further record.
- **T7. A failed flush fails the session.** When the `fsync` of a range returns an error, the range is not recorded, the session moves to `FailedProcessing` with `error.upload.storage_failed`, and its stage is deleted. The flush is never retried ([](/design/transfer/#failure-model)).
- **T8. One flush per chunk.** Every acknowledged range is on disk, so a crash never loses a range the server acknowledged and the client has forgotten. Moving the flush would weaken [](/design/transfer/#invariants) I3 and is a protocol change; the bound stands until a measurement shows the flush, not the network or the hash, limits a real upload.
- **T9. Hashing runs off the async reactor.** Every SHA-256 the server computes over upload bytes (the per-chunk checksum and the finalize re-hash) runs on a blocking worker pool sized to the host's cores, never on an async worker thread. Total in-flight bytes are bounded by the cache limit, with the discard window as the relief valve.

**Known gap: hashing runs on async workers.** The chunk checksum (`capsule-server/src/routes/upload.rs`) and the finalize re-hash's read loop (`capsule-server::upload::finalize`) both run on the async runtime's worker threads. T9 stands; the code is out of step with it.

## Finalization and Integrity

F1–F7 run in this order; the order is the contract (`capsule-server::upload::finalize`).

- **F1. Claim** — compare-and-set into `WaitingForProcessing`. A loser is not an error: its chunk was accepted and it answers `204`; the outcome is read from `HEAD` or the session list.
- **F2. Re-hash** the staged file against the declared hash. A mismatch is `FailedProcessing` with `error.upload.content_hash_mismatch`.
- **F3. Envelope checks** re-run before the commit, and again inside F6's transaction (invariant 15 of [](/design/threat-model/validation/#server-side-validation-invariants)), against the current clock and authority, including the keyless check that each blob's header agrees with the manifest that names it ([](/design/cryptography/encryption/#header-and-manifest-agreement)), so a device revoked or an album closed since creation does not slip through (`error.upload.envelope_rejected`).
  - A provenance blob is then admitted only as the canonical encoding of a manifest that agrees with the session's envelope and whose `device_sig` verifies under the key the uploader's published directory holds for the unrevoked device it names.
  - This runs on every provenance blob, delegated or not; a failure is `error.upload.envelope_rejected`.
- **F4. Commit** — `BlobStore::commit`: atomic rename onto the content address, then directory fsync.
  - When a file already sits at the address, the verified stage is renamed **over** it rather than discarded: a copy nobody has re-read never displaces bytes just verified.
  - From this step until the index transaction commits, the address is held against the collector ([](/design/filesystem/server/#deletion-and-garbage-collection)).
- **F5. Ledger** — append and fsync the owner ledger entry ([](/design/filesystem/server/#the-owner-ledger)).
- **F6. Record and receipt** — in **one** PostgreSQL transaction, re-run F3's envelope checks, write the blob's index rows (minting the asset's next sequence number) and sign and log the custody receipt ([](/design/transfer/durability/#custody-receipts)).
  - Both commit or neither does: never an indexed blob without a receipt or a receipt without custody.
  - The device, the album's owner and pin, and the write membership are decided under the locks their own writers take, so the write and a change to any of them have one order (`capsule-server::index::authority`). The same holds for every lifecycle op, adoption and re-announce. Upgrade quiescence is not decided again: a session opened before the freeze is what the ceremony drains.
  - Only a write that would change a row is refused: a blob already held, or an op already applied, is answered as such whatever changed since.
  - A refusal writes no row and no receipt, resolves F5's entry as `refused` and fails the session with `error.upload.envelope_rejected`; the collector takes the blob and its quota attribution.
  - The blobs a manifest names (its original's and metadata blob's addresses) are stored with the row when the manifest lands, and an op that re-points one moves its name. Whichever of a manifest and a blob it names lands second is compared with the first inside the transaction; a disagreement is `error.upload.envelope_rejected`. An adoption is held to the same comparison.
  - A failure fails the session and leaves the committed blob unreferenced and collectable.
  - A retry is idempotent: a retry of a write that already committed returns the receipt it has.
  - A `replace` member other than its manifest writes no index row, because the manifest applies the whole bundle, so its receipt is the transaction's only write.
- **F7.** `Completed`.

Observing the outcome:

- **F8.** The request that completes the committed set takes the claim and answers `204` with `X-Capsule-Upload-Status: waiting_for_processing`, without waiting for F2–F7. The client polls `HEAD` with backoff.
- **F9.** A `FailedProcessing` outcome carries the step's `error.*` code in `X-Capsule-Upload-Error` and in the session list.
- **F10.** A guest drop ([](/design/web-upload/)) follows F8: its deposit runs detached, and the guest reads the outcome through the drop's status probe under the link capability.

A claim is driven to `Completed` or `FailedProcessing` independent of the request that triggered it:

- **F11.** A client that disconnects mid-finalize does not stop finalization, and one that disconnects while its completing chunk is being recorded does not stop the claim that follows.
- **F12.** A session holding every declared byte that nobody claimed (its process died between recording the last chunk and claiming) is claimed by the first request that meets it: a duplicate of any of its ranges, the client's duplicate `create`, or its `HEAD`. Each starts finalization detached and answers `waiting_for_processing`.
- **F13.** A `create` whose session finalization refused opens a fresh session for the bytes.
- **F14. Boot recovery.** Before the listener accepts a request, the server drives every `WaitingForProcessing` session through the same steps, and finalizes every session left full and unclaimed through the claim. If the stage was already committed, the committed blob is re-hashed in place of the stage and F4 is skipped; the later steps are idempotent. A claim with neither a stage nor a committed blob fails.
- **F15.** There is no claim lease. Exactly one process serves a blob root, and it holds the root's exclusive lock for its lifetime ([](/design/filesystem/server/#blob-root-ownership)), so every claim listed before it serves belongs to a process that is gone.
- **F16.** The server can verify only ciphertext; the client verifies plaintext on download through STREAM's per-chunk tags. `Completed` is a one-time acknowledgement; standing durability is `/storage/verify` ([](/design/transfer/durability/)).

## Idempotency and Resumption

- **I1. Duplicate create** is keyed by `(owner_id, hash, album_id)`. An active session is returned with its state; an already-finalized hash is `409 error.upload.duplicate_blob` naming the existing asset. A `create` for a different asset first adopts the blob ([](#deduplication-and-merge)).
- **I2. Resume** is `HEAD`-driven. A sequential client reads the committed prefix; an out-of-order one reads the committed set, a comma-separated list of inclusive byte ranges such as `0-1048575,2097152-4194303`, never longer than the fragment bound. The client re-plans from the committed set it reads, never from its own record of what it sent. Arbitrary pauses within the lifetime are tolerated.
- **I3. Lost chunk ACK.** After a transport error the client re-sends the same bytes or reads the session state before sending anything else. A re-send of a range that committed, whole or resized within it, is a duplicate. A re-send of exactly the same range while the first attempt is in flight waits for it and is then a duplicate or a write; it is a `range_conflict` with `Retry-After` only if the attempt outlasts the server's bounded wait. None fails the blob.
- **I4. Lost finalization ACK.** `HEAD` or the session list shows the terminal outcome.
- **I5.** Every step is logged with the upload id.

Client recovery matrix (`capsule-sdk::upload`):

| Code                                                                                           | Client action                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `error.upload.range_conflict`                                                                  | Re-plan from the committed set the refusal carries (or `HEAD`), after its `Retry-After` when it names one                                                                                                                                                                                                                       |
| `error.upload.too_fragmented`                                                                  | Let its own in-flight ranges finish and wait its `Retry-After` when it names one, then re-plan to fill the lowest gap first                                                                                                                                                                                                     |
| `error.upload.too_many_in_flight`                                                              | Wait its `Retry-After`, narrow the session's window to the advertised `ranges` and to the ranges it still had in flight, then continue                                                                                                                                                                                          |
| `error.upload.content_hash_mismatch` (on `HEAD`)                                               | Check the source identity. Changed: fail the blob with the client's own `error.upload.source_changed` and cancel the session. Affirmed unchanged: re-create the session once. Not affirmable: fail the blob with the refusal and send nothing again, since re-sealed bytes that differ would reuse the original's STREAM nonces |
| a lost answer (reset, or no response within the response wait)                                 | Read `HEAD` before sending anything again, then re-plan from its committed set                                                                                                                                                                                                                                                  |
| a session gone (`404` on `HEAD`) before finalization                                           | Re-create the session, restart the blob                                                                                                                                                                                                                                                                                         |
| `error.upload.checksum_mismatch`                                                               | Re-send the same chunk                                                                                                                                                                                                                                                                                                          |
| `error.upload.storage_failed` (on a chunk or `HEAD`)                                           | Back off per `Retry-After` (else the retry engine's backoff), then re-create the session and restart the blob, charging the transfer's recovery budget                                                                                                                                                                          |
| `error.upload.chunk_timeout` (`408`)                                                           | Re-send the same offset with a shorter range ([](#adaptive-chunk-sizing))                                                                                                                                                                                                                                                       |
| `error.upload.session_not_found`                                                               | Re-create the session, restart the blob                                                                                                                                                                                                                                                                                         |
| `error.upload.duplicate_blob`                                                                  | Resolve as a merge ([](#deduplication-and-merge))                                                                                                                                                                                                                                                                               |
| `error.upload.replace_incomplete`                                                              | Upload the rest of the bundle, retry the manifest                                                                                                                                                                                                                                                                               |
| `error.upload.stale_revival`                                                                   | Re-read the asset and rebase                                                                                                                                                                                                                                                                                                    |
| `error.upload.handoff_closed`                                                                  | Courier only: stop uploading the hand-off, keep the copy, and drop it once it fetches custody of every member itself ([](/design/peering/#delegation))                                                                                                                                                                          |
| `error.request.too_early` (`425`)                                                              | Re-send the same request once the handshake completes, outside early data ([](/design/networking/#http-transport))                                                                                                                                                                                                              |
| `error.protocol.version_unsupported` (`426`)                                                   | Stop; prompt to update                                                                                                                                                                                                                                                                                                          |
| `error.quota.exceeded`, `error.quota.suspended`                                                | Pause; surface the remediable state                                                                                                                                                                                                                                                                                             |
| `error.upload.rate_limited`, `unavailable`, `storage_full`                                     | Back off per `Retry-After`, then resume from `HEAD`                                                                                                                                                                                                                                                                             |
| `error.upload.storage_inconsistent` (`500`), and any other `5xx`, `408` or `425`, coded or not | Back off per `Retry-After` (else the retry engine's backoff), then resume from `HEAD`                                                                                                                                                                                                                                           |
| other `4xx`                                                                                    | Fail the blob; never retry unchanged                                                                                                                                                                                                                                                                                            |

With several ranges in flight, a row that waits, reads `HEAD` or re-creates the session is taken once every range in flight has returned, and ranges refused together share one wait.

The client also guards its source and its own view of the session:

- **G1. Source identity** (size, modification time and file id recorded when the bundle was built) is checked before every window is read and again after an original's window is sealed. A change ends the blob as `error.upload.source_changed` with nothing more of it sent.
- **G2. Chunk tags.** An original's read also derives every whole STREAM chunk the range touches and compares each tag with the one its bundle recorded. A mismatch ends the blob the same way, before any of that read is sent.
- **G3. Re-reads.** A range overlapping bytes the transfer already read (a lost answer, a re-plan, a lost range record, a re-created session, or a session resumed from before the transfer) is read again only when G1's check, made just before the read, affirms the source is unchanged. A source that cannot affirm it ends the blob the same way, since re-sealing different bytes would put a second ciphertext under the original's STREAM nonces.
- **G4. Server truth wins.** Every answer the client folds in only grows what it believes is committed, until a `HEAD` restates it. A session whose answers all came back but whose last state is still `uploading` is read from `HEAD` before it is called complete, so a record the server lost is sent again.
- **G5. Bounded loss.** Each `HEAD` holding less than the server already acknowledged, mid-transfer or at finalization, costs one recovery from the transfer's budget, which progress does not refill. When it is spent the blob ends as retries exhausted.
- **G6.** Every non-success answer to a create, a chunk or a `HEAD` is classified before anything is retried ([](/design/networking/#retry-policy-classes)): a code with a row above takes that row's action whatever its status, and a code naming no action is classified by its status.
- **G7.** Each wait charges the transfer's recovery cap and its server lane's shared retry budget. A server that never stops failing therefore ends the transfer, which gives up with the last answer's status and stable code.
- **G8.** A chunk answered with a `5xx` may have been kept, so its wait always resumes from `HEAD`, never from the client's own offset. A completing chunk answered `500 storage_inconsistent` settles on the state `HEAD` reports: `completed` with no byte re-sent, `failed_processing` with its code, or the offset to resume from.

## Adaptive Chunk Sizing

- **A1.** The server enforces bounds by rejection only and never adapts.
- **A2.** `capsule-sdk::upload` starts from the advised size clamped to its own bounds, measures goodput over a sliding window, doubles or halves after a warm-up, and keeps every candidate a 4 KiB multiple.
- **A3.** A chunk is sized to complete in a target request duration at the measured goodput, shorter under an adverse connection ([](/design/networking/#connection-classes)).
- **A4.** On `408 error.upload.chunk_timeout` the client re-sends the same offset with a shorter range and does not grow again until a run of successes shows the link recovered. Each re-send charges the transfer's bounded recovery budget.
- **A5.** Which ranges are in flight, and in what order, is the client's schedule, never protocol. Per session the client keeps at most the in-flight window of [](#queueing-across-servers), never above the session's advertised cap, and fills the lowest gap first. Across blobs, the pipeline decides what to start ([](/design/import/pipeline/#upload-prioritization)).

## Error Taxonomy

- **X1.** Clients branch on `error.*` codes ([](/design/i18n/#server-error-codes)), never on bare statuses. The status mapping is the shared error contract ([](/reference/api/conventions/#errors)), and the authoritative list per endpoint is [](/reference/api/upload/).

Unprefixed codes are `error.upload.*`.

| Status | Codes                                                                                                                                                                                                                                                                                                                                                                                        |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `400`  | `malformed_request`, `unknown_crypto_suite`, `invalid_hash`, `invalid_size`, `unsupported_content_type`, `unknown_derivative_format`, `envelope_mismatch`, `timestamp_out_of_range`, `invalid_action`, `empty_chunk`, `chunk_not_aligned`, `missing_offset`, `missing_checksum`, `checksum_mismatch`, `size_exceeded`, `content_hash_mismatch`, `envelope_rejected`, `invalid_status_filter` |
| `403`  | `album_access_denied`, `device_not_authorized`, `owner_not_permitted`, `error.quota.exceeded`, `error.quota.suspended`                                                                                                                                                                                                                                                                       |
| `404`  | `session_not_found`                                                                                                                                                                                                                                                                                                                                                                          |
| `408`  | `chunk_timeout`                                                                                                                                                                                                                                                                                                                                                                              |
| `409`  | `duplicate_blob`, `range_conflict`, `too_fragmented`, `too_many_in_flight`, `session_not_active`, `receipt_not_available`, `replace_incomplete`, `stale_revival`, `handoff_closed`                                                                                                                                                                                                           |
| `413`  | `file_too_large`, `chunk_too_large`                                                                                                                                                                                                                                                                                                                                                          |
| `415`  | `unsupported_media_type`                                                                                                                                                                                                                                                                                                                                                                     |
| `425`  | `error.request.too_early`                                                                                                                                                                                                                                                                                                                                                                    |
| `426`  | `error.protocol.version_unsupported`                                                                                                                                                                                                                                                                                                                                                         |
| `429`  | `rate_limited`                                                                                                                                                                                                                                                                                                                                                                               |
| `500`  | `storage_inconsistent`, `storage_failed`                                                                                                                                                                                                                                                                                                                                                     |
| `503`  | `unavailable`                                                                                                                                                                                                                                                                                                                                                                                |
| `507`  | `storage_full`                                                                                                                                                                                                                                                                                                                                                                               |

## Deduplication and Merge

- **D1.** Blobs are content-addressed, so identical bytes are stored once. A finalized hash on create is `409 duplicate_blob` naming the existing asset, which for a retry of the same blob means it is complete.
- **D2.** An asset that already exists remotely under a different ciphertext is admitted by the import pipeline ([](/design/import/pipeline/#plan--confirm)) and MUST resolve as a **merge**: the existing blob is linked to the new asset reference, never re-uploaded.
- **D3.** A merge is strictly additive: it never deletes a blob or rewrites a manifest, and references are removed only by a signed `delete` ([](/design/authorization/)).
- **D4. Adoption.** The server performs the link. A `create` whose hash another asset of the same owner and album already holds is **adopted** before it is refused: the existing blob is recorded against the requesting asset, with the same owner-ledger entries and custody receipt a finalization writes, and only then is the `409` returned.
- **D5.** Every asset that depends on a blob is therefore a row naming it, which garbage collection ([](/design/filesystem/server/#deletion-and-garbage-collection)) counts: purging one holder never collects bytes another references.
- **D6.** Adoption never stores bytes and is never charged against quota. It does not apply to:
  - a retry of the same asset, which already names the blob;
  - a `replace` member, whose manifest records the whole bundle;
  - a signed manifest, which names its own asset;
  - bytes the store no longer holds, including an address recorded as lost ([](/design/transfer/#repairing-a-lost-or-corrupt-blob)), for which the create opens an ordinary session so they can be uploaded again.
- **D7.** An adoption that would re-point a singular role the asset already holds is `400 error.upload.envelope_mismatch`, the same answer finalization gives.
- **D8.** Duplicates already in a library are collapsed by intra-library deduplication ([](/design/filesystem/maintenance/#deduplication)).

## Quota and Permissions

- **Q1.** An upload is charged to `upload_user_id` (the uploader), distinct from `owner_id`, and uploading for another owner requires a verified relationship.
- **Q2.** Quota is reserved for the declared `size` at session creation, after the duplicate check, and released when the session is deleted, discarded, expired or ends in `FailedProcessing` ([](/design/quota/)).
- **Q3.** Adding to an album requires write-tier access. Asset uploads always carry a concrete `album_id` (the user's choice or the default album, [](/design/organization/#the-default-album)).
- **Q4.** Only the uploader may `PATCH`. The uploader or owner may `HEAD` or `DELETE`; to anyone else the session does not exist (`404`).
- **Q5.** The uploading device need not be the manifest's signing device: any device of the same account may upload a bundle another device sealed and signed ([](/design/peering/#delegation)). The server cannot tell the two apart; the signature is verified against the signer, never the uploader.
- **Q6.** A create that names a registered hand-off is additionally refused `409 error.upload.handoff_closed` once that hand-off is forfeited, withdrawn or expired ([](/design/peering/#hand-off-registration)).

## Upload Tiering (Staged Uploads)

A per-device **upload policy** orders sessions; the server has no mode branch. Types: `capsule-core::import::upload`; scheduler: `capsule-sdk::staged`.

- **P1. `full`** (default) — every session of a bundle is eligible at once, within the in-flight windows ([](#queueing-across-servers)), on a connection that permits bulk transfers. On any other connection a push runs `staged`, since the cache plan ([](/design/filesystem/client/#automatic-cache-management)) defers bulk work.
- **P2. `staged`** — sessions open in tier order per asset:

| Tier              | Roles                                | Opens when                  |
| ----------------- | ------------------------------------ | --------------------------- |
| **T0 — index**    | provenance + metadata                | the index tier is admitted  |
| **T1 — preview**  | derivatives (+ derivative manifests) | bulk transfers are admitted |
| **T2 — original** | original                             | bulk transfers are admitted |

- **P3.** T0 is exactly the visibility gate (B4): the asset is then visible in the awaiting-original state ([](/design/transfer/download/#awaiting-original)). Which connections admit a tier, and the force-sync that overrides it, are owned by [](/design/networking/#admission-and-priority).
- **P4.** A staged asset pins its local original until T2 is custody-confirmed ([](/design/transfer/durability/#verify-before-destroy)).
- **P5.** Staged and streaming import ([](/design/import/pipeline/#import-upload-streaming-mode)) are mutually exclusive per import; the planner rejects the combination. Streaming import uses these same sessions unchanged, one bounded window at a time.
- **P6.** Each tier's sessions are charged at their own creation.
- **P7.** Deleting an asset whose upload has not finished, an awaiting-original one included, redacts it before its `delete` is sent ([](/design/organization/#deletion-state-machine)). Every open session `GET /v1/upload/sessions` lists for the asset's `asset_id` is cancelled with `DELETE /v1/upload/{id}`, and no pending tier of a trashed asset is opened. A session already finalizing answers `409 error.upload.session_not_active`, which is not a failure: its blob lands, and the `delete` sent after it supersedes the create it completes.
- **P8.** Resume re-derives the tier queue from server truth: held roles on the feed entry plus `GET /v1/upload/sessions`.

## Queueing Across Servers

Scheduler: `capsule-sdk::upload::queue`.

- **W1.** The upload queue is the client's, not the server's, and holds every tier a device uploads. A device keeps one **lane** per server it is signed in to, keyed by the server's canonical origin.
- **W2. Per-server lanes.** Each lane has its own sessions, backoff, negotiated protocol window ([](/design/versioning/#update-policy)) and `Retry-After` deadline, so a `429`, an outage or a stall at one server never delays work bound for another.
- **W3. Two in-flight windows per lane.** A lane holds up to **W** sessions open at once, each session up to **P** ranges in flight. Both are client-local, capped by bounds compiled into the client and lowered by the server's advice ([](/design/networking/#server-advice)), and W never exceeds the account's live-session cap. They are not the protocol window.
- **W4.** P above one applies only to a source that re-verifies every range it derives against what it first produced: bytes held in memory, or an original checked by its chunk tags ([](/design/cryptography/encryption/#encryption-workflow)). Any other source is sent one range at a time. Several sessions in flight each use their own connection.
- **W5. One shared, bounded memory budget.** Every range in flight reserves its length against one device-wide byte budget, whatever the number of servers. A blob's size reserves nothing ([](/design/cryptography/encryption/#stream-construction)).
- **W6.** A lane whose transfers report no progress for the stall bound has its reservations revoked: its work returns to the front of its queue, and the lane is not served again for one more stall bound.
- **W7. Fair scheduling.** Lanes are served round-robin, and a lane always serves its lowest tier first and never skips its own head, so the tier order ([](#upload-tiering-staged-uploads)) holds per server and no lane's T0 work is starved by another's T2.
- **W8. Rebuildable state.** On resume, each lane re-derives what remains from the local index (the Live assets that should reach that server, with this device's own upload of a trashed asset kept redacted, [](/design/organization/#deletion-state-machine)) and from its own server's truth (held roles on its feed plus its `GET /v1/upload/sessions`). No lane's queue is derived from another server's, and losing the queue loses no work.
- **W9.** Every lane's requests are admitted by the client's one transfer scheduler ([](/design/transfer/download/#transfer-scheduler)): index-tier and preview-tier sessions run in its `sync` class and originals and backup artifacts in its `backup` class, so a visible thumbnail is never queued behind an original's upload on the same link.
- **W10.** A delegation hand-off ([](/design/peering/#delegation)) is not a lane: the courier receives the bundle over the peer channel or as a file and uploads it from its own queue, each create naming the registered hand-off it serves.
- **W11.** Every album has exactly one home server, which takes every write to it, and multi-writer albums across servers are not part of v1 ([](/design/federation/)). An asset is therefore only ever queued for its album's home server.

## Known Gaps

- **No root lock.** No `.server/lock` is taken anywhere in `capsule-server/src` ([](/design/filesystem/server/#known-gaps)), so the claim rule's "every claim listed at boot belongs to a process that is gone" ([](#finalization-and-integrity)) holds only while operators run one `serve` per root.
- **Commit discards the stage when the address exists.** `BlobStore::commit` deletes the verified stage and keeps the file already at the address (`capsule-server/src/blob/fs.rs:501-511`), instead of renaming the stage over it.
