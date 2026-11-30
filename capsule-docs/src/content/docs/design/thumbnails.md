---
title: Thumbnails and Previews
description: Format inventory, LQIP scheme, and derivative provenance for photo and video derivatives
audit: none
---

This page is the single source of truth for the LQIP scheme and the derivative formats; other docs link here rather than restate them.

## Media Is Rawshift's

- **M1.** Rawshift owns decoding, RAW development, video, resizing, colour management, EXIF/XMP/ICC extraction, derivative generation and hardware-accelerated encode and decode. Capsule consumes them through `capsule-core::media` and implements none of them itself. The [](#lqip) is the exception.
- **M2.** Capsule embraces every format and capability its pinned Rawshift release supports. A gap is fixed upstream, not worked around in Capsule.
- **M3.** `capsule-core::media` is a thin adapter that owns only the pixel budget and decoder sandbox (`catch_unwind`), the tier table ([](#thumbnail-and-preview-formats)), metadata stripping before encryption, and derivative signing ([](#derivative-provenance)). Its tests are lean integration tests over a fixture corpus (one file per supported format and per known-hostile shape), not re-tests of Rawshift.
- **M4.** The server stores only opaque ciphertext.
- **M5. Every file is kept, whatever Rawshift supports.** An original in a format no codec in the build handles, video included, is still imported, encrypted, uploaded, verified and restorable byte for byte. Only its derivatives are absent, recorded as deferred and generated when a later build can. Format support governs previews, never whether Capsule will hold the file.
- **M6.** Code that duplicates Rawshift is deleted once the Rawshift revision it waits for is pinned: Capsule's own format sniffing, the TIFF/RAW IFD pre-walk, EXIF parsing through `kamadak-exif`, and the integer resize.

## Thumbnail and Preview Formats

- **F1.** The table is a contract: a receiver, including a federated peer, MUST reject a `thumbnail` or `preview` manifest whose `format` is not listed here. The `original` sentinel (F3) is local, so a receiver rejects it too.

| Tier                            | Photo format                   | Video format                    | Notes                                      |
| ------------------------------- | ------------------------------ | ------------------------------- | ------------------------------------------ |
| **Thumbnail** (grid)            | JXL master; AVIF→WebP delivery | First-frame JXL/AVIF still      | q=50, 4:2:0, ~256 px long edge             |
| **Preview** (single-asset view) | JXL master; AVIF→WebP delivery | H.264 baseline, capped to 1080p | Stills q=70; H.264 CRF 23, 30 fps cap, AAC |

- **F2.** **JXL is the primary** still codec (the master derivative). Every still tier is also delivered as **AVIF**, with **WebP** as last resort, so a client without a JXL decoder still renders. There is no JPEG fallback.
- **F3.** If an original is no larger than a tier's long edge, that tier references the original: its local manifest carries the sentinel `format = "original"`, distinct from a missing derivative (rebuildable from the original).
- **F4.** The table is not an inventory: what a build generates today is under [](#known-gaps).
- **F5. Video `format` values** (names proposed). They join the closed set, with a later `protocol_version` ([](/design/threat-model/schema-rules/#closed-enums)), before any build writes one:

| Value                              | Names                                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------------------------- |
| `video/mp4`                        | The H.264 preview                                                                         |
| `video/iso.segment`                | One fragmented-MP4 segment of a rendition, listed in its index, never in its own manifest |
| `application/vnd.capsule.segments` | A rendition's segment index ([](#seekable-video-renditions))                              |

:::note[JXL-primary is provisional]
Pending validation of decoder coverage and quality-per-byte in the [image-delivery-format demo](https://github.com/justin13888/image-delivery-format-demo). If it fails, the primary reverts to AVIF, a one-row edit here.
:::

### Decode and Encode Limits

- **B1.** Capsule pre-walks RAW IFD chains before handing them to the RAW reader, and bounds:

| What                                                                   | Bound                        |
| ---------------------------------------------------------------------- | ---------------------------- |
| Value sizes                                                            | Bounded                      |
| Nesting depth                                                          | ≤ 16                         |
| Directories, values, strips and tiles a file states                    | Twice the file's length each |
| SubIFD pointers followed                                               | ≤ 256                        |
| DNG black-level pattern                                                | ≤ 8 a side                   |
| DNG bad-pixel lists                                                    | Bounded                      |
| DNG stated image and tile sizes                                        | Bounded                      |
| DNG pixels of every image IFD the eager reader decodes, taken together | Bounded                      |
| DNG `SamplesPerPixel`                                                  | ≤ 4                          |
| DNG lossless-JPEG chunk's own header size, each                        | Bounded                      |

- **B2.** The DNG bounds apply to any file whose IFD0 states `DNGVersion`, whatever its extension, because the reader opens every such file as a DNG ([visualcommons/rawshift#83](https://github.com/visualcommons/rawshift/issues/83)).
- **B3.** A Deflate DNG is deferred, because the reader inflates it with no output bound ([visualcommons/rawshift#82](https://github.com/visualcommons/rawshift/issues/82)).
- **B4.** Rawshift decodes an AVIF's AV1 codestream only through a hardware decoder (VAAPI on Linux today, AV1 Profile 0 only, not 4:4:4 Profile 1). On a host without one, or whose decoder refuses the codestream's profile, an AVIF is deferred. Its header size is checked before decode and its decoded frame after it, not its coded frame. Both the hardware-only decode and the unchecked coded frame are gaps, filed upstream ([visualcommons/rawshift#78](https://github.com/visualcommons/rawshift/issues/78), [#79](https://github.com/visualcommons/rawshift/issues/79)).
- **B5.** **HEIC is refused by decision**: libheif and libde265 are LGPL-3.0 ([](/design/licensing/)).
- **B6.** Nothing is silent. An absent codec is `media::MediaError::UnsupportedFormat`. An unencodable `(tier, format)` pair is recorded as deferred and counted in the import summary while the asset's other derivatives still ship.

### Video Previews

Video derivatives (first-frame still, H.264 preview) are the planned `capsule-core::media::video` half of the media module.

- **V1.** They are signed through the same `DerivativeManifest` path ([](#derivative-provenance)) as stills.
- **V2.** They come from `rawshift-video`, never from a codec Capsule links itself. Encode goes through hardware codecs behind Rawshift's `VideoEncoder` seam. FFmpeg is excluded from every build ([](/design/licensing/#the-video-transcoder-seam)).
- **V3.** The extracted first frame becomes a `DecodedImage`, so the thumbnail tier, the pixel budget and the LQIP are the still path's, unchanged.
- **V4.** Until `rawshift-video` ships, a video sniffs to no still format and its import reports `DeferredNoCodec`, never a missing asset. The original is stored, signed and verified like any other file.

### Seekable Video Renditions

A **rendition** makes video playback and seeking fetch only what is shown, without the server ever seeing a frame.

- **R1. Shape.** The client transcodes the video to fragmented MP4 at the preview resolution and cuts it at keyframes into segments of about 4 seconds. Each segment is sealed as its own blob, and a **segment index** (each segment's start time, duration and content address) is sealed as one more.
- **R2.** The index is the rendition's entry point and is named by a `preview`-role `DerivativeManifest` ([](#derivative-provenance)).
- **R3. Playback.** The player fetches the index, then the segments around the playhead. A seek fetches the segment that holds the target time and its successor, never the original.
- **R4. Producer.** The uploading device, or any later device with the album's write tier, produces the rendition under V2. Recent short clips get one automatically at import; others on first play or on request.
- **R5.** A rendition is a derivative: counted in quota like one ([](/design/quota/#accounting-model)), may be dropped and rebuilt, and never replaces the original.
- **R6. What the server learns.** Segment count and sizes, which reveal a video's length and rough bitrate. Its length is already implied by the original's size.

### Embedded Previews

An embedded preview is the camera-rendered JPEG in a RAW file that Rawshift extracts without developing the image (`RawFile::thumbnail()`), for every RAW format the build decodes. It is whichever JPEG the format designates, not always the largest in the file, and its size decides which rung it can fill.

- **E1.** It is read from the original on the device that holds it and is never uploaded, signed or listed as a tier. It is not a `DerivativeManifest.format`, so F2's no-JPEG rule for delivered tiers is unaffected. Other devices get the encoded tiers.
- **E2.** On the render ladder ([](/design/transfer/download/#render-ladder)) it fills each rung it is large enough for until that rung's encoded tier exists. It fills Thumbnail when its long edge reaches the Thumbnail tier's. It fills Preview when it covers the surface showing it in device pixels; the Preview tier is kept at source resolution.
- **E3.** Import still generates the derivatives. An encoded Preview replaces the embedded one once available.
- **E4.** It goes through the same pixel budget and sandbox as every other input. One that is absent or does not decode leaves the rung to the next source.

## LQIP

- **L1.** Capsule imports Chromahash directly, never through Rawshift; the version is pinned in `capsule-core/Cargo.toml`. ThumbHash is retired (ADR-0003).
- **L2.** The chromahash, its format version and a `dominant_color` fallback form the `lqip` sidecar field ([](/design/metadata/#sidecar-schema-v1)) inside the encrypted metadata blob ([](/design/cryptography/encryption/#metadata-encryption)). The placeholder arrives with metadata sync, before any thumbnail, and never reaches the server.
- **L3.** A decoder that does not recognise the format version, or bytes `from_bytes` rejects, MUST fall back to the solid `dominant_color` fill.
- **L4.** Changing the encoding requires a new format version: `lqip` is signed, and byte length alone cannot discriminate encodings.

### Encoding Tier

- **L5.** Always Chromahash's `DEFAULT_TIER`, **exactly 32 bytes**, never varied per asset.
- **L6.** Rendering uses `decode_capped` at the painted box size; the fill uses `average_color()`.

### Where LQIP Lives

- **L7.** The LQIP is computed in `capsule-core::lqip`, not in the native-only `capsule-core::media`: the import pipeline, the uniffi FFI and the browser (via `capsule-wasm`) share one implementation.

## Derivative Provenance

[](/design/cryptography/provenance/#derivative-provenance) and [](/design/authorization/#the-closed-action-set) own the manifest structure and the `derivative-add` / `derivative-replace` actions. This page owns only the `format` values, checked under the closed-enum rule ([](/design/threat-model/schema-rules/#schema-evolution-and-field-grammar)).

- **D1.** Derivatives are regenerable but not unowned: adding or replacing one is a signed lifecycle action, so a client cannot silently swap a thumbnail.
- **D2.** A receiver MUST NOT schedule regeneration for a tier the sidecar's `dimensions` show the original already satisfies; the `original` sentinel is local, never shipped, and rejected from any peer or server.
- **D3.** A derivative whose manifest fails verification is quarantined and never applied, and the derivative it would displace is kept ([](/design/cryptography/provenance/#derivative-provenance)). One whose blob is sealed bad at source is discarded and regenerated from the original, appending a new `derivative-replace` record.

## Known Gaps

- `DerivativeFormat` (`capsule-core/src/derivative_format.rs`) lists none of the F5 values.
- A push ships the `original` sentinel's manifest (`capsule-library/src/lifecycle/upload.rs`), the server's upload gate admits it (`capsule-server/src/upload/envelope.rs`) and the SDK acts on it (`capsule-sdk/src/fetch.rs`), where D2 keeps it local.
- Seekable video renditions are not implemented; they wait on `capsule-core::media::video`.
- What each build generates. Native encoders sit behind the opt-in `media-linked-codecs` feature (CLI only); the mobile FFI and cross targets stay pure Rust ([#1464](https://github.com/Capsulsaurus/Capsule/issues/1464)).

| Build                       | Thumbnail               | Preview          | Missing                                                                  |
| --------------------------- | ----------------------- | ---------------- | ------------------------------------------------------------------------ |
| `media-linked-codecs` (CLI) | JXL (lossy q=50) + AVIF | JXL + AVIF, q=70 | WebP (not enabled)                                                       |
| `media` only (FFI, cross)   | AVIF (q=50)             | none             | JXL (its only encoder, libjxl, is native code), WebP                     |
| Either                      | —                       | —                | All video derivatives (`rawshift-video` is an unimplemented placeholder) |

- Decode covers JPEG, PNG, JXL, TIFF, GIF, ARW and DNG in every build, plus AVIF under `media-avif-decode` (the CLI). WebP, other RAW families, and AVIF without the feature are recognised and refused.
- Rawshift is pinned to a commit of its git `master`, not a crates.io release, because its gamut codecs are unreleased. Keep bumping that pin, and return to a crates.io release once Rawshift is stable.

## Validation

- **T1. Format detection / closed enum (unit).** Each table row is identified correctly; malformed AVIF and `format = "image/future-codec"` are rejected.
- **T2. Delivery fallback (unit).** No JXL decoder → AVIF; no AVIF → WebP.
- **T3. LQIP (unit).** Payload is 32 bytes; `decode_capped` honours the bound; unknown version or invalid bytes → `dominant_color`.
- **T4. Manifest verification (smoke).** A derivative whose manifest fails is quarantined; one sealed bad at source is discarded, regenerated, and a `derivative-replace` record appended.
- **T5. Original fallback (unit).** A small original yields `format = "original"`, not a redundant derivative.

The end-to-end case is in the [E2E case index](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-e2e/src/lib.rs).
