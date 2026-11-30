---
title: Sync
description: The metadata sync feed — cursors, anti-rewind, stale-revival detection, auto-sync criteria and background execution
audit: none
---

The sync feed tells a client **what changed**; the [](/design/transfer/) moves the bytes. A client never polls assets individually: it holds one opaque cursor and reads everything after it. Server: `capsule-server::sync`; client: `capsule-sdk::sync`, applied by `capsule-library::lifecycle::sync_apply`.

## Discovering What Changed

- **F1.** `GET /v1/sync` returns a page of asset changes (create, update, delete) after a cursor, with the next cursor ([](/reference/api/sync/)).
- **F2.** With `album_id`, it returns one shared album's page to its owner, a current roster member, or a federated peer holding a capability for that album. Anyone else is refused `403 error.sync.album_access_denied`, and a peer naming another album `403 error.federation.audience_mismatch`.
- **F3.** A member's album page starts at the album's first entry whatever epoch they joined at: what they can decrypt is the MLS `Welcome`'s decision, not the feed's.
- **F4.** Each entry carries:
  - the signed manifest, **the exact bytes uploaded** as the provenance blob, never re-encoded;
  - the small encrypted metadata blob;
  - the blob manifest (content hashes of the original and derivatives);
  - each derivative tier's signed `DerivativeManifest`, verbatim;
  - `original_held`, the derived awaiting-original fact ([](/design/transfer/download/#awaiting-original)).
- **F5.** An entry never carries original or derivative bytes. The client decrypts metadata, then decides what to fetch ([](/design/transfer/download/)).

A delete carries its signed manifest, the `delete` record whose `retention_until` closes the asset's retention window ([](/design/organization/#retention-window)). Applying a deletion needs nothing more; restoring one does:

- **D1. Owner's feed.** The entry also names what a **restore** needs: the asset's live metadata blob and its original, with `original_held` as for a live asset. It names no derivative and no derivative manifest, because the restore's own entry names them again.
- **D2. First seen at its delete.** A device that first sees the asset at its delete fetches the asset's earlier records, that metadata blob and that original, adopts the asset from its create, and can sign the `trash-restore`. The server serves them to the asset's readers until the window closes, then answers `410` ([](/design/transfer/download/#trash)).
- **D3. Window closed.** A device that does not hold the asset, and finds the window closed at the entry's `changed_at` or is answered `410` or `404` on the way, passes the delete rather than retrying it.
- **D4. Already held.** A device that holds the asset applies the delete against the chain and original it holds, fetching nothing.
- **D5. Album pages.** Every album page, an account's or a federation peer's, serves the delete with no metadata blob, no blob and `original_held: false`; an album page has one shape whoever reads it. A peer's puller binds a `delete` to no metadata blob. A puller served a delete naming a metadata blob anyway accepts the entry and fetches nothing for it.
- **D6. Restore from an album page.** A writer member's device that first sees the asset at its delete on an album page restores it from the records alone: the asset's live metadata blob is the one named by the newest record that binds a metadata blob, and the delete commits to the original and its size. The device fetches the asset's earlier records, then both blobs, and adopts the asset as from the owner's feed.
- **D7. Purged.** A purge drops the record with the rest of the asset's references, so a purged asset's delete entry carries no manifest, names no blob, and carries `purged: true` instead. The purge mints no new position: the flag rides the tombstone's existing entry, so a client that read the entry before the purge judges the window from the record it already holds.
- **D8.** `purged` is the only evidence of a purge a client acts on. A client records a peering tombstone for a delete whose window it has seen close, or whose entry is `purged`; a delete entry with neither stays in trash.
- **D9.** An absent manifest is never read as a purge: the server also omits it when the store cannot produce the blob, and a server that predates the record or the flag omits them on every tombstone.
- **D10.** The flag is additive and optional, and its absence reads as `false`.

### Cursor Authenticity and Anti-Rewind

- **C1.** The cursor is **MAC'd by the server** under a server-only key (`capsule-server::sync::cursor`). The tag covers, in order: the cursor's own bytes; the length-prefixed reader (the account, or the peer server for a federation pull); the scope (the caller's own feed, one album's page as read by an account, or that page as pulled by a peer), with the album id for both album scopes. Neither the reader nor the album is a cursor field.
- **C2.** A forged or mutated cursor, or one minted for another reader, another album or another scope, is refused, and the client re-syncs from zero.
- **C3.** The cursor carries the owner's **sync epoch**. After an index rebuild moves the epoch, an older cursor is refused with `409 error.sync.cursor_stale`. The client drops its cursor and its high-water marks, resyncs from zero, and keeps everything it holds, under three rules:
  - **C3.1.** The refusal and every page name the epoch. The client persists it beside its cursor and resyncs only to a higher one; an epoch that does not increase resets nothing and applies nothing. The number is the server's word, so it proves nothing by itself.
  - **C3.2.** The client keeps each asset's chain head across the resync, until the drain reaches the feed's head. An entry that is the held head is a no-op, one that descends from it applies (its record names the held head, or the walk back through the server's records meets it), and anything else is **kept as held**, surfaced, and re-announced. A purge ends an asset already deleted here and takes back nothing else.
  - **C3.3.** What the client holds that the resynced feed does not list, or lists behind the held head, it re-announces, deletions included: manifests only, which restore or advance the rows whose blobs the server still holds ([](/design/filesystem/server/#sync-epoch-and-client-re-announce)).
- **C4.** Every entry carries the album's `protocol_version` and a `sync_seq`, strictly increasing per album. Two sequences are minted in the transaction that publishes the change: the **album's**, under the album's lock, which every album page and its cursor carry, and the **owner's**, which only the owner's own feed and its cursor carry. An album's numbers are **gap-free to a member**: nothing outside the album consumes one, and no answer to a member or a peer, cursors and lifecycle responses included, contains an owner's number. The two numberings are not comparable, so a client keeps its high-water marks per feed. The client MUST keep verbatim, and never apply, an entry above its maximum known version, and MUST surface, never apply, a page whose `sync_seq` regresses against its high-water mark.
- **C5.** The two layers are independent: the MAC stops forgery, but only the client's high-water mark stops a server replaying its own older, valid cursor (the sync-cursor rewind class in [](/design/threat-model/scenarios/#damage-scenario--invariant-map)).
- **C6. An album page discloses index facts, not content.** A member who cannot decrypt older epochs still receives every entry's server-visible facts: the count of entries, ciphertext sizes, `content_type`, `changed_at`, the author device and the action history. This is accepted. The history policy ([](/design/cryptography/mls/)) bounds what a member can decrypt, never what the feed lists.
- **C7.** A feed manifest is verified with `verify_asset` ([](/design/cryptography/keys/#write-authorization)) over the bytes as received. Bytes that do not decode as a provenance record are quarantined as malformed.

## Stale-Revival Detection

The per-asset `prior_provenance_hash` chain ([](/design/cryptography/provenance/#provenance-of-library-modifications)) stops an old but validly signed manifest from resurrecting an asset tombstoned later, at two layers:

- **R1. Client.** Each device stores `latest_provenance_hash` per asset. A manifest from sync, federation, peering or backup restore whose chain is behind it is quarantined as stale state ([](/design/threat-model/scenarios/#quarantine-surfaces)).
- **R2. Server.** The server stores the same value and rejects any non-`create` manifest whose `prior_provenance_hash` does not match ([](/design/threat-model/validation/#server-side-validation-invariants)).

## Synchronization Scope

- **S1. New local content** is uploaded with its metadata and derivatives, in the order the upload policy sets ([](/design/transfer/upload/#upload-tiering-staged-uploads)).
- **S2. Modified or deleted content** updates metadata or tombstones.
- **S3. New remote content** is fetched per the library setting: metadata only, + thumbnails, or + thumbnails + original. The original is otherwise on demand.

## Auto Syncing

- **A1.** On mobile, auto sync uploads new assets and pulls others' assets. When a check fires, the client reconciles all pending uploads and downloads while the criteria hold, and re-evaluates if conditions change mid-transfer.

### Synchronization Criteria

- **A2. Small reconciliation** (feed pages, metadata-only deltas, index-tier records): any usable connection class, metered and constrained included.
- **A3. Large reconciliation** (bulk uploads, original-tier downloads, streaming import): `unmetered` only, unless the user consents.
- **A4.** These are the defaults of the per-class admission policy, which owns the rule and the user's overrides ([](/design/networking/#admission-and-priority)).

### Platform Limitations

- **A5.** Auto sync is offered only on platforms that expose what it needs, such as metered-connection detection, and is not implemented elsewhere.

### Background Execution

Background and OS-scheduled transfer are post-v1 ([](/design/clients/#platform-limitations)); v1 transfers run while the app is in the foreground. Any background transfer is held to:

- **B1. Requests are self-contained.** Every chunk `PATCH` and `Range` `GET` is complete in its URL, headers and a body the core has written to a file before queuing it. An OS transfer daemon can run it while the Rust core is suspended, and the core reconciles from server truth when it wakes.
- **B2. Queued requests outlive the access token.** No request the OS queues may depend on an access token. The credential that replaces it is specified with background transfer in [](/design/authentication/).
- **B3. Rust builds, the OS ships.** Where the OS daemon, not the app, runs the transfer, the core seals the chunks to files and builds each request with the generated client ([](/design/networking/#one-http-stack)): URL, method, headers and body file. Native code only hands that spec to the daemon. No native code builds a request, holds a key or sees plaintext.

Per platform:

| #   | Platform    | Work                                                       | Mechanism                                                                                                                                                                                                                        |
| --- | ----------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B4  | **iOS**     | Small                                                      | `BGAppRefreshTask`; core in process                                                                                                                                                                                              |
| B5  | **iOS**     | Automatic large                                            | `BGProcessingTask` with network (and power for very large batches); core in process                                                                                                                                              |
| B6  | **iOS**     | A large job the user started (an import, a force sync)     | `BGContinuedProcessingTask`, which shows its progress and lets the user cancel it ([](/design/platform-integrations/)); core in process                                                                                          |
| B7  | **iOS**     | Uploads that must continue while the app is suspended      | A background `URLSession` runs the request specs the core wrote and reports each one's completion when the app next wakes. The core then reads server truth (`HEAD`, the committed set) instead of trusting the daemon's report. |
| B8  | **Android** | Automatic                                                  | `WorkManager` with explicit constraints (`UNMETERED` for large, `CONNECTED` for small, battery-not-low)                                                                                                                          |
| B9  | **Android** | A transfer the user started (a backup, a large force sync) | A user-initiated data transfer job on Android 14 and later ([](/design/platform-integrations/)); a foreground service on earlier versions                                                                                        |
| B10 | **Desktop** | All                                                        | Self-throttled with the maintenance gating rules ([](/design/filesystem/maintenance/#content-validation-expensive-scheduled))                                                                                                    |

- **B11.** On Android the core runs in process in both cases, so its requests leave through the generated client like any other.
- **B12. All platforms.** Every window is preemptible: an OS kill loses at most the chunks in flight, uploads resume from the server's committed set and downloads via `Range`, and there is no "must finish" state. Retries follow the bulk-transfer policy class ([](/design/networking/#retry-policy-classes)).

### Notifications

- **N1.** After **two weeks** without a completed sync while changes remain un-synced (including originals pending under a staged policy), the client offers a one-tap **force sync now** that ignores the connection criteria with consent, routing through re-authentication if the session has lapsed ([](/design/authentication/#sliding-inactivity-expiry)).
- **N2.** This is the `sync_stale` alert class ([](/design/notifications/#alert-classes)), pre-armed so it fires on a device the OS never schedules ([](/design/notifications/#the-pre-arm-rule)). [](/design/notifications/) owns delivery and snoozing.

## Known Gaps

- C3.1 and C3.2 are the Rust `SyncState`'s and the CLI's. The native bindings' `sync_pull` and the web client keep a cursor and no epoch or held heads; what they apply is still refused by the library when it is older than what it holds (R1).
- The CLI's feed catalog records a head from the record the feed served, checked for its chain link and its asset and not for its signatures, which need the library's keys. The library verifies every record it applies (C7).
- A server can always withhold: an asset it never serves, and a `delete` made elsewhere that it drops, are indistinguishable from ones never made.
