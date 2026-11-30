---
title: Failure Matrix
description: Every finding in one table, who must act on it, the command to run, and the doctor command that reports it
maturity: tentative
audit: none
---

One row per finding, across server and client. **Where it lives:** server findings in `capsule-server::scrub`, `capsule-server::gc`, `capsule-server::ledger` and `capsule-server::quota`; client findings in `capsule-library::library` and `capsule-sdk::fetch`. **Public surface:** finding codes, classes and the `doctor` commands ([#1384](https://github.com/Capsulsaurus/Capsule/issues/1384), **Planned**). This page owns classification only.

**Defers to:** [](/design/transfer/#failure-model) and [](/design/filesystem/maintenance/#repair) (behaviour), [](/design/filesystem/server/#rebuild), [](/design/cryptography/encryption/#reading-a-blob), [](/design/server/runtime/metrics/) (metric definitions).

## Classes

| Code | Class         | Meaning                                                    |
| ---- | ------------- | ---------------------------------------------------------- |
| `S`  | Self-heals    | The system repairs it unattended; reported for information |
| `U`  | User action   | The account holder must act on a device                    |
| `A`  | Admin action  | The operator must act on the server                        |
| `X`  | Unrecoverable | No known copy; the record is kept and the user told        |

`S→X` moves when no holder can produce the bytes. No class permits deletion to clear a finding.

**State.** `B` built, `P` planned, `B/P` partly built. Read from the code, not executed. Event names and metrics are planned throughout: today's logs carry prose messages. A client row's event is `client.<code>` and its metric the local-only `client_findings{code}`.

## Server: Scrub

All 13 classes are detected by `capsule-server scrub`; metric `capsule_scrub_findings{class}`, event `scrub.<class>`.

| Finding                   | Class | Automatic response                                              | Command                                        | State |
| ------------------------- | ----- | --------------------------------------------------------------- | ---------------------------------------------- | ----- |
| `dangling_reference`      | A     | Row kept; recorded lost, owner's clients asked to re-upload (P) | Restore the blob; `capsule push` (P)           | B/P   |
| `orphan`                  | S     | Collected after the grace window when `gc` runs                 | `capsule-server gc --apply`                    | B     |
| `byte_mismatch` (deep)    | A     | Quarantine and recorded lost (P); today only reported           | Restore the blob from backup                   | B/P   |
| `chain_head_unresolvable` | A     | None                                                            | Restore the blob; client re-announce           | B     |
| `manifest_unreadable`     | A     | Kept; a newer client's record is not an error to delete         | Upgrade the server, else restore               | B     |
| `chain_broken`            | A     | None                                                            | Restore; investigate before any takedown reply | B     |
| `mirrored_fact_mismatch`  | A     | None; neither side is trusted                                   | Investigate; restore the database              | B     |
| `ledger_broken`           | A     | Owner's writes refused                                          | `rebuild`, then `rebuild --apply`              | B     |
| `ledger_entry_unindexed`  | A     | Replayed by rebuild                                             | `rebuild --apply`                              | B     |
| `pulled_quota_drift`      | A     | None                                                            | `rebuild --apply`                              | B     |
| `stale_stage`             | S     | Removed at next boot                                            | —                                              | B     |
| `debris`                  | A     | None                                                            | Inspect by hand                                | B     |
| `quarantined`             | A     | Repaired objects pruned after 30 days (P)                       | `quarantine prune` (P)                         | B/P   |

## Server: Other

| Finding                             | Detected by                    | Class | Automatic response                                           | Command                                               | Event; metric                                                | State |
| ----------------------------------- | ------------------------------ | ----- | ------------------------------------------------------------ | ----------------------------------------------------- | ------------------------------------------------------------ | ----- |
| `fsync_failed`, stage               | Chunk write                    | A     | Session fails; root degraded (today: the session stays live) | Replace the disk; restart                             | `blob.fsync_failed`; `capsule_blob_fsync_errors_total`       | P     |
| `fsync_failed`, commit or directory | Finalization                   | A     | No row written; root degraded (P)                            | The same                                              | The same                                                     | B/P   |
| `fsync_failed`, ledger              | Append                         | A     | Segment sealed; owner's writes refused (P)                   | Restart, then `rebuild`                               | `ledger.append_failed`; `capsule_ledger_append_errors_total` | B/P   |
| `storage_full`                      | Any write (`ENOSPC`)           | A     | `507`; reserve for finalize and deletes (P)                  | Add space; `gc --apply`                               | `blob.storage_full`; `capsule_blob_root_free_bytes`          | B/P   |
| `blob_lost`                         | Scrub, deep verify, read error | S→X   | Verdict not durable; feed re-emitted; client re-upload       | `capsule push`; restore                               | `blob.lost`; `capsule_blobs_lost`                            | P     |
| `ledger_behind_anchor`              | Rebuild, scrub                 | A     | Owner's writes refused                                       | `rebuild --apply`                                     | `ledger.behind_anchor`; `capsule_ledger_faults{kind}`        | B     |
| `ledger_anchor_mismatch`            | Rebuild, scrub                 | A     | The same; never auto-accepted                                | `rebuild --apply --accept-rewrites`                   | `ledger.anchor_mismatch`; the same                           | B     |
| `ledger_torn_tail`                  | Append                         | S     | Tail cut                                                     | —                                                     | `ledger.torn_tail`; the same                                 | B     |
| `gc_dangling`                       | `gc`                           | A     | Row kept                                                     | As `dangling_reference`                               | `gc.dangling`; `capsule_gc_findings`                         | B     |
| `gc_claims_unreadable`              | `gc`                           | A     | Pass stops; nothing swept                                    | Fix the database; rerun                               | `gc.aborted`; `capsule_job_last_success_timestamp_seconds`   | B     |
| `schema_behind`, `schema_drift`     | Boot                           | A     | Refuses to start                                             | `capsule-server-migration up`; never edit a migration | `boot.refused`; —                                            | B     |
| `clock_regressed`                   | Boot, runtime                  | A     | Refuses to start; logs at runtime                            | Fix the clock                                         | `clock.regressed`; `capsule_clock_regressions_total`         | P     |
| `database_unreachable`              | Any request                    | A     | `503`; no degraded mode                                      | Restore PostgreSQL                                    | `db.unreachable`; `capsule_db_errors_total`                  | B/P   |
| `backup_stale`, `backup_unverified` | Operator's job marker          | A     | None: Capsule does not run the backup                        | The restore drill                                     | `backup.stale`; job metric                                   | P     |

## Client: Library

Detected by the structural or content check; `capsule-library::library`. Each row is [](/design/filesystem/maintenance/#repair)'s finding, classified. Stale `.tmp` (B) and orphaned cache entries (P) are `S`.

| Finding              | Class | Command                                    | State |
| -------------------- | ----- | ------------------------------------------ | ----- |
| `bundle_unindexed`   | S     | — (on open)                                | B     |
| `index_inconsistent` | U     | `capsule library rebuild`                  | B     |
| `original_missing`   | S     | Expected in scope, else `capsule restore`  | P     |
| `sidecar_missing`    | U     | Review the quarantine                      | P     |
| `chain_missing`      | U     | Listed; left untouched                     | B     |
| `sidecar_malformed`  | U     | Re-fetch, then review the quarantine       | P     |
| `signature_invalid`  | U     | Review; "provenance broken" if it persists | P     |
| `original_corrupt`   | S→X   | `capsule restore`                          | P     |
| `capture_time_fault` | U     | `capsule repair capture-time`              | B     |
| `catalog_newer`      | U     | Upgrade; never rebuild to fit              | B     |

## Client: Transfer, Keys, Sync, Backup

| Finding                     | Detected by             | Class | Automatic response                                       | Command                          | State |
| --------------------------- | ----------------------- | ----- | -------------------------------------------------------- | -------------------------------- | ----- |
| `transfer_stalled`          | Stall bound             | S     | Resume from server truth                                 | —                                | B     |
| `session_lost`              | `404` on resume         | S     | New session, bounded                                     | —                                | B     |
| `source_changed`            | Identity or chunk tags  | U     | Blob aborted; nothing sent                               | Re-import, `capsule push`        | B     |
| `hash_mismatch` (_corrupt_) | Address check           | S     | Discard, re-fetch; with a valid receipt, keep and report | —                                | B     |
| `blob_unsupported`          | Header                  | U     | Kept                                                     | Upgrade                          | P     |
| `key_pending`               | Epoch in attested range | S     | Fetch and retry                                          | —                                | B/P   |
| `key_wrong`                 | Commitment              | U     | Refresh once, then surface                               | Re-keying ceremony               | P     |
| `sealed_bad_at_source`      | Tag fails               | U→X   | Kept; reported to the uploader                           | Uploader replaces it             | P     |
| `custody_lost`              | Verdict, feed           | S→X   | Re-upload when the bytes are held                        | `capsule verify`, `capsule push` | P     |
| `not_durable`               | `capsule verify`        | U     | Release refused                                          | `capsule push`                   | B     |
| `cursor_stale`              | `409`                   | S     | Resync from zero, re-announce                            | `capsule sync reannounce`        | B     |
| `cursor_rewind`             | High-water mark         | A     | Page refused                                             | Contact the operator             | B/P   |
| `stale_revival`             | Chain                   | U     | Quarantined                                              | Review                           | B/P   |
| `album_version_newer`       | Entry version           | U     | Entry refused                                            | Upgrade                          | B/P   |
| `quota_exceeded`            | Create                  | U     | Queue paused                                             | Free space or raise the limit    | B/P   |
| `disk_full`                 | Write                   | U     | Partial kept; only `visible` runs                        | Free space                       | P     |
| `mls_diverged`              | Group state             | U     | Writes held                                              | Re-keying ceremony               | B/P   |
| `recovery_check_due`        | Cadence                 | U     | Alert                                                    | Recovery check                   | B/P   |
| `backup_amk_missing`        | Backup verification     | U     | Restore refused                                          | Re-export                        | B/P   |
| `backup_signature_broken`   | Backup verification     | X     | That artifact is refused                                 | Another artifact                 | B/P   |
| `restore_conflict`          | Commit stage            | U     | Quarantined                                              | Review                           | P     |

## Doctor

`capsule-server doctor` and `capsule doctor`. **Planned.** Both read one finding table, so a code has one class everywhere. Read-only: it runs the checks above and prints the command; it never runs one.

| Flag     | Meaning                                                          |
| -------- | ---------------------------------------------------------------- |
| _(none)_ | Cheap checks: structure, configuration, job age, recorded losses |
| `--deep` | Adds re-hashing; needs `--budget BYTES`                          |
| `--json` | One document on stdout, nothing else                             |

| Exit | Meaning                                                                    |
| ---- | -------------------------------------------------------------------------- |
| 0    | Every requested check ran to its end; nothing beyond class `S`             |
| 1    | At least one `U`, `A` or `X` finding                                       |
| 2    | Usage or configuration refused                                             |
| 3    | No finding, but a check could not run or was truncated. Not a clean result |

A finding outranks 3; 2 outranks both. `scrub` keeps its codes ([](/guides/self-hosting/#maintenance)).

```json
{
    "schema": 1,
    "component": "server",
    "version": "…",
    "started_at": "2026-01-01T00:00:00Z",
    "complete": true,
    "summary": { "S": 0, "U": 0, "A": 1, "X": 0 },
    "checks": [
        {
            "id": "scrub.structural",
            "status": "ok",
            "items": 1000,
            "bytes": 0,
            "reason": null
        }
    ],
    "findings": [
        {
            "code": "dangling_reference",
            "class": "A",
            "subject": { "kind": "blob", "id": "…" },
            "evidence": { "role": "original" },
            "command": "capsule-server rebuild",
            "docs": "/design/server/storage/failure-matrix/"
        }
    ]
}
```

- `status` is `ok`, `findings`, `truncated`, `skipped` or `failed`. `complete` is false if any requested check is not `ok` or `findings`.
- A new member or code is additive; a changed meaning raises `schema`.
- At most 1,000 findings per code are listed; `summary` counts all.
- No key, token, caption, filename or plaintext hash appears. Server output names ids and ciphertext addresses only.

## Scheduling

Run by the operator's timer, not inside `serve` ([](/guides/self-hosting/#maintenance)).

| Job             | Cadence                            | Alert                         | State                                                                                                                |
| --------------- | ---------------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `scrub`         | Daily                              | Non-zero, or 48 h without one | B                                                                                                                    |
| `scrub --deep`  | Daily slice, whole store ≤ 30 days | Any blob unread for 45 days   | P: **the walk keeps no position**, so each run starts at the first blob and a store past the budget is never covered |
| `gc --apply`    | Daily                              | 72 h without success          | B                                                                                                                    |
| `purge --apply` | Daily                              | Non-zero                      | B                                                                                                                    |
| `doctor --json` | Hourly                             | Exit not 0                    | P                                                                                                                    |

Deep slices need a durable cursor (address and pass start, in PostgreSQL), a byte rate limit, and a slice of at least store bytes ÷ 30.

## Validation

- **Closed table (unit).** Every `Finding` class, client finding and `FetchError` maps to exactly one row; an unmapped variant does not compile or fails.
- **Seeded faults (smoke).** The scrub corruption matrix yields each code, class and exit status; stores are byte-identical afterwards.
- **JSON (unit).** Snapshot of every code; schema-checked; redaction property test.
- **Coverage (unit).** N deep slices over a mock store larger than the budget visit every blob once per pass.

## Open Decisions

1. Exit 3 for "could not finish". Today a failed server command exits 1, the same as findings.
2. Where the deep cursor lives: PostgreSQL (proposed) or beside the blobs.
