---
title: JXL Archival Research
description: The post-v1 research plan for near-visually-lossless JXL of originals, its metrics, corpora, thresholds and safety rule
maturity: draft
audit: none
---

A plan to find out whether a JXL could ever stand in for some originals ([#1397](https://github.com/Capsulsaurus/Capsule/issues/1397)). It is not a contract.

| Question       | Answer                                                                                                                                                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where it lives | Offline experiments only. No module, command or stored format                                                                                                                                                                                               |
| Public surface | None. The output is a report                                                                                                                                                                                                                                |
| Defers to      | Derivative formats [](/design/thumbnails/#thumbnail-and-preview-formats), codecs [](/design/thumbnails/#media-is-rawshifts), destruction [](/design/transfer/durability/#verify-before-destroy), licences [](/design/licensing/#model-weights-and-datasets) |
| Validated by   | [](#reproducibility)                                                                                                                                                                                                                                        |

## Safety Rule

**v1 never replaces an original.** No setting, server policy, quota state or import option may do so.

- Nothing in this plan writes to a library. It reads copies.
- A positive result permits a **design proposal**, never a default.
- That proposal needs its own ADR and threat model, explicit user consent per selection, and the stored original's hash, signature and metadata kept verifiable.
- RAW data, files that fail to decode and files with unrepresented data stay out of any lossy proposal.

## Questions

| #   | Question                                                                               | Answer that closes it                  |
| --- | -------------------------------------------------------------------------------------- | -------------------------------------- |
| Q1  | How much does reversible JPEG transcoding save, and is it byte-exact on every file?    | Size ratio and failure list per source |
| Q2  | At what distance is lossy JXL indistinguishable, per source class?                     | Metric curves confirmed by viewers     |
| Q3  | Which metric predicts a visible loss, and on which class does it fail?                 | Metric against viewer error rates      |
| Q4  | What survives: ICC, EXIF, XMP, gain map, depth, motion, maker notes, bit depth, alpha? | A field-by-field matrix                |
| Q5  | Does an edited or re-encoded JXL lose visibly where the original would not?            | Results after edits and generations    |
| Q6  | What does encode and decode cost on a measured device?                                 | Time, memory and energy per megapixel  |
| Q7  | Is encoding deterministic across platforms and versions?                               | Byte comparison                        |
| Q8  | What is the best lossless result, as a baseline that risks nothing?                    | Size ratio per class                   |

## Arms

| Arm | Encoding                                                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | The original, untouched                                                                                                                       |
| B   | Reversible JPEG transcoding, from which the JPEG is rebuilt bit for bit ([cjxl](https://github.com/libjxl/libjxl/blob/main/doc/man/cjxl.txt)) |
| C   | Lossless JXL from decoded pixels                                                                                                              |
| D   | Lossy JXL at distance 0.1, 0.25, 0.5, 0.75, 1.0; cjxl documents 1 as visually lossless (same source)                                          |
| E   | AVIF and WebP at matched quality, as comparison                                                                                               |

Each lossy arm runs at efforts 3, 5, 7 and 9. The encoder version and full arguments are recorded.

## Metrics

| Metric                                                               | Why                                                                                     | Limits                                                                   |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| [SSIMULACRA2](https://github.com/cloudinary/ssimulacra2)             | 90 is documented as indistinguishable in a flicker test at 1:1, normal viewing distance | One global score; its README states no HDR range                         |
| [Butteraugli](https://github.com/google/butteraugli), max and 3-norm | Reliable near barely noticeable differences; max norm finds local damage                | Tuned in a narrow high-quality range and "a research tool" by its README |
| Worst 64 px tile of each                                             | A global score hides a damaged face or text line                                        | Needs its own viewer check                                               |
| Maximum and p99.9 CIEDE2000                                          | Colour shift in flat areas                                                              | Not a structure metric                                                   |
| PSNR                                                                 | Sanity check only                                                                       | Never a decision                                                         |
| Size ratio, encode and decode time, peak memory, energy              | Cost                                                                                    | A phone and a desktop                                                    |
| Viewer study: flicker and side by side                               | Decides                                                                                 | Small samples; intervals always reported                                 |

Metrics run on linear-light input converted once, with the same profile on both sides. HDR is scored on PQ at its mastering peak and reported apart.

## Corpora

Only images licensed for the use. At least 200 files per class, split in two: one half tunes, the other half decides.

| Class                   | Content                         | Expected risk             |
| ----------------------- | ------------------------------- | ------------------------- |
| Phone JPEG              | Several makers, day and night   | Double loss               |
| Phone HEIC and gain map | HDR and SDR                     | Lost gain map or depth    |
| Camera JPEG             | Fine and normal quality         | Double loss               |
| RAW                     | Measured for lossless size only | Sensor data is not pixels |
| High ISO                | Noise at several exposures      | Noise smoothing           |
| Skin and sky            | Smooth gradients, wide gamut    | Banding                   |
| Fine texture            | Foliage, fabric, hair           | Softening                 |
| Text and screenshots    | CJK and Latin                   | Ringing                   |
| Scans and film          | Grain, dust                     | Grain loss                |
| Already low quality     | Messaging and web copies        | Amplified artefacts       |
| Graphics                | Flat colour, alpha, 16-bit      | Edge errors, depth loss   |
| Extreme shapes          | Panoramas, over 100 MP          | Memory                    |

HEIC decode is not in any Capsule build ([](/design/thumbnails/#thumbnail-and-preview-formats)), so the HEIC class is decoded by a platform tool outside the product.

## Acceptance

Proposed before any run. A class passes alone, and a failing class is reported and never averaged away.

| Test     | Arm B                       | Arm C               | Arm D                                                          |
| -------- | --------------------------- | ------------------- | -------------------------------------------------------------- |
| Fidelity | Byte-exact on 100% of files | Pixel-exact on 100% | SSIMULACRA2 ≥ 90 at p1; no file below 85                       |
| Local    | Implied                     | Implied             | Butteraugli max norm ≤ 1.0 at p99; worst tile SSIMULACRA2 ≥ 80 |
| Viewers  | Implied                     | Implied             | Upper 95% bound of flicker detection ≤ 60%, chance being 50%   |
| Metadata | Byte-exact                  | Every Q4 field kept | Every Q4 field kept                                            |
| Edits    | Implied                     | Implied             | Still passes after +2 EV, a crop and one re-encode             |
| Saving   | Median ≥ 15%                | Median ≥ 15%        | Median ≥ 40% against A and ≥ 20% against B                     |
| Cost     | To measure                  | To measure          | To measure                                                     |

**Stop early.** If B captures most of D's saving on a class, D is dropped for that class. A single silent metadata loss fails the arm.

## Viewer Study

- At least 20 viewers with screened vision, on calibrated SDR and HDR displays, at 1:1.
- Two-alternative forced choice with identical-pair controls. Viewers over 10% wrong on obvious pairs are excluded by a rule fixed in advance.
- Consent is written. Only answers and display facts are kept.

## Deliverables

| Deliverable     | Content                                                      |
| --------------- | ------------------------------------------------------------ |
| Corpus manifest | Hash, class, licence and split of each file                  |
| Harness         | Scripts, pinned tools, one command                           |
| Result table    | Every file, arm and metric                                   |
| Report          | Answers Q1 to Q8, per class, negative results included       |
| Recommendation  | One of: do nothing; propose B; propose C; propose D by class |

## Reproducibility

- Tool versions, commits, arguments and host are in every row.
- A second host reproduces the decision table. Differing bytes answer Q7.
- Metric implementations are checked against their reference on ten pinned pairs.

## Open Decisions

- Whether the SSIMULACRA2 and Butteraugli thresholds stand before a pilot.
- Whether arm D is worth running if arm B passes.
- Whether any proposal could keep fewer than two verified copies of an original's bytes.
- Who funds and recruits the viewer study.
