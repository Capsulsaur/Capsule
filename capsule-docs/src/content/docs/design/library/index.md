---
title: Library
description: "A client’s local state: the catalog, the files on disk, import and recovery"
audit: none
---

`capsule-library` holds a client’s local state over the core: the catalog, the library on disk, import, export and organization. `ptpip-rs` reads cameras.

<!-- map:start -->

## Local Storage

**Modules:** `capsule-library/account`, `capsule-library/album_store`, `capsule-library/ambient`, `capsule-library/db`, `capsule-library/file_metadata`, `capsule-library/library`, `capsule-library/sidecar_io`, `capsule-library/signers`, `capsule-library/test_heap`, `capsule-library/utils`

| Page                                | Owns                                               |
| ----------------------------------- | -------------------------------------------------- |
| [](/design/filesystem/)             | Overview                                           |
| [](/design/filesystem/client/)      | Client filesystem; Local index                     |
| [](/design/filesystem/maintenance/) | Library self-maintenance; Atomic-write granularity |
| [](/design/local-gallery/)          | Offline-first requirements                         |

## Import & Export

**Modules:** `capsule-library/import`, `capsule-library/exif`, `ptpip-rs/codec`, `ptpip-rs/dataset`, `ptpip-rs/error`, `ptpip-rs/packet`, `ptpip-rs/ptp`, `ptpip-rs/session`, `ptpip-rs/tcp`, `ptpip-rs/testkit`, `ptpip-rs/vendor`

| Page                              | Owns                             |
| --------------------------------- | -------------------------------- |
| [](/design/import/)               | Overview                         |
| [](/design/import/pipeline/)      | Import pipeline                  |
| [](/design/import/camera-import/) | Tethered camera import           |
| [](/design/export/)               | Plaintext export; Archive format |

## Organization & Recovery

**Modules:** `capsule-library/lifecycle`

| Page                                          | Owns                                     |
| --------------------------------------------- | ---------------------------------------- |
| [](/design/backup-recovery/)                  | Backup container; Escrow; Recovery paths |
| [](/design/organization/)                     | Stacking; Trash retention                |
| [](/design/search/)                           | Search grammar; Search index             |
| [](/design/library/lifecycle/search-quality/) | Search success metrics                   |
| [](/design/places/)                           | Places; Map clustering; Geocoding        |
| [](/design/people/)                           | Face clustering; People corrections      |
| [](/design/memories/)                         | Memory generators; Memory state          |

<!-- map:end -->
