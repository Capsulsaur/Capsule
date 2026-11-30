---
title: Inspection Tools
description: The image inspection standard, with exact inputs, formulas, default thresholds, display rules and tests for every client
maturity: tentative
audit: none
---

Every tool measures the same pixels with the same Rust code, so two clients never disagree about a photo. None of it is built.

| Question       | Answer                                                                                                                                                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where it lives | A pure, unconditional inspection module in `capsule-core` (planned), so the FFI and `capsule-wasm` share it; clients draw only                                                                                                   |
| Public surface | `inspect(frame, region, tool, params) -> result`: counts, masks or tiles, never drawn pixels (planned)                                                                                                                           |
| Defers to      | Rungs [](/design/transfer/download/#render-ladder), decode and colour conversion [](/design/thumbnails/#media-is-rawshifts), capture facts [](/design/metadata/#capture-settings), devices [](/design/apps/shared/client-floor/) |
| Validated by   | [](#validation)                                                                                                                                                                                                                  |

## Frame

| Rule        | Contract                                                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Source      | The **original**, decoded, when held. Otherwise the best held rung. LQIP and the thumbnail are never measured.                               |
| RAW         | The default Rawshift development. Results describe the rendering, not sensor data, and say so.                                               |
| Edits       | The recipe is applied ([](/design/metadata/#edit-recipe)); a switch measures the unedited frame.                                             |
| Buffer      | RGB, `u16` per channel, upright. 8-bit input expands by `v * 257`.                                                                           |
| Conversion  | Source profile to linear, matrix to the target primaries, encode with the target transfer. An unknown profile is treated as sRGB and marked. |
| Target      | sRGB by default; Display P3 selectable. Both use the sRGB transfer function ([CSS Color 4](https://www.w3.org/TR/css-color-4/)).             |
| Never       | The display buffer, the screen profile or a screen-resolution scale.                                                                         |
| Arithmetic  | Integer or fixed point after conversion, with committed tables for transfer functions. No platform `pow`.                                    |
| Determinism | The same decoded frame and parameters give the same bytes on every target.                                                                   |

**Full or preview.** A result is marked _preview_ unless it came from the original. Tools marked **full only** below refuse a preview and offer the fetch, which is admitted like any original ([](/design/networking/#admission-and-priority)).

**Luma.** `Y' = (r*R' + g*G' + b*B' + 32768) >> 16` on encoded values.

| Target primaries | r     | g     | b    | Source                                                                           |
| ---------------- | ----- | ----- | ---- | -------------------------------------------------------------------------------- |
| sRGB             | 13933 | 46871 | 4732 | [ITU-R BT.709](https://www.itu.int/rec/R-REC-BT.709)                             |
| Display P3       | 15006 | 45334 | 5196 | Y row of the P3 to XYZ matrix, [CSS Color 4](https://www.w3.org/TR/css-color-4/) |
| BT.2100 (HDR)    | 17216 | 44434 | 3886 | [ITU-R BT.2100](https://www.itu.int/rec/R-REC-BT.2100)                           |

Weights are rounded to 16 bits and sum to 65536. `v8 = v >> 8`.

## Tools

| Tool             | Input            | Algorithm                                                                                     | Defaults                                                          | Display                                          | Interaction                                     |
| ---------------- | ---------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------- |
| Histogram        | Preview or full  | 256 bins per R', G', B', Y': `bin[v8] += 1`                                                   | Whole frame, linear height, scaled to the largest bin of 1 to 254 | Four series, separable; end bins drawn apart     | Channel toggle, log height, region, bin readout |
| Clipping         | Preview or full  | High: any channel `v8 >= H`. Low: all channels `v8 <= L`. Counted per channel                 | H = 255, L = 0; warning band 253 and 2                            | Mask with a percentage                           | Toggle high, low, warning                       |
| Zebra            | As clipping      | Stripe where `(((x + y) / 8) & 1) == 0` in screen pixels, over Y' in a band                   | 95% to 100% of 255                                                | Static diagonal stripes                          | Set band                                        |
| Focus peaking    | Full only        | 3×3 Sobel on Y' `v8`: `E = abs(Gx) + abs(Gy)`; mark `E >= T`                                  | `T = max(96, 95th percentile of E)`                               | Edge mask                                        | Sensitivity 90th, 95th, 98th percentile         |
| Focus map        | Full only        | `ML = abs(2I-l-r) + abs(2I-u-d)` on Y' `v8`; tile score = sum of `ML >= 10`, over tile pixels | 64 px tiles                                                       | Tiles scaled to the frame's 99th-percentile tile | Tap a tile to open the loupe                    |
| Loupe            | Full only at 1:1 | Crop; one image pixel to N×N device pixels, nearest neighbour                                 | 1:1; 2:1 and 4:1 steps                                            | Inset or full view                               | Move, step one pixel, read R, G, B, Y'          |
| AF points        | Metadata         | Recorded areas mapped through orientation and crop                                            | Show used; others on request                                      | Outlines. "Not recorded" when absent             | Jump loupe to a point                           |
| False colour     | Preview or full  | Band Y' as a percentage of 255                                                                | 0–2, 3–10, 11–40, 41–48, 49–70, 71–90, 91–97, 98–100              | Eight colours with a legend and percentages      | Read a band's share                             |
| Compare          | Equal rungs      | One transform in normalised image coordinates; scale is set by the smallest long edge         | 2 assets; up to 4                                                 | Panes with a mark when rungs differ              | Sync zoom and pan, offset one pane, reset       |
| Gamut warning    | Preview or full  | Convert to linear target without clamping; mark any channel `< -1/1024` or `> 1 + 1/1024`     | Target sRGB                                                       | Mask with a percentage                           | Switch target                                   |
| Channel view     | Preview or full  | Draw one of R', G', B', Y' as grey                                                            | Y'                                                                | Grey image, channel named                        | Cycle                                           |
| Metadata overlay | Info projection  | None: rows of [](/design/clients/#asset-info-page)                                            | Time, aperture, shutter, ISO, focal length                        | Text on a scrim                                  | Choose rows                                     |
| Waveform         | Preview or full  | For each of 512 columns, 256 bins of Y'                                                       | Off                                                               | Density plot                                     | Region                                          |
| Vectorscope      | Preview or full  | `Cb`, `Cr` from `B'-Y'`, `R'-Y'`, binned 256×256                                              | Off                                                               | Density plot with neutral centre                 | Region                                          |

- The focus map compares regions of one frame. It is never a quality score, and frames of different size or noise are never ranked by it.
- The clipping mask measures the rendered frame, so a clipped RAW rendering does not prove that sensor data is lost.
- AF areas come from maker notes, which neither the sidecar nor the extractor carries. They wait on Rawshift.
- Waveform and vectorscope are justified for graded video and tethered work. They are later, on macOS and tablets.

The modified Laplacian follows [Nayar and Nakagawa, 1994](https://doi.org/10.1109/34.308479).

## HDR

| Source             | Measured by default                | On request                                                                                            |
| ------------------ | ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| SDR                | The frame                          | None                                                                                                  |
| Base with gain map | The SDR base                       | The HDR rendition at the map's full headroom ([ISO 21496-1](https://www.iso.org/standard/86775.html)) |
| PQ                 | PQ code values, BT.2100 primaries  | SDR base, if one exists                                                                               |
| HLG                | HLG code values, BT.2100 primaries | SDR base, if one exists                                                                               |

- HDR axes are labelled in cd/m² for PQ and in percent signal for HLG, with a marker at HDR reference white, 203 cd/m², 58% PQ or 75% HLG ([ITU-R BT.2408](https://www.itu.int/pub/R-REP-BT.2408)).
- HDR clipping means the code maximum, never the screen's peak.
- A result always names its rendition. The measurement is the same on an SDR screen.
- The 8-bit zebra and false-colour defaults apply to SDR only. HDR bands are open ([](#open-decisions)).

## Accessibility

- No mask relies on colour alone: high clipping, low clipping and gamut use different patterns.
- Every mask and plot has a text equivalent: percentage per class, histogram percentiles 1, 50 and 99, and the sharpest tile's position.
- Every gesture has a named action and a keyboard path. Toggles are announced.
- Nothing flashes. Stripes never animate.
- The loupe honours text scaling for readouts, never for pixels.

## Budgets

All **to measure**, on whatever device is at hand: none is a claim, and no minimum hardware is set ([](/design/apps/shared/client-floor/)).

| Work                                           | Target                                             | Status     |
| ---------------------------------------------- | -------------------------------------------------- | ---------- |
| Toggle to visible response                     | Frame bound of [](/design/clients/#responsiveness) | To measure |
| Histogram and masks, 12 MP, warm decoded frame | To measure                                         | To measure |
| Focus map, 24 MP                               | To measure                                         | To measure |
| Synced pan, two panes                          | No missed frames from inspection                   | To measure |
| Extra peak memory                              | Bounded by one decoded frame plus one mask         | To measure |

Work runs off the main thread, in rows, and cancels when the asset changes. A pending result is shown as pending and never as zero.

## Platform Subset

| Tool                                   | CLI              | macOS | iPadOS, Android tablet | iPhone, Android phone | Web                 | tvOS |
| -------------------------------------- | ---------------- | ----- | ---------------------- | --------------------- | ------------------- | ---- |
| Histogram, clipping, gamut             | `--json` numbers | Full  | Full                   | Full                  | Histogram, clipping | None |
| Zebra, peaking, false colour, channels | None             | Full  | Full                   | Full                  | None                | None |
| Focus map                              | `--json` tiles   | Full  | Full                   | Full                  | None                | None |
| Loupe                                  | None             | Full  | Full                   | Full                  | View only           | None |
| Compare                                | None             | 4     | 4                      | 2                     | None                | None |
| AF points, overlay                     | `--json` rows    | Full  | Full                   | Full                  | Overlay             | None |
| Waveform, vectorscope                  | `--json` bins    | Later | Later                  | None                  | None                | None |

## Known Gaps

- `capsule-core::media::DecodedImage` holds 8-bit RGBA and no HDR rendition, so the `u16` frame needs a decode change upstream first ([#1462](https://github.com/Capsulsaurus/Capsule/issues/1462)).
- `capsule-core::media` is native-only, so the web needs a decoded frame from its own sandbox ([#1463](https://github.com/Capsulsaurus/Capsule/issues/1463)).
- A preview rung does not exist in the app FFI build ([](/design/thumbnails/#thumbnail-and-preview-formats)) ([#1464](https://github.com/Capsulsaurus/Capsule/issues/1464)).

## Validation

- **Golden vectors (unit).** Committed synthetic frames: ramps, single clipped channel, step edge, blur series, out-of-gamut patch, PQ ramp. Each has the exact expected bytes per tool.
- **Cross-target (unit).** The same vectors pass on Linux, macOS, iOS, Android and wasm.
- **Conversion (unit).** Known patches convert within one `u16` code of reference, and one fixture per profile kind is pinned.
- **Properties (unit).** Histogram bins sum to the pixel count; masks are monotone in their thresholds; tiled and whole-frame runs agree.
- **Rung (unit).** A full-only tool refuses a preview; a preview result is marked.
- **Display (UI, per client).** Text equivalents equal the core result.

## Open Decisions

- Decided: the default target is sRGB, with Display P3 selectable.
- HDR false-colour bands.
- Decided: peaking defaults to the 95th percentile.
- Decided: waveform and vectorscope come later than v1.
