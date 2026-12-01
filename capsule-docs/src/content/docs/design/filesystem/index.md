---
title: Filesystem
description: How Capsule structures files on disk, on the server and on clients, and what the two share
audit: none
governs:
    - capsule-server/src/blob
    - capsule-library/src/library
---

The same photo is stored twice, in two forms that must never be confused. The server holds opaque ciphertext named by its hash and never a key. A client holds keys, and keeps plaintext files a person can open. Both layouts are contracts, because recovery depends on knowing what to find where.

| Concern      | Server                                                    | Client                                        |
| ------------ | --------------------------------------------------------- | --------------------------------------------- |
| Stored form  | Opaque ciphertext blobs                                   | Plaintext media and CBOR sidecars             |
| Naming       | Ciphertext hash                                           | UUIDv7, date-bucketed                         |
| Index        | PostgreSQL, key-free, rebuildable from blobs and ledger   | SQLite, migrated in place; partly rebuildable |
| Derived data | Client-generated, encrypted                               | Generated locally, evictable                  |
| Originals    | Retained while referenced                                 | Present only if synced locally                |

| Page                                 | Covers                                                            |
| ------------------------------------ | ----------------------------------------------------------------- |
| [](/design/filesystem/server/)       | Blob store, commit order, deletion                                |
| [](/design/filesystem/ledger/)       | Owner ledger, rebuilding the index                                |
| [](/design/filesystem/operations/)   | Services, clock, migrations, scrub, growth                        |
| [](/design/filesystem/client/)       | Library layout, what protects it, space recovery                  |
| [](/design/filesystem/maintenance/)  | Atomic writes, validation, repair                                 |

Moving bytes is [](/design/transfer/), and moving metadata is [](/design/sync/).

## Threat

Whoever reads the server's disk learns sizes, times and who shares with whom, but no photo. Whoever reads a client's disk as its user reads the photos ([](/design/filesystem/client/#threat)).

## Shared Principles

Both follow [](/design/principles/): canonical data needs no database to interpret, writes are atomic, and derived data is disposable.

:::rules[Shared by both sides]{complete}

P1. No database is needed to interpret canonical data. A client's index is rebuilt from its sidecars and chains ([](/design/filesystem/maintenance/#repair)); the server's from its stored manifests and the owner ledger together ([](/design/filesystem/ledger/#rebuild)).

:::

## Validation

`capsule-library/src/library/rebuild/tests.rs::signed_rebuild_is_idempotent` and `capsule-server/src/ledger/rebuild/tests.rs::dropping_the_index_and_rebuilding_matches_the_original_and_a_rerun_changes_nothing`.

## Gaps

None beyond those on the pages above.
