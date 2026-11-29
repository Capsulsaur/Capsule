---
title: Background Transfer
description: What transfers on each platform when the app is not in front, and how staged requests run where client code cannot
maturity: tentative
audit: none
---

Transfer outside the foreground. **Where it lives:** request building, staging and reconcile in `capsule-sdk`, over `capsule-sdk::upload` and `capsule-sdk::net`; each app holds only an OS adapter. **Public surface:** the request spec, the staging directory and the upload capability below. **Status: Planned**, all of it. Until it ships, transfers run while the app is in the foreground ([](/design/clients/#platform-limitations)).

**Defers to:** [](/design/transfer/upload/) (grid, sessions), [](/design/networking/#admission-and-priority) (cost and power admission), [](/design/authentication/) (tokens), [](/design/transfer/durability/#verify-before-destroy) (release), [](/design/sync/#synchronization-criteria).

## Invariants

1. An OS window is an optimisation. Losing any window loses no data and no acknowledged byte.
2. Plaintext, file keys and AMKs never enter an OS transfer daemon, its request or its staging file.
3. Native code never builds a request. The daemon's report is a hint; `HEAD` is the truth.
4. No queued request depends on an access token.

## Platform Matrix

"Core runs" means the Rust range-grid client executes in the window.

| Platform          | Mechanism                                                                                                                                             | Budget                                                                                                                                                                                                                                                                | Core runs                  | User-visible limit                                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------ |
| Linux/Windows CLI | The process, or the user's timer or service unit                                                                                                      | None from the OS                                                                                                                                                                                                                                                      | Yes                        | Stops at logout or sleep unless installed as a service                   |
| macOS             | Login item or agent ([`SMAppService`](https://developer.apple.com/documentation/servicemanagement/smappservice))                                      | None fixed; self-throttled                                                                                                                                                                                                                                            | Yes                        | Needs user approval; stops during sleep                                  |
| iOS, small        | [`BGAppRefreshTask`](https://developer.apple.com/documentation/backgroundtasks/bgapprefreshtask)                                                      | [Up to 30 s](https://developer.apple.com/documentation/backgroundtasks/choosing-background-strategies-for-your-app); time chosen by the OS                                                                                                                            | Yes                        | None for days is possible                                                |
| iOS, bulk         | [`BGProcessingTask`](https://developer.apple.com/documentation/backgroundtasks/bgprocessingtask)                                                      | Minutes; interruptible                                                                                                                                                                                                                                                | Yes                        | Mostly idle, often overnight                                             |
| iOS, user-started | [`BGContinuedProcessingTask`](https://developer.apple.com/documentation/backgroundtasks/performing-long-running-tasks-on-ios-and-ipados) (iOS 26)     | Until done, cancelled or reclaimed; must report progress                                                                                                                                                                                                              | Yes                        | Live Activity with Cancel; iOS and iPadOS only, starts in the foreground |
| iOS, suspended    | [Background `URLSession`](https://developer.apple.com/documentation/foundation/downloading-files-in-the-background)                                   | OS discretion; file uploads only; relaunches are rate-limited                                                                                                                                                                                                         | **No**                     | Force-quit cancels everything                                            |
| iOS, capture      | [](#photokit-upload-extension)                                                                                                                        | OS discretion, low memory                                                                                                                                                                                                                                             | Extension code only        | Full library access required                                             |
| Android, user     | [User-initiated data transfer job](https://developer.android.com/develop/background-work/background-tasks/uidt) (API 34); foreground service below it | Exempt from bucket quotas; ends on thermal, memory or constraint loss                                                                                                                                                                                                 | Yes                        | Notification; schedulable only while visible; Task Manager can stop it   |
| Android, auto     | WorkManager                                                                                                                                           | [Bucket quota](https://developer.android.com/topic/performance/power/power-details): 20 min/h active to 10 min/day rare. [Android 16](https://developer.android.com/about/versions/16/behavior-changes-all#job-quota-opt) also applies it to jobs begun while visible | Yes                        | OEM battery managers may stop it                                         |
| Web               | None. Service workers are ruled out ([](/design/clients/#web-client))                                                                                 | Tab lifetime                                                                                                                                                                                                                                                          | Only while the tab is open | A guest drop stops with its tab                                          |
| tvOS              | None: a limited viewer subset                                                                                                                         | Foreground                                                                                                                                                                                                                                                            | Foreground only            | No upload                                                                |

Every "Yes" row takes the ordinary path: sessions, ranges and `HEAD` reconcile, preempted at a chunk boundary.

## Staged Transfer

Used only by the two "No" or "extension" rows.

```mermaid title="Staged background upload"
sequenceDiagram
    participant C as Core
    participant S as Staging
    participant O as OS daemon
    participant V as Server
    C->>V: POST session (access token)
    V-->>C: upload id, expiry, upload capability
    C->>S: seal and fsync range bodies
    C->>O: request specs
    O->>V: PATCH ranges (capability)
    C->>V: on wake, HEAD
    C->>S: delete committed ranges
    C->>O: refill or cancel
```

### Request Spec

| Field       | Rule                                                                                  |
| ----------- | ------------------------------------------------------------------------------------- |
| `upload_id` | One session; never a session create                                                   |
| `method`    | `PATCH` only                                                                          |
| `url`       | The session URL on the lane's canonical origin                                        |
| `flags`     | Expensive and constrained access, from the admission answer                           |
| `headers`   | Offset, checksum, protocol date and capability, as the generated client would send    |
| `body_path` | A sealed file relative to the staging root, exactly one range                         |
| `not_after` | The session's remaining life at build time, less a margin; becomes the task's timeout |

- A redirect is a server error. The daemon [always follows redirects](https://developer.apple.com/documentation/foundation/downloading-files-in-the-background), so an upload route MUST NOT answer one.
- The task timeout is `not_after`, never the [7-day default](https://developer.apple.com/documentation/foundation/urlsessionconfiguration/timeoutintervalforresource): a session does not live that long ([](/design/transfer/upload/#session-lifetime-and-discard)).

### Staging Directory

| Property   | Contract                                                                                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Place      | `staging/` in the private library root, excluded from OS backup ([](/design/platform-integrations/#the-plaintext-boundary)). Ciphertext and specs. A spec holds the upload capability, a secret, and is deleted at any terminal state |
| Write      | Re-derive, check the chunk tags ([](/design/cryptography/encryption/#encryption-workflow)), write a temp file, fsync, rename, then hand it over                                                                                       |
| Protection | Readable after first unlock, so a locked device can send                                                                                                                                                                              |
| Quota      | 1 GiB or 5% of free space, whichever is less (to measure); stops at the client's disk floor                                                                                                                                           |
| Full       | Stop staging; never evict an original or cache entry for it                                                                                                                                                                           |
| Reclaim    | A file goes when `HEAD` reports its range committed, its session is gone, or no spec names it at startup                                                                                                                              |

### Upload Capability

| Property  | Contract                                                                                                                                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Issued    | On session create or by an authenticated refresh, on request                                                                                                                 |
| Scope     | `PATCH` and `HEAD` on one `upload_id`. No create, delete, read or list route. The last `PATCH` finalizes, so the capability is bound to the session's declared size and hash |
| Life      | The upload session's cap, never longer                                                                                                                                       |
| Bound to  | Account, device, token lineage, `upload_id`                                                                                                                                  |
| Revoked   | With the lineage or device, and at any terminal session state                                                                                                                |
| At server | Stored as a digest, so a leaked database holds no bearer secret                                                                                                              |

### In-Flight Cap

Per session: the advised `ranges` member. Per device: 64 queued tasks (to measure). Lowest gap first. Enforced by how many specs are handed over, since HTTP/2 defeats a connection limit. Batches are large and few: each relaunch [raises the daemon's delay](https://developer.apple.com/documentation/foundation/downloading-files-in-the-background).

## PhotoKit Upload Extension

`PHBackgroundResourceUploadExtension` on iOS 26.1, deprecated for `PHBackgroundResourceUploadJobExtension` on iOS and macOS 27 ([Apple](https://developer.apple.com/documentation/photokit/uploading-asset-resources-in-the-background)).

| Fact                                                                                                                           | Consequence                                       |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| A job pairs one `PHAssetResource` with one `URLRequest`; the **system** sends the resource                                     | No hook to encrypt it. Upload jobs send plaintext |
| Resumption is the [IETF draft](https://datatracker.ietf.org/doc/draft-ietf-httpbis-resumable-upload/) with `OPTIONS` and `104` | Not the Capsule protocol                          |
| Destination origin is fixed in `BackgroundUploadURLBase` in `Info.plist`                                                       | Incompatible with a server the user chooses       |
| Runs with a runtime limit and is terminated for excessive memory; neither number is published                                  | Sealing must stream and checkpoint                |
| Needs **full** library authorization                                                                                           | Unavailable in limited access                     |
| iOS 26.4 adds download-only jobs; the system may purge the result                                                              | Can pull an iCloud original local before sealing  |

> **Capsule MUST NOT create a PhotoKit upload job.**

Later it may be a trigger: a download-only job, then a bounded seal into `staging/`. That puts a sealing key in a second process, and whether the extension may read bytes and start a background `URLSession` is undocumented. Both block it.

## Interruptions

| Event                    | iOS                                                                                                                                                                                                                    | Android                                                                                                                | Reconcile                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Crash or OS kill         | Daemon continues; the session is re-adopted by identifier                                                                                                                                                              | Job rescheduled                                                                                                        | `HEAD` each session; drop committed ranges; refill                                            |
| Reboot                   | Not documented as guaranteed: assume lost                                                                                                                                                                              | Persisted work resumes                                                                                                 | The same                                                                                      |
| Force-quit or force-stop | [All tasks cancelled, no relaunch](https://developer.apple.com/documentation/foundation/urlsessionconfiguration/background(withidentifier:))                                                                           | [Stopped state](https://developer.android.com/about/versions/15/behavior-changes-all): no work until the user opens it | On next launch                                                                                |
| Session expired          | Task answers `404`                                                                                                                                                                                                     | The same                                                                                                               | New session; re-derive the same ciphertext with its tags checked, abort if the source changed |
| Low Power Mode           | Plan rules hold bulk ([](/design/networking/#path-snapshot))                                                                                                                                                           | The same                                                                                                               | Queued tasks are cancelled when the core next runs                                            |
| Low Data / Data Saver    | [`allowsConstrainedNetworkAccess = false`](https://developer.apple.com/documentation/foundation/urlsessionconfiguration/allowsconstrainednetworkaccess), `allowsExpensiveNetworkAccess = false`, wait for connectivity | `UNMETERED` constraint                                                                                                 | Flags are set per spec, because the core is not there to hold it                              |
| Limited photo access     | Only the selected assets are visible; capture backup is off and says why                                                                                                                                               | [Partial grant](https://developer.android.com/about/versions/14/changes/partial-photo-video-access): the same          | Never treat an unseen asset as deleted                                                        |

## Validation

- **Spec (unit).** Byte-identical to the generated client's `PATCH` except its authorization header; no field derives from plaintext or an access token.
- **Reconcile (unit).** A mock daemon reports success, failure and nothing, crossed with every committed set: the end state depends only on `HEAD`.
- **Quota and floor (unit).** Staging stops at each bound.
- **Force-quit, reboot, Low Data (manual, per device).**
- **Capability (smoke).** Every other route and `upload_id` is refused; revocation takes effect on the next request.

## Open Decisions

1. Upload capability as a PostgreSQL row (proposed) or a signed stateless token. The row revokes at once.
2. Staging quota and the 64-task cap: to measure.
