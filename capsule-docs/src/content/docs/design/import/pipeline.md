---
title: Import Pipeline
description: How Capsule scans, plans, and executes a local import on a single device
audit: none
---

- **G1.** The import pipeline runs entirely client-side in `capsule-library::import`, over the pure grouping, scope and upload-policy half in `capsule-core::import`.
- **G2.** No server is contacted until bytes are handed to the upload protocol ([](/design/transfer/upload/)).
- **G3.** Every import is **deterministic**, **idempotent** and resumable by _import id_. The planner is pure.

```mermaid title="Import pipeline stages"
flowchart TB
    initiate["Initiate"]:::client
    scan["Scan & Extract"]:::client
    plan["Plan & Confirm"]:::accent
    execute["Execute"]:::client
    upload["Upload protocol"]:::server
    initiate --> scan
    scan --> plan
    plan -->|confirmed| execute
    execute -->|hand off blobs| upload
```

## Pipeline Stages

### Initiate

- **I1.** Manually, when the user picks files or directories (flat or DCIM-style), or automatically, when a platform watches directories for new media.

### Scan & Extract

- **S1.** Files are walked and their metadata ([](/design/metadata/)) extracted, and an unsupported format is rejected here, before confirmation.
- **S2. Motion photos.** A still carrying an embedded clip (the `MotionPhoto`/`MicroVideo` XMP container, or a trailing video after the image's end marker) is imported byte-exact as one original. Its clip is also extracted, as a second asset whose bytes are a pure slice of the original, and the two are stacked as a Live Photo ([](/design/organization/#stack-types)).
- **S3.** Detection comes from Rawshift through `capsule-core::media`.
- **S4. Edited copies.** An edited file the platform links to its original, or a `-edited`/`_edited` sibling with the same capture time, is stacked over the original ([](/design/organization/#stack-types)).
- **S5. Trust.** The server independently enforces a closed `content_type` set at session creation, and received bytes are decoded only in the sandboxed decoder ([](/design/clients/#sandboxed-decoder)).

### Plan & Confirm

- **P1.** The pure planner turns scanned files into an `ImportPlan` (added, skipped, conflicts, total size, import id), shown to the user for confirmation.
- **P2.** An asset already in the local library is refused.
- **P3.** An asset that exists remotely under different ciphertext is admitted and resolves as a merge ([](/design/transfer/upload/#deduplication-and-merge)).
- **P4. Destination.** Each added asset gets a container album ([](/design/organization/#container-albums)): the user's pick, else `resolve_default_album` (scope override, then the default-album pointer; see [](/design/organization/#the-default-album)).
- **P5.** The context and pointer snapshot are planner inputs, so the resolved `album_id` is recorded in the plan and a later re-point does not retarget a confirmed plan.
- **P6. Free-space probe.** Outside the pure planner, the client compares `total_size` with `capsule-library::library::available_bytes` and sets `streaming_recommended` when the import is near or over free space.

### Execute

- **E1.** For each planned file, in the order given by [](#upload-prioritization):
  1. copy it into its library location;
  2. encrypt under the destination album's key and sign the manifest ([](/design/cryptography/provenance/#asset-manifest)), the signed path in `capsule-library::lifecycle::Workspace`;
  3. generate derivatives ([](/design/thumbnails/));
  4. hand each blob of the bundle to its own upload session.
- **E2.** Steps 1–3 parallelize across files.
- **E3.** Execution is cancellable at file boundaries, and re-running re-derives the plan and skips completed work.
- **E4. Move mode.** An import run in Move mode also releases its sources, each only as [](/design/transfer/durability/#verify-before-destroy) allows. The local commit never deletes one.

## Import-Upload Streaming Mode

- **T1.** For a storage-constrained device, streaming mode (`capsule-library::import::streaming`) bounds peak disk to one in-flight asset instead of the whole import.
- **T2.** When the plan is `streaming_recommended` and the user confirms, the executor runs a sliding window:
  1. import the next file onto the signed path, deferring source release;
  2. upload its bundle;
  3. pass the release gate ([](/design/transfer/durability/#verify-before-destroy));
  4. only then release the local original and any Move-mode source (E4);
  5. advance.
- **T3.** The plan MUST have headroom for its **largest single asset**; otherwise confirmation fails with a "free _Y_ to import _X_" error.
- **T4.** On lost connectivity or exhausted quota ([](/design/quota/#enforcement-points)) the window **pauses**, admitting no new source files, and in-flight uploads resume from the server's committed set.
- **T5.** No original is released for an asset that did not upload.
- **T6.** Streaming is a large reconciliation under the synchronization criteria ([](/design/sync/#synchronization-criteria)), and is mutually exclusive with a staged upload policy ([](/design/transfer/upload/#upload-tiering-staged-uploads)).

## Third-Party Importers

- **A1.** An importer is a **source adapter** (`capsule-library::import::importers`) on the filesystem scanner's contract: it yields entries into [](#scan--extract) and adds no stage and no server surface. It folds out-of-band exporter metadata into extraction under one precedence rule: **embedded EXIF wins, except for what the exporter is authoritative for** (album membership, favourites, user-typed descriptions).
- **A2.** Because the fold happens at extraction, an archive yields the same plan on every run.
- **A3.** Google Takeout is implemented; iCloud Photos and Immich are planned post-v1. Camera import ([](/design/import/camera-import/)) uses the same seam.
- **A4.** Fixed Takeout mappings:

| Exporter field        | Written as                                   | Why                                                                                                                                           |
| --------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Favourite             | `rating = 5`                                 | Capsule has no favourite; writing a `cull` pick would fabricate a review decision ([](/design/organization/#culling)).                        |
| Album membership      | `tags_user` entries                          | An import may not invent container albums ([](/design/organization/#the-default-album)); tags are searchable and rebuildable as smart albums. |
| Exporter GPS fix      | `GpsSource::Manual`                          | `Exif` would be false inside a signed record.                                                                                                 |
| Over-long description | truncated on a char boundary, with a warning | Truncation loses less than dropping.                                                                                                          |

- **A5.** At the write site, capture time is the file's EXIF instant, else the adapter's **folded** value, else the import clock. It is never the raw exporter value, which would beat a floating EXIF time the precedence rule says should win.

## Upload Prioritization

- **O1.** The pipeline decides which assets to **start**: recently modified files first, then shallower directory depth, with file size secondary.
- **O2.** File type is not a criterion, and sidecars (`.xmp`, paired audio) travel with their parent.
- **O3.** How started uploads stream is the upload protocol's concern ([](/design/transfer/upload/#adaptive-chunk-sizing)).

## Contracts the Pipeline Exposes

- **X1.** `ImportPlan` — the planner's deterministic output, each added entry carrying its `album_id`; `streaming_recommended` is attached at confirmation.
- **X2.** `available_bytes()` — library-volume free space.
- **X3.** `execute(plan, cancel_token)` — honours cancellation at every file boundary and returns per-file status; in streaming mode it drives the import → upload → verify → release window.
- **X4.** A progress event stream (queued / processing / encrypting / uploading / done / failed), `capsule-library::import::progress`. The typed per-stage events and the diagnostics snapshot built on it are owned by [](/development/performance/#typed-stage-events-and-the-diagnostics-snapshot).
