---
title: Server
description: "The key-free server: storage, access, moderation and its runtime"
audit: none
---

`capsule-server` stores ciphertext and a key-free index, and serves them over REST. It never holds a key.

<!-- map:start -->

## Server Storage

| Page                                       | Owns                                 |
| ------------------------------------------ | ------------------------------------ |
| [](/design/filesystem/server/)             | Server filesystem; Required services |
| [](/design/quota/)                         | Quota accounting and enforcement     |
| [](/design/server/storage/failure-matrix/) | Failure classes                      |

## Server Access

| Page                       | Owns                                                                       |
| -------------------------- | -------------------------------------------------------------------------- |
| [](/design/authorization/) | Lifecycle action set; Rate limits; Freshness gates; Server-side membership |
| [](/design/activity-log/)  | Account activity log                                                       |

## Moderation

| Page                    | Owns                              |
| ----------------------- | --------------------------------- |
| [](/design/moderation/) | Moderation; Reporting; Blocklists |

## Server Runtime

| Page                                | Owns             |
| ----------------------------------- | ---------------- |
| [](/design/server/runtime/metrics/) | Metric catalogue |

<!-- map:end -->
