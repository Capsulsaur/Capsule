---
title: Image Latency
description: The time budget from a visible cell to drawn pixels, the rungs that serve it, and the viewport contract that drives it
maturity: tentative
audit: none
---

How fast pixels reach a surface and what may be shown on the way. **Where it lives:** planning, priority and verification in `capsule-sdk`, beside `capsule-sdk::fetch`; encoding in `capsule-core::media`; drawing in the apps. **Public surface:** the FFI below and one optional signed field. **Status: Planned.** Built today: the render-ladder decision and whole-blob fetch (`capsule-sdk::fetch`), and a per-chunk decrypt that no production path calls.

**Defers to:** [](/design/transfer/download/#render-ladder) (what is shown), [](/design/transfer/download/#transfer-scheduler) (classes), [](/design/thumbnails/) (formats, LQIP), [](/design/cryptography/encryption/#reading-a-blob) (states), [](/design/networking/#admission-and-priority), [](/development/performance/) (measurement). Issues [#1387](https://github.com/Capsulsaurus/Capsule/issues/1387), [#1388](https://github.com/Capsulsaurus/Capsule/issues/1388), [#1395](https://github.com/Capsulsaurus/Capsule/issues/1395).

## Budget

Goals, all **to measure**; p95, on the device the run names, rung held by the server. RTT is the path's own.

| Stage                         | Grid thumbnail | Viewer preview, first cut | Viewer preview, full | Zoom                   |
| ----------------------------- | -------------- | ------------------------- | -------------------- | ---------------------- |
| Input to FFI hint             | 1 ms           | 1 ms                      | —                    | 1 ms                   |
| LQIP or held rung drawn       | 1 frame        | 1 frame                   | —                    | 1 frame (held preview) |
| First byte, if fetched        | RTT + 30 ms    | RTT + 30 ms               | —                    | RTT + 30 ms            |
| Body, at 20 Mbit/s            | 8 ms (20 KB)   | 40 ms (100 KB)            | 400 ms (1 MB)        | rung size              |
| Address or cut check, decrypt | 1 ms           | 2 ms                      | 5 ms                 | 10 ms                  |
| Decode                        | 8 ms           | 30 ms                     | 80 ms                | 150 ms                 |
| Draw                          | 1 frame        | 1 frame                   | 1 frame              | 1 frame                |
| **Held: total**               | **30 ms**      | **60 ms**                 | **120 ms**           | **200 ms**             |
| **Fetched, 50 ms RTT: total** | **120 ms**     | **180 ms**                | **600 ms**           | to measure             |

## Ladder

| Term          | Is                                                        | Shown                                     | Stored as                          |
| ------------- | --------------------------------------------------------- | ----------------------------------------- | ---------------------------------- |
| **LQIP**      | A 32-byte placeholder ([](/design/thumbnails/#lqip))      | At once, in any cell, before any fetch    | A field of the metadata            |
| **Thumbnail** | A small image of one asset, for a **cell** among others   | Grids, filmstrips, pickers, map pins      | Its own blob, always fetched whole |
| **Preview**   | A screen-sized image of one asset, for the **open photo** | The viewer, and the first step of zooming | Its own blob, fetched on opening   |
| **Original**  | The captured file                                         | Zoom past the preview, export             | Its own blob                       |

- **L1.** A grid MUST NOT fetch a Preview to fill a cell, and a Preview is never called a thumbnail.
- **L2.** No Thumbnail has a long edge under 200 px: the LQIP serves anything smaller, without a fetch.

Rungs are derived from what is drawn, as _cell px = points × scale_, long edge = short edge × aspect for an aspect-fill crop (4:3 assumed). Surfaces below are assumptions, **to measure**.

| Surface (assumed)     | Cell              | Pixels drawn | Long edge needed |
| --------------------- | ----------------- | ------------ | ---------------- |
| Phone grid, 5 columns | 79 pt @3x         | 237          | 316              |
| Phone grid, 3 columns | 133 pt @3x        | 399          | 532              |
| Mac grid, large tile  | 240 pt @2x        | 480          | 640              |
| Phone viewer          | 402 × 874 pt @3x  | 1206 × 2622  | 2622             |
| Mac or iPad viewer    | 1512 × 982 pt @2x | 3024 × 1964  | 3024             |
| tvOS, web viewer      | 4K                | 3840 × 2160  | 3840             |

| Rung          | Long edge (proposed) | Format                                    | Serves                        | Today             |
| ------------- | -------------------- | ----------------------------------------- | ----------------------------- | ----------------- |
| LQIP          | —                    | In metadata                               | First frame                   | Built             |
| Thumbnail 320 | 320                  | AVIF, whole blob                          | Dense grids, overview         | 256 px            |
| Thumbnail 640 | 640                  | AVIF, whole blob                          | 3-column and large tiles      | Absent            |
| Preview       | 3072                 | JXL, progressive; AVIF for no JXL decoder | Viewer, first zoom step       | Source resolution |
| Original      | Source               | As captured                               | Zoom past the preview, export | Built             |

- Today's 256 px rung is below every assumed grid above. A rung that #1395 does not show winning is dropped.
- **Thumbnails are the smallest that pass a fixed quality floor** (to measure), target one STREAM chunk: 65,520 plaintext bytes. They are always fetched whole and address-checked before decode, so they need no cuts.

## Progressive Preview

JXL previews are encoded with a 1:8 DC frame, then passes in quality order ([libjxl](https://github.com/libjxl/libjxl/blob/main/lib/include/jxl/encode.h): `PROGRESSIVE_DC`, `PROGRESSIVE_AC`, `QPROGRESSIVE_AC`). A decoder can flush a consistent image at each step ([`JxlDecoderFlushImage`](https://github.com/libjxl/libjxl/blob/main/lib/include/jxl/decode.h)).

### May a Prefix Be Rendered?

| Check passed                     | Proves                                                        | Does not prove                                                                                                          |
| -------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| STREAM tag of a chunk            | Someone holding the file key sealed this chunk, at this index | That the **signer** did: a read-only member colluding with the server can seal other bytes under the same key and nonce |
| Content address                  | These are the signed bytes                                    | Available only at the end                                                                                               |
| **Signed cut digest** (proposed) | The prefix is the signed bytes                                | Anything past the cut                                                                                                   |

> A prefix MUST NOT reach a decoder on STREAM tags alone. Adopting this amends [](/design/transfer/download/#resumption-and-verification), which streams a body into a decoder, and the ranged-read classification of [](/design/cryptography/encryption/).

**Cuts.** `DerivativeManifest` gains an optional signed `cuts`: at most 4 entries of `(end_offset, sha256)`, where the digest is SHA-256 of blob bytes `[0, end_offset)`. The producer snapshots its running hash, so a cut costs no second pass. `end_offset` is the end of a whole STREAM chunk, strictly increasing, and less than the blob size.

| Step | Reader does                                                                                                                                                                                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | Verify the manifest and its signatures before any fetch                                                                                                                                           |
| 2    | Fetch `[0, cut 0)`; compare the running digest with the signed value                                                                                                                              |
| 3    | Mismatch: feed the decoder nothing and fetch the whole blob once. If its address verifies, the manifest's cuts are _sealed bad at source_ and are ignored from then on; otherwise it is _corrupt_ |
| 4    | Match: check header and commitment, decrypt, feed, flush, draw as **provisional**                                                                                                                 |
| 5    | Repeat per cut on one running hash                                                                                                                                                                |
| 6    | At the end compare the content address. Only now cache as complete, mark verified and drop "provisional"                                                                                          |
| 7    | Address mismatch after good cuts: keep the last cut's image, discard the tail and re-fetch once from that cut; a second mismatch is _corrupt_                                                     |

- Because a matched cut proves the bytes, a failed tag inside it is _sealed bad at source_ without a whole-blob read.
- A provisional image is display only: never exported, shared, edited, indexed, thumbnailed, or counted as held by the release gate.
- No `cuts`: the whole blob is verified first. The field is additive only once derivative manifests preserve unknown keys, which they do not today, so it lands with [](/design/core/media/derivative-versions/) before the [](/design/foundations/version-registry/#the-freeze).
- A prefix is decoded under [](/design/clients/#sandboxed-decoder).

## Range Planning

| Want               | Request                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| Thumbnail          | Whole blob, one request                                                                                 |
| Preview, opening   | `[0, cut 0)`, then one request to the end; the body is consumed cut by cut                              |
| Preview, near view | `[0, cut 0)` only                                                                                       |
| Zoom               | The smallest rung whose pixels cover the visible region at device scale; else the original, if admitted |

Mid-file ranges (STREAM random access) are **never** rendered: no signed digest covers them. They serve only resume repair.

## Viewport Contract

Rust owns priority, cancellation and decode admission. Native code reports facts and draws. Proposed signatures:

```rust
#[uniffi::export]
impl FfiImageScheduler {
    /// Never blocks; callable every frame.
    fn set_viewport(&self, v: FfiViewport);
    fn set_focus(&self, surface: u64, asset: Option<FfiAssetId>, zoom: f32);
    fn close_surface(&self, surface: u64);
    fn cancel(&self, ticket: u64);
    fn next(&self, surface: u64, after_seq: u64) -> Vec<FfiFrameReady>;
    /// Polled by a running decode between passes and rows.
    fn is_cancelled(&self, ticket: u64) -> bool;
    fn decode_started(&self, ticket: u64);
    fn decode_finished(&self, ticket: u64, outcome: FfiDecodeOutcome);
}

struct FfiViewport {
    surface: u64,
    generation: u64,               // strictly increasing per surface
    visible: Vec<FfiAssetId>,      // display order
    lookahead: Vec<FfiAssetId>,    // in scroll direction
    cell_px: FfiPixelSize,
    velocity_cells_per_s: f32,     // signed; 0 = settled
}

struct FfiFrameReady {
    ticket: u64,
    generation: u64,
    asset: FfiAssetId,
    rung: FfiRepresentation,
    cut: Option<u8>,               // None = complete
    provisional: bool,
    source: FfiImageSource,        // file, or bounded in-memory plaintext
}

#[uniffi::export(with_foreign)]
trait FfiFrameListener { fn wake(&self, surface: u64); } // no data; any thread
```

| Rule           | Contract                                                                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Staleness      | A lower `generation` is ignored; a frame for an old one is dropped by the UI                                                                  |
| Fling          | Above a velocity threshold (to measure) only held rungs are drawn; new fetches wait                                                           |
| Reprioritise   | A queued fetch moves class in place; a running one keeps its bytes                                                                            |
| Cancel, fetch  | Body dropped at the next read; the verified partial is kept                                                                                   |
| Cancel, decode | Cooperative: polled between passes. A decode that cannot poll runs to its end and its result is cached, not drawn. Queued decodes never start |
| Decode slots   | Bounded by cores and thermal state; `visible` first; one decode per `(address, size)`                                                         |
| Memory         | A byte budget over undrawn frames; over it, decode admission stops                                                                            |

## Failure

| Event                | Shown                         | Action                                                   |
| -------------------- | ----------------------------- | -------------------------------------------------------- |
| Decoder has no JXL   | AVIF delivery rung            | As [](/design/thumbnails/#thumbnail-and-preview-formats) |
| Decoder cannot flush | LQIP or thumbnail until whole | Cuts are skipped                                         |

## Validation

- **Cut check (unit).** A prefix altered by a key holder (valid tags) never reaches the decoder; each cut boundary ±1 byte.
- **Scheduler (unit).** Simulated clock: fling, settle, reverse and focus traces give exact admission and cancel sequences.
- **Decode cancel (unit).** A cancelled ticket starts no decode and draws no frame.
- **Rendering (fuzz).** Truncated JXL at every cut and at random lengths.

## Open Decisions

1. Decided: `cuts` is reserved in the manifest before the format freeze, and nothing is drawn progressively without it.
2. Rung sizes, and whether Thumbnail 640 earns its bytes ([#1395](https://github.com/Capsulsaurus/Capsule/issues/1395)).
3. Whether Rawshift exposes flush and poll; without flush, cuts give nothing.
