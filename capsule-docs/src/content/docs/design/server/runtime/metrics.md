---
title: Metrics
description: The metric catalogue for server and client, with units, labels, alert thresholds, the endpoint and the privacy rules
maturity: tentative
audit: none
---

Every metric Capsule defines. **Where it lives:** server metrics in `capsule-server`, scraped; client metrics in `capsule-sdk` and `capsule-library`, read on the device. **Public surface:** the names below and one endpoint. **Status: Planned** ([#1389](https://github.com/Capsulsaurus/Capsule/issues/1389)); no metrics endpoint exists. Built today: the request span ([`capsule-server::request_span`](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-server/src/request_span.rs)), structured logs and the SDK's transfer events (`capsule-sdk::events`).

**Defers to:** [](/development/performance/) (client timing definitions, benchmarks, no telemetry), [](/design/server/storage/failure-matrix/) (what a finding means and the command), [](/guides/self-hosting/#maintenance) (jobs).

## Privacy Rules

1. **No client metric leaves the device.** No telemetry, no push gateway, no third party. A user may export the page by hand ([](/design/clients/#developer-live-metrics)).
2. **No per-subject label.** Never an account, device, session, asset, album, blob address, upload, link, peer, hostname, address, filename or User-Agent.
3. **Closed label sets.** Every label is a compile-time enum or a route template. An unknown route is `<unmatched>`.
4. **Bounded series.** At most 5,000 per process, asserted by a test; a label over its set is a build failure.
5. **No content-derived value.** The server never decrypts to measure. Sizes are ciphertext sizes.
6. **No small-population leak.** Gauges count the whole deployment. On a single-user server a counter is that user's activity, so the endpoint is private by default.

## Endpoint

| Property | Contract                                                                                                                                       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Format   | [OpenMetrics 1.0](https://github.com/prometheus/OpenMetrics/blob/main/specification/OpenMetrics.md) text                                       |
| Listener | Separate: `METRICS_ADDR`, unset by default (no listener); never on the public listener or under `/v1`                                          |
| Auth     | Loopback or Unix socket: none. Any other address **requires** `METRICS_TOKEN_FILE` (bearer, constant-time compare) or `serve` refuses to start |
| TLS      | The operator's proxy                                                                                                                           |
| Cost     | No query per scrape: gauges are sampled on a timer (60 s; blob-root totals from the last scrub). Scrape budget 50 ms, to measure               |
| Jobs     | `gc`, `purge`, `scrub` and `rebuild` write their results to a job table that `serve` reads, so no gateway is needed                            |
| Health   | `/livez` and `/readyz` ([](/guides/self-hosting/#container-image)), not metrics                                                                |

Types: C counter, G gauge, H histogram. Histograms are fixed-bucket. "tm" is _to measure_: no threshold is set until a baseline exists. Prefix `capsule_` is omitted.

## Server: Runtime

| Name                            | Type | Unit | Labels                                   | SLI or alert                                      |
| ------------------------------- | ---- | ---- | ---------------------------------------- | ------------------------------------------------- |
| `build_info`                    | G    | 1    | `version`, `protocol`                    | —                                                 |
| `process_start_time_seconds`    | G    | s    | —                                        | > 3 restarts in 15 min                            |
| `ready`                         | G    | 0/1  | `check` (db, schema, blob_root)          | 0 for 2 min: page                                 |
| `clock_regressions_total`       | C    | 1    | —                                        | Any                                               |
| `blocking_pool_queue`           | G    | jobs | `pool` (hash, fs)                        | tm                                                |
| `http_requests_total`           | C    | 1    | `route`, `method`, `status_class`        | Error SLI: 5xx share; > 1% for 10 min             |
| `http_request_duration_seconds` | H    | s    | `route`, `method`                        | p95 tm. Bulk routes excluded from the latency SLI |
| `http_rejections_total`         | C    | 1    | `code` (the `error.*` enum)              | Rate change; tm                                   |
| `rate_limited_total`            | C    | 1    | `scope` (source, account, lineage, link) | tm                                                |
| `protocol_refusals_total`       | C    | 1    | `reason` (below, above, build)           | Rise after an upgrade                             |
| `sign_in_total`                 | C    | 1    | `method`, `outcome`                      | Failure share; tm                                 |

## Server: Database

| Name                          | Type | Unit  | Labels                       | SLI or alert                         |
| ----------------------------- | ---- | ----- | ---------------------------- | ------------------------------------ |
| `db_pool_connections`         | G    | 1     | `state` (idle, used)         | Used = max for 5 min                 |
| `db_acquire_duration_seconds` | H    | s     | —                            | p95 > 100 ms (tm)                    |
| `db_query_duration_seconds`   | H    | s     | `port` (the state-port enum) | tm                                   |
| `db_errors_total`             | C    | 1     | `port`, `kind`               | `unreachable` > 0 for 1 min: page    |
| `db_size_bytes`               | G    | bytes | `table` (closed set)         | Growth; tm                           |
| `db_expired_rows`             | G    | 1     | `table`                      | Rising for 24 h: `gc` is not running |

## Server: Transfer and Ingestion

| Name                               | Type | Unit  | Labels                                              | SLI or alert                       |
| ---------------------------------- | ---- | ----- | --------------------------------------------------- | ---------------------------------- |
| `upload_sessions`                  | G    | 1     | `state`                                             | —                                  |
| `upload_sessions_ended_total`      | C    | 1     | `outcome` (completed, failed, discarded, cancelled) | Failed share > 1%                  |
| `upload_bytes_total`               | C    | bytes | `role`                                              | Ingest rate                        |
| `upload_chunk_duration_seconds`    | H    | s     | —                                                   | p95 tm                             |
| `upload_chunk_refusals_total`      | C    | 1     | `code`                                              | Checksum refusals > 0: investigate |
| `upload_processing_queue`          | G    | 1     | —                                                   | Oldest > 10 min                    |
| `upload_processing_oldest_seconds` | G    | s     | —                                                   | > 600                              |
| `finalize_duration_seconds`        | H    | s     | `size_class`                                        | p95 tm                             |
| `finalize_failures_total`          | C    | 1     | `reason`                                            | `hash` or `storage` > 0: page      |
| `assets_indexed_total`             | C    | 1     | `kind` (upload, adoption, federation)               | —                                  |
| `fetch_bytes_total`                | C    | bytes | `role`                                              | —                                  |
| `fetch_first_byte_seconds`         | H    | s     | `role`                                              | p95 < 100 ms (goal, tm)            |
| `fetch_total`                      | C    | 1     | `outcome` (full, range, gone, missing, denied)      | `missing` rising                   |
| `sync_page_duration_seconds`       | H    | s     | `scope`                                             | p95 tm                             |
| `sync_cursor_refusals_total`       | C    | 1     | `reason` (stale, forged)                            | `stale` without a rebuild          |

## Server: Storage and Efficiency

| Name                            | Type | Unit  | Labels                                     | SLI or alert                                                       |
| ------------------------------- | ---- | ----- | ------------------------------------------ | ------------------------------------------------------------------ |
| `blob_root_free_bytes`          | G    | bytes | —                                          | < reserve × 2: warn; < reserve: page                               |
| `blob_root_degraded`            | G    | 0/1   | —                                          | 1: page                                                            |
| `blob_fsync_duration_seconds`   | H    | s     | `target` (stage, dir, ledger)              | p99 tm                                                             |
| `blob_fsync_errors_total`       | C    | 1     | `target`                                   | Any: page                                                          |
| `blob_read_errors_total`        | C    | 1     | —                                          | Any                                                                |
| `blobs`                         | G    | 1     | `role`                                     | —                                                                  |
| `blob_bytes`                    | G    | bytes | `role`                                     | —                                                                  |
| `blob_dedupe_hits_total`        | C    | 1     | `kind` (owner, session)                    | —                                                                  |
| `blob_dedupe_saved_bytes_total` | C    | bytes | —                                          | Efficiency; no alert                                               |
| `derivative_bytes_ratio`        | G    | ratio | —                                          | Derivative ÷ original bytes; tm                                    |
| `blob_overhead_bytes`           | G    | bytes | `part` (filesystem, rows, receipt, ledger) | Per blob, against [](/design/filesystem/server/#per-blob-overhead) |
| `assets_awaiting_original`      | G    | 1     | —                                          | Oldest > 14 d (tm)                                                 |
| `gc_findings`                   | G    | 1     | —                                          | > 0                                                                |
| `quota_accounts`                | G    | 1     | `state`                                    | Counts only, never per account                                     |

## Server: Integrity and Compliance

"Compliance" means checks that a promise in the design holds, not regulation.

| Name                                 | Type | Unit  | Labels                                       | SLI or alert                                                                 |
| ------------------------------------ | ---- | ----- | -------------------------------------------- | ---------------------------------------------------------------------------- |
| `scrub_findings`                     | G    | 1     | `class`                                      | Any class but `orphan` and `stale_stage` > 0                                 |
| `scrub_truncated`                    | G    | 0/1   | —                                            | 1 twice running                                                              |
| `scrub_oldest_unread_seconds`        | G    | s     | —                                            | > 45 d; goal ≤ 30 d                                                          |
| `scrub_bytes_hashed_total`           | C    | bytes | —                                            | —                                                                            |
| `blobs_lost`                         | G    | 1     | `state` (awaiting, unrepairable)             | > 0: page                                                                    |
| `quarantine_objects`                 | G    | 1     | `reason`                                     | Rising                                                                       |
| `ledger_faults`                      | G    | 1     | `kind`                                       | > 0: page                                                                    |
| `ledger_append_errors_total`         | C    | 1     | —                                            | Any                                                                          |
| `ledger_unsigned_entries`            | G    | 1     | —                                            | > 64 or older than 5 s (checkpoint rule)                                     |
| `receipts_issued_total`              | C    | 1     | —                                            | —                                                                            |
| `receipts_missing`                   | G    | 1     | —                                            | Indexed blob without one: > 0: page                                          |
| `receipt_signing_duration_seconds`   | H    | s     | —                                            | tm                                                                           |
| `verify_verdicts_total`              | C    | 1     | `verdict`, `deep`                            | `durable=false` > 0: investigate                                             |
| `job_last_success_timestamp_seconds` | G    | s     | `job` (gc, purge, scrub, scrub_deep, backup) | Age past its cadence ([](/design/server/storage/failure-matrix/#scheduling)) |
| `job_duration_seconds`               | G    | s     | `job`                                        | tm                                                                           |
| `retention_overdue_assets`           | G    | 1     | —                                            | Trash past its window and unpurged for 72 h                                  |
| `tls_or_key_expiry_seconds`          | G    | s     | `key` (tls, attestation)                     | < 14 d                                                                       |

## Client (Local Only)

Read through the diagnostics snapshot and `--json`. Never scraped or uploaded. Labels may name formats and classes, never an asset.

| Name                                     | Type | Unit  | Labels             | Target                                                                  |
| ---------------------------------------- | ---- | ----- | ------------------ | ----------------------------------------------------------------------- |
| Chain timings                            | H    | s     | `format`           | [](/development/performance/#upload-to-preview-chain) owns them         |
| `import_assets_total`                    | C    | 1     | `outcome`          | Failed share; tm                                                        |
| `import_stage_seconds`                   | H    | s     | `stage`, `format`  | tm                                                                      |
| `derivatives_deferred`                   | G    | 1     | `reason`           | —                                                                       |
| `derivative_bytes`                       | H    | bytes | `rung`, `format`   | tm ([](/design/protocol/transfer/image-latency/))                       |
| `upload_goodput_bytes_per_second`        | G    | B/s   | `connection_class` | tm                                                                      |
| `chunk_retries_total`                    | C    | 1     | `reason`           | tm                                                                      |
| `custody_lag_seconds`                    | H    | s     | —                  | Sealed to receipt; tm                                                   |
| `transfer_wait_seconds`                  | H    | s     | `class`            | Enqueue to first byte; tm                                               |
| `transfer_cancelled_total`               | C    | 1     | `class`, `stage`   | —                                                                       |
| `image_stage_seconds`                    | H    | s     | `surface`, `stage` | The image-latency budget                                                |
| `cache_hits_total`, `cache_misses_total` | C    | 1     | `rung`             | Hit share; tm                                                           |
| `client_findings`                        | G    | 1     | `code`             | [](/design/server/storage/failure-matrix/)                              |
| `cache_bytes`                            | G    | bytes | `rung`             | Within the budget                                                       |
| `integrity_rejections_total`             | C    | 1     | `state`            | Any is surfaced                                                         |
| `originals_unsafe`                       | G    | 1     | —                  | Assets with no durable verdict                                          |
| `sync_staleness_seconds`                 | G    | s     | —                  | The `sync_stale` rule                                                   |
| `staging_bytes`                          | G    | bytes | —                  | Within [](/design/apps/platform/background-transfer/#staging-directory) |
| `os_window_seconds`                      | H    | s     | `mechanism`, `end` | tm                                                                      |

## SLIs

| SLI              | Definition                                                    | Objective  |
| ---------------- | ------------------------------------------------------------- | ---------- |
| Availability     | Non-5xx share of non-bulk requests                            | to measure |
| Durability       | `blobs_lost{state="unrepairable"}` is 0                       | Always     |
| Ingest           | Share of sessions completed, of those that received all bytes | to measure |
| Receipt coverage | `receipts_missing` is 0                                       | Always     |

Uptime is measured from outside. A process cannot report its own absence.

## Validation

- **Catalogue (unit).** The registry's names, types, units and labels equal this page's tables; a drift fails.
- **Cardinality (unit).** Random requests, ids and headers never create a series outside the closed sets.
- **No subject (property).** No planted id, address, filename or User-Agent appears in the output.
- **Refusal (unit).** A non-loopback listener with no token refuses to start.
- **No upload (E2E).** A client session opens no connection other than to its configured servers.

## Open Decisions

1. Pull endpoint (proposed), or an OTLP push exporter. Push needs an outbound destination and more configuration.
2. `backup` success is an operator-written job marker; Capsule cannot observe the backup itself.
3. Whether account and asset totals are exposed at all on a single-user server.
