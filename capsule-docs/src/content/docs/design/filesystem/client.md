---
title: Client Filesystem
description: How clients lay out a library on disk — desktop, mobile, local index, and space recovery
audit: none
---

- **G1.** Clients hold keys, so a client stores plaintext. Depending on the sync scope ([](/design/sync/#synchronization-scope)), a library routinely holds assets whose original is server-only, so the layout represents an asset with or without its original.
- **G2.** The layout is a contract: rebuild assumes exactly these names. [](/design/local-gallery/) owns the offline-first requirements it serves.

## Desktop Library Layout

```text
{library_root}/
├── media/{YYYY}/{YYYY-MM}/
│   ├── {uuid}.{ext}            # original (plaintext; absent if not synced locally)
│   ├── {uuid}.cbor             # canonical signed metadata sidecar
│   └── {uuid}.provenance.cbor  # append-only signed provenance chain
├── cache/                      # thumbnails/, meta/, transcodes/ — sharded {uuid[0:2]}/{uuid[2:4]}
├── index/library.sqlite        # query + vector index, migrated in place
└── .library/
    ├── version, config, lock
    ├── docs/{albums,stacks}/{uuid}.cbor  # signed album and stack label records
    └── quarantine/{uuid}.{ext} + {uuid}.reason.json
```

- **L1.** **`media/`** is canonical: original, sidecar ([](/design/metadata/#sidecar-schema-v1)) and provenance chain ([](/design/cryptography/provenance/#provenance-of-library-modifications)).
- **L2.** The library MUST be reconstructible from these three files alone.
- **L3.** Stems are UUIDv7 and extensions lowercase.
- **L4.** The provenance file is never deleted, so a hard-deleted asset leaves a tombstone-with-history.
- **L5. Trash and purge.** Trash is a signed `delete` record in the chain, not a location: a trashed asset keeps its original, sidecar and chain in its `media/` bundle until purge, no file moves, and a rebuild derives Trashed from the chain ([](/design/organization/#deletion-state-machine)).
- **L6.** Purge removes the original, the sidecar and every `cache/` derivative, and leaves the chain.
- **L7.** A bundle holding only a chain headed by a `delete` is the asset's peering tombstone ([](/design/organization/#deletion-state-machine)).
- **L8.** No file outside `media/` records a purge, so a rebuild reproduces Purged from the chain alone.
- **L9. Date bucket.** Fixed at import from the capture timestamp known then.
- **L10.** A later capture-date correction does not move the bundle: the sidecar is authoritative and maintenance ([](/design/filesystem/maintenance/#self-validation)) repairs drift opportunistically.
- **L11.** **`cache/`** is derived, deletable at any time, and never a source of truth. Formats: [](/design/thumbnails/#thumbnail-and-preview-formats).
- **L12.** **`index/library.sqlite`** is a query cache over the sidecars, the `sqlite-vec` index for AI ([](/design/ai/)), and the substrate for view albums ([](/design/organization/#system--smart-albums-views)).
- **L13.** The index is **migrated forward in place**, not dropped, because a rebuild cannot recover projections never written to disk ([](/design/versioning/#client-catalog-migration)).
- **L14.** **`.library/`.** The `lock` file MUST prevent two processes opening one library.
- **L15.** `.library/quarantine/` preserves irreplaceable bytes that failed validation verbatim, with the rejection reason ([](/design/threat-model/scenarios/#quarantine-surfaces)).
- **L16.** A `.library/version` bump rebuilds derived structures only and never touches canonical files.
- **L17.** `.library/docs/` holds each album's and stack's signed label record ([](/design/organization/#labels)) as canonical CBOR: plaintext at rest like a sidecar, sealed under the album's AMK whenever it leaves the device.

## Mobile Clients

- **M1.** Android and iOS use the app's private sandbox with the same logical model. Rebuildable derivatives MUST NOT go in OS-managed cache locations.
- **M2.** The library root is **excluded from the OS's own cloud backup and device transfer**, on every platform and API level, by the mechanisms in [](/design/platform-integrations/#the-plaintext-boundary).
- **M3.** The library root holds plaintext originals and sidecars; recovery is Capsule's own ([](/design/backup-recovery/)).

## Local Index Staleness

- **I1.** SQLite may lag the filesystem: a bundle is durable before its index rows commit.
- **I2.** Opening the workspace re-indexes any bundle with no row from its sidecar ([](/design/filesystem/maintenance/#atomic-writes-and-crash-recovery)).
- **I3.** The client checks a file exists before acting on its row and rebuilds from sidecars on structural inconsistency ([](/design/filesystem/maintenance/)).

## Space Recovery

- **S1.** Capsule reclaims space itself. **Eligible.** `cache/` and fetched-but-unpinned originals.
- **S2. Never eligible.** Canonical `media/` files the device holds as source of truth, sidecars, provenance chains and `library.sqlite`.
- **S3.** An evicted representation re-fetches transparently via tiered fetch ([](/design/transfer/download/#tiered-on-demand-fetch)).

### Automatic cache management

- **C1.** The reclaimable set is held within a user-configurable budget ([`capsule-library::library::cache_sweep`](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-library/src/library/cache.rs)):
  - **C1.1.** Viewing stamps a last-access time; eviction is least-recently-accessed first.
  - **C1.2.** At equal recency, evict original, then preview, then thumbnail.
  - **C1.3.** The metadata tier (sidecar + LQIP) is never reclaimed, so an asset always stays listable.
  - **C1.4.** Pinned representations and device-owned originals are exempt from automatic eviction.
- **C2.** The budget scales with the connection class ([](/design/networking/#connection-classes); [`capsule-sdk::cache_budget`](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-sdk/src/cache_budget.rs)):

| Class         | Budget (× base) | Bulk transfers |
| ------------- | --------------- | -------------- |
| `unmetered`   | 1               | Run            |
| `metered`     | 2               | Deferred       |
| `constrained` | 2               | Deferred       |
| `adverse`     | 3               | Deferred       |
| `offline`     | 4               | Deferred       |

- **C3.** The base budget is a user setting (default 2 GiB, `capsule cache budget --set`); `capsule cache sweep` runs the sweep under the current plan.
- **C4.** On a deferring class a push runs staged ([](/design/transfer/upload/#upload-tiering-staged-uploads)) whatever the device's upload policy, so the index tier still publishes each asset while preview and original wait for an unmetered link.
- **C5.** The client samples the class through a port before each sweep and each transfer and re-plans when it changes.
- **C6.** A desktop with no OS signal reports `unmetered`.
- **C7.** **Releasing a device-owned original**, by the user or through streaming import ([](/design/import/pipeline/#import-upload-streaming-mode)), MUST pass the verify-before-destroy gate ([](/design/transfer/durability/#verify-before-destroy)).
- **C8.** Once released, the original is an ordinary server-only, re-fetchable asset.

### User-driven reclamation

- **U1.** The client surfaces the largest consumers and lets the user delete selectively, pinned content included.
- **U2.** User-driven reclamation never touches canonical `media/` files, and releasing a device-owned original is gated by C7.
- **U3.** **Free Up Space** releases device copies of photos the server already holds, in bulk:
  - **U3.1. Filters.** Captured before a cutoff date; keep chosen device albums, with messaging-app albums kept by default; keep favourites (Q7 in [](/design/search/#query-grammar)); photos, videos or both.
  - **U3.2. Review.** A screen lists every candidate and the total bytes it reclaims before anything happens.
  - **U3.3.** Candidates that fail the verify-before-destroy gate ([](/design/transfer/durability/#verify-before-destroy)) are listed as kept, with the reason, never released.
  - **U3.4. Release through the OS.** A copy in the system photo library goes to the OS trash ([PHAssetChangeRequest](https://developer.apple.com/documentation/photokit/phassetchangerequest) deletion on iOS, [`MediaStore.createTrashRequest`](https://developer.android.com/reference/android/provider/MediaStore) on Android 11+), so the OS's own recovery window still applies.
  - **U3.5.** A copy in the Capsule library becomes a server-only asset (C8).
  - **U3.6. Never by surprise.** Free Up Space runs only when the user confirms the review; no schedule or rule starts it.

## Known Gaps

- Free Up Space is partial: the Apple storage screen previews eviction by tier, and there are no filters, no per-asset review and no OS-trash hand-off.

## Validation

- **V1. Init/open round-trip (unit).** Directories and `version`/`config` present; re-open is idempotent.
- **V2. Date bucketing (unit).** Asset lands in `media/{YYYY}/{YYYY-MM}/`; unexplained drift triggers repair.
- **V3. Lock contention (smoke).** A second process is refused with a structured error.
- **V4. Sandbox placement (smoke, per platform).** Library in app-private storage; survives cold start; the root carries the platform's exclude-from-backup marking.
- **V5. Index rebuild (smoke).** Drop `library.sqlite`; rebuild; every query over sidecar facts matches. Index-only state (cache bookkeeping, upload guards, importer-formed stack placement) is not expected back.
- **V6. Eviction (unit).** LRU order, tier order at equal recency, recency promotion, pin exemption; no canonical file touched; metadata tier never reclaimed.
- **V7. Connection-class budget (unit).** Each class yields its budget and bulk deferral; a class change mid-session re-plans without evicting pinned or device-owned originals.
- **V8. Release gate (smoke).** Non-`durable` verdict retains the original and surfaces it; `durable` releases.
