---
title: Download
description: Tiered, ranged, on-demand blob fetch — access scoping, the fallback ladder, client-side verification and prefetch
audit: none
---

The server-to-client half of the [](/design/transfer/), bound by its invariants ([](/design/transfer/#invariants)). Download fetches the smallest representation that serves the user's current intent. A client learns _what_ to fetch from the sync feed ([](/design/sync/)). Server: `capsule-server::serve` behind `GET /v1/blob/{hash}` ([](/reference/api/sync/)); client: `capsule-sdk::fetch`.

## Tiered, On-Demand Fetch

- **T1.** Each asset has a ladder of representations, cheapest first:

| Rung          | Fetched                                                     |
| ------------- | ----------------------------------------------------------- |
| **LQIP**      | Inside the metadata blob; present the moment metadata syncs |
| **Thumbnail** | When the asset scrolls into or near view                    |
| **Preview**   | When the asset is opened                                    |
| **Original**  | Only on explicit demand (full-fidelity view, export, share) |

- **T2.** The per-library synchronization scope ([](/design/sync/#synchronization-scope)) sets which tiers are fetched eagerly; anything above it is fetched lazily, and the original never speculatively.
- **T3.** The client looks up its cache by content hash before any request, so a representation shared between assets is fetched once.

### Render Ladder

- **L1.** What a client _shows_ follows the same ladder, extended with what is already on the device. The order is computed once, in Rust, and reaches every native app through the FFI; apps render the representation it names and keep no ladder of their own. The keyless web client shows what the sync feed and its share paths serve.
- **L2.** From least to most faithful:
  1. **LQIP** from the metadata blob, or its dominant colour when the LQIP cannot be decoded ([](/design/thumbnails/#lqip)).
  2. **Thumbnail**: the encoded tier, or, until it exists, an embedded preview ([](/design/thumbnails/#embedded-previews)) whose long edge reaches the Thumbnail tier's.
  3. **Preview**: the encoded tier, or, on the device holding the original until it holds an encoded Preview, an embedded preview that covers the surface showing it when the view opens. A view that later grows keeps the embedded preview rather than dropping a rung.
  4. **Original**, decoded.
- **L3.** A surface asks for the rung its intent needs (Thumbnail for the grid, Preview for the single-asset view) and at once shows the best rung held at or below it.
- **L4.** The view **upgrades in place** as a better rung arrives, generated on the device or fetched, and never shows a blank while it waits. It never downgrades a rung it has shown, except through the [](#fallback-ladder).

## Blob Access

`GET /v1/blob/{hash}` is **membership-scoped** (`capsule-server::serve::authority`):

- **B1.** An account may fetch blobs of assets filed under it and of every album whose current signed roster names it ([](/design/authorization/)).
- **B2.** A **former** member gets `403`; every other caller gets `404`, byte-identical to an unknown address. `403` is reserved for a caller the server knows once had access, because it confirms the address is referenced.
- **B3.** **Backup** blobs are owner-only; everyone else gets `404`, decided on the role before the roster is consulted.
- **B4.** The roster is a transport control over who is handed bytes, never a confidentiality control; removal is paired with an AMK epoch bump.
- **B5.** Share-link and drop paths serve from their own capabilities and answer `404` once withdrawn; they do not use membership.

### Trash

- **R1.** A `delete` moves an asset to trash, restorable by a `trash-restore` until the `retention_until` its signed record fixed ([](/design/organization/#retention-window)). Until then the asset's blobs serve as the live asset's did: its provenance records (including those the delete moved past), its live metadata blob, its original and its derivatives. A device that first sees the asset at its `delete` fetches them to adopt the asset from its create and restore it.
- **R2.** The window that serves the blobs is the window that admits the restore, judged on the server's clock, so no instant serves a blob of an asset whose restore it would refuse. A delete that signed no `retention_until` never closes its window, as it never makes the asset purgeable.
- **R3.** Past the window the asset's blobs are `410`; after the purge drops their references they are `404`, as an address nothing references.
- **R4.** The authority is decided first in every state. A stranger gets `404` and a former member `403` whether the asset is live, in trash or past its window, and a serving hold is `410` inside the window too.
- **R5. Trash is not a confidentiality boundary.** Until the window closes, every current member of the album can fetch a trashed asset's original and history, including a member who joined after the delete. Deleting hides an asset; it does not withdraw it from the people the album is shared with. To withdraw it from someone, remove them from the album, which bumps the album's epoch ([](/design/authorization/)). The user-facing description of delete says so.

## Awaiting-Original

- **O1.** An asset whose T0 tier has finalized but whose original has not ([](/design/transfer/upload/#upload-tiering-staged-uploads)) carries `original_held = false` on its feed entry. The state is **derived** from held blob roles, never stored.
- **O2.** Other devices list it immediately (LQIP, then T1 as it lands) with an "original still on device" badge.
- **O3.** Fetching its original returns the transient `409 error.blob.pending_upload`, distinct from `410`, **only** when the fetching account itself has an active upload session declaring those bytes; it expires with the session. A sharee or federated peer gets `404` and waits for `original_held` to flip.
- **O4.** GC and the index rebuild treat the missing original as expected state, not a dangling reference.

## Fallback Ladder

| #   | Failure                                                                                                                               | Client                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | **Transient**: network drop, `5xx` (a content-hash mismatch is V7)                                                                    | Retry with backoff, resuming via `Range`                                                                                                    |
| F2  | **`403`**: an authorization change, not data loss                                                                                     | Re-sync membership for the album, then degrade                                                                                              |
| F3  | **Permanent**: `410`, purged origin, unreachable federated home server ([](/design/federation/#robustness-against-connectivity-loss)) | Degrade to the best representation already held (preview → thumbnail → LQIP) and show a non-destructive "full resolution unavailable" state |
| F4  | **`409 error.blob.pending_upload`**                                                                                                   | Show the awaiting-original badge, never a failure; re-fetch when the feed flips                                                             |

- **F5.** A missing representation MUST NOT remove the asset's metadata or index entry, and MUST NOT thrash the fetch. The asset re-fetches automatically once the representation is reachable.

## Resumption and Verification

- **V1. Every fetch streams.** A blob is fetched as a sequence of bounded `Range` windows (at most 16 MiB each, smaller on an adverse link), with offsets counted from the first byte of the blob's header ([](/design/cryptography/encryption/#content-address)). Each response body is streamed into its destination (a partial file, or the decoder for a representation that is only displayed) through a fixed I/O buffer as it arrives.
- **V2.** No response is ever buffered whole, a fetch's memory is the I/O buffer whatever the window or blob size, and no fetch path requests an open-ended range into memory. A dropped connection costs at most the unwritten part of one window.
- **V3. Resume** is from the last persisted byte: the partial file's length after an fsync, never a separate counter that could run ahead of it. A download also resumes across a process restart.
- **V4.** Before extending a partial, the client re-checks the held prefix. A client holding the key verifies it chunk by chunk against the STREAM tags and truncates at the first chunk that fails, treating that chunk as corrupt at rest, as any ranged tag failure is until the whole blob is checked ([](/design/cryptography/encryption/#reading-a-blob)). A keyless holder relies on the final address check ([](/design/transfer/#failure-model)).
- **V5.** A download is written to a temporary file and appears under its final name only by an atomic rename after its content address verifies, so a partial or unverified file is never read as the blob.
- **V6.** A blob's address is its content and its `ETag`, so two ranges of one address can never splice two different objects.
- **V7.** The client recomputes the ciphertext content hash against the requested address. A mismatch discards the bytes and is retried once from the same server, then handled as _corrupt_ ([](/design/cryptography/encryption/#reading-a-blob)), except that bytes in an address disagreement ([](/design/cryptography/encryption/#reading-a-blob)) are kept.
- **V8.** The client then checks the header and decrypts, relying on STREAM's authentication tags to detect truncation, reordering or deletion. A blob that will not open is classified into exactly one state (corrupt, unsupported, key not held, wrong key, or sealed bad at source), each with its own action ([](/design/cryptography/encryption/#reading-a-blob)); a fetch never reports one undifferentiated failure.
- **V9.** A derivative sealed bad at source is discarded and **not** re-fetched; the client regenerates it from the original with a `derivative-replace` ([](/design/thumbnails/)).
- **V10. Decryption is one pass.** Where the client wants plaintext (opening an original, export, restore), it hashes the ciphertext and decrypts it in the same streaming read, writing plaintext to a temporary file that is renamed into place only after the final STREAM tag and the content address both verify. The ciphertext is not staged on disk and read a second time.
- **V11.** A restore interrupted mid-blob resumes by re-sealing the held plaintext prefix, which reproduces the ciphertext prefix exactly and so restores the hash state, or else starts the blob again.
- **V12.** A write that fails for lack of space keeps the partial and pauses the fetch's class rather than retrying it ([](/design/transfer/#failure-model)).
- **V13.** Discarding the only local copy of a _local-origin_ asset is gated by [](/design/transfer/durability/#verify-before-destroy). Re-fetchable server-origin blobs are always safe to drop.

## Prefetch and Frugality

- **P1.** Prefetch is bounded and predictive (thumbnails just beyond the viewport, the likely-next preview) and is cancelled when focus moves ([](#transfer-scheduler)).
- **P2.** What prefetch and every other fetch may do on a metered or constrained connection is the admission policy's ([](/design/networking/#admission-and-priority)).
- **P3.** Fetched-but-unpinned blobs are cache, evicted per [](/design/filesystem/client/#automatic-cache-management) and re-fetched on demand.

## Transfer Scheduler

- **S1.** One `TransferScheduler` per client process, in Rust core and shared by every app through the FFI, admits **every** blob transfer in both directions: fetches, upload sessions from every lane ([](/design/transfer/upload/#queueing-across-servers)) and delegated hand-offs. It decides order, deduplication and cancellation, and stamps each request with its class.
- **S2.** _Whether_ a class may send at all on the current path (allow, ask or deny; metering, power, heat) is decided per request by the admission layer at Spargen's transport seam ([](/design/networking/#admission-and-priority)). The priority class orders work and does not decide admission: a feed page or index-tier record in `sync` is admitted under that policy's own row. No scheduling or metering ever lives in the HTTP backend ([](/design/networking/#one-http-stack)).

**Priority classes**, highest first:

| Class                | What                                                            | Typical source                                                                                                |
| -------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `visible`            | A representation a surface is showing now                       | Grid cells and the open asset, from viewport hints                                                            |
| `near_view`          | A representation just outside the viewport, in scroll direction | Viewport hints' lookahead                                                                                     |
| `requested_original` | An original the user explicitly asked for                       | Full-fidelity view, export, share                                                                             |
| `prefetch`           | A predicted need                                                | The likely-next preview                                                                                       |
| `sync`               | Keeping devices converged                                       | Feed metadata, eager-scope fetches ([](/design/sync/#synchronization-scope)), index- and preview-tier uploads |
| `backup`             | Moving custody to the server                                    | Original uploads, backup artifacts, delegated hand-offs                                                       |

- **S3. Strict order for admission.** When a slot frees, the highest class with waiting work takes it. The lowest class the plan permits keeps one slot whenever it has work, so `backup` is slowed, never starved.
- **S4. One request per address.** A representation wanted by two classes is one transfer at the higher class; a lower-class request for it joins the transfer already admitted.
- **S5. Held content is skipped.** The scheduler checks the local cache by content hash when work is enqueued and again when it is dispatched, so nothing already on disk is fetched (the eager-scope planner does the same, `capsule-sdk::fetch`).
- **S6. Viewport hints.** Native code pushes a hint whenever a scrolling surface settles or a surface gains or loses focus: the surface, the assets visible in display order, the lookahead in scroll direction, and a hint generation. A newer hint replaces the older for its surface. Assets that leave the visible set drop to `near_view` or `prefetch`, and assets that leave the lookahead are dequeued.
- **S7. Cancel on focus change.** When a surface loses focus, its `visible` and `near_view` work that has not started is dropped, and work in flight is cancelled at once ([](/design/networking/#admission-and-priority) AD7). A later hint for the same asset resumes it from the persisted partial.
- **S8. Path changes win.** A new path generation pauses or cancels work, whatever its class, as [](/design/networking/#path-snapshot) specifies. A class the plan holds back stays queued in order and is not re-ranked.
- **S9. Disk floor.** The client keeps a free-space floor on the library's volume. Below it only `visible` runs, a cache sweep runs first, and every other class waits for space ([](/design/transfer/#failure-model)).
- **S10. Observable.** Queue depth per class, admissions, cancellations and the time from enqueue to first byte are emitted as typed progress events.
- **S11.** The scheduler is policy and holds no durable state: every queue it orders is rebuilt from the local index and server truth, so dropping it loses no work.

## Validation

- **Y1. Scheduler order (unit).** With every class waiting, admissions follow the class order; the lowest permitted class still gets its one slot; one address wanted by two classes is one transfer.
- **Y2. Viewport and focus (unit).** A newer hint re-ranks and dequeues; a focus loss drops unstarted work and cancels in-flight work at once; a later hint resumes from the partial.
- **Y3. Bounded memory (unit).** A multi-gigabyte fetch through a mock source never holds more than the I/O buffer.
- **Y4. Torn partial (unit).** A partial with a corrupted tail chunk is truncated at that chunk on resume with the key, and discarded at the address check without it.
- **Y5. Disk full (unit).** A sink that fails with no space keeps the partial, pauses the class and evicts only reclaimable cache.
- **Y6. Single-pass open (unit).** Plaintext lands only after the last tag and the address verify; a mismatch leaves nothing under the final name.
