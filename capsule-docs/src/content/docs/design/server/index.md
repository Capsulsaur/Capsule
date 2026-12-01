---
title: Server
description: "The key-free server: storage, access, moderation and its runtime"
audit: none
---

`capsule-server` stores ciphertext and a key-free index, and serves them over REST. It never holds a key.

<!-- map:start -->

## Server Storage

**Modules:** `capsule-server/blob`, `capsule-server/gc`, `capsule-server/index`, `capsule-server/ledger`, `capsule-server/scrub`, `capsule-server/store`, `capsule-server/quota`, `capsule-server/attestation`, `capsule-server/verify`, `capsule-server/postgres`, `capsule-server/upload`, `capsule-server/sync`, `capsule-server/escrow`

| Page                                       | Owns                                 |
| ------------------------------------------ | ------------------------------------ |
| [](/design/filesystem/server/)             | Server filesystem; Required services |
| [](/design/quota/)                         | Quota accounting and enforcement     |
| [](/design/server/storage/failure-matrix/) | Failure classes                      |

## Server Access

**Modules:** `capsule-server/activity`, `capsule-server/album`, `capsule-server/auth`, `capsule-server/counter`, `capsule-server/directory`, `capsule-server/enrollment`, `capsule-server/membership`, `capsule-server/drop`, `capsule-server/share`, `capsule-server/discovery`

| Page                       | Owns                                                                       |
| -------------------------- | -------------------------------------------------------------------------- |
| [](/design/authorization/) | Lifecycle action set; Rate limits; Freshness gates; Server-side membership |
| [](/design/activity-log/)  | Account activity log                                                       |

## Moderation

**Modules:** `capsule-server/moderation`, `capsule-server/federation`

| Page                    | Owns                              |
| ----------------------- | --------------------------------- |
| [](/design/moderation/) | Moderation; Reporting; Blocklists |

## Server Runtime

**Modules:** `capsule-server/app`, `capsule-server/body`, `capsule-server/boot`, `capsule-server/cli`, `capsule-server/client_addr`, `capsule-server/config`, `capsule-server/health`, `capsule-server/limits`, `capsule-server/negotiation`, `capsule-server/openapi`, `capsule-server/problem`, `capsule-server/request_span`, `capsule-server/routes`, `capsule-server/serve`

| Page                                | Owns             |
| ----------------------------------- | ---------------- |
| [](/design/server/runtime/metrics/) | Metric catalogue |

<!-- map:end -->
