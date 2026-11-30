---
title: Asset Organization
description: Albums (container and view), default-album resolution, asset stacks, and trash retention
audit: none
---

- **G1.** **Stacks**, culling, hiding and trash are metadata-only and never touch asset bytes.
- **G2.** The load-bearing security piece is `retention_until`, signed into the `delete` manifest so a hostile server cannot accelerate purges.

## Albums

- **A1.** **Container albums** ([](#container-albums)) are the real cryptographic unit. Every asset belongs to exactly one.
- **A2.** **View albums** ([](#system--smart-albums-views)) are derived, key-free presentations, computed client-side; they own no assets.

### Container Albums

- **C1.** A container album is the **sharing and access-control boundary** and _is_ an MLS group. [](/design/cryptography/keys/) and [](/design/cryptography/mls/) own its keys and membership operations, and [](/design/filesystem/server/) its storage shape. This section owns the interaction surface.
- **C2. Moves are idempotent.** A move is a signed lifecycle action naming `(asset, target album, epoch)`. A replay finds the target state and no-ops, and concurrent moves resolve by MLS commit order ([](/design/metadata/#grouping-convergence-requirement)).
- **C3.** **Roles** are read (AMK), write (AMK + write-tier key) or admin (also admin-tier key), delivered over MLS ([](/design/cryptography/keys/#album-master-keys-amks)).
- **C4.** A role change is an MLS commit and bumps the AMK epoch.
- **C5.** **Invite and join** is an MLS `Add` for all of the invitee's verified devices ([](/design/cryptography/keys/#device-directory)), whose `Welcome` delivers AMKs per `history_policy` ([](/design/cryptography/mls/#history-delivery-for-new-joiners)). Remote users also get a federation capability ([](/design/federation/#federation-capabilities)); non-account recipients use a share link ([](/design/share-links/)). Removal is an MLS `Remove` + epoch bump. Pending the MLS implementation.
- **C6.** **Album policy** (`history_policy`, `protocol_version` pin, default `retention_until`) is fixed at creation and changed only by an album upgrade ceremony ([](/design/versioning/#album-upgrade-ceremony)).

### The Default Album

- **D1.** Every owner has a nameless, otherwise ordinary **default album** from first-device enrollment ([](/design/device-enrollment/#first-device-enrollment)) onward, so an import always has a container to land in.
- **D2. Stored id.** Its album id is derived once, at account creation, from the account's first master key (an identifier, not a key), and stored from then on: sealed beside the identity key, so any of the owner's devices, a recovering one included, reads it rather than computing it ([](/design/cryptography/keys/#key-chain)). Nothing re-derives it: after a master-key rotation the derivation would name a different, empty album.
- **D3. Designation is a server-side pointer.** The current default is a non-secret `default_album_id` on the owner record ([](/design/filesystem/server/#ownership-partitioning-and-quota)), defaulting to the stored default album.
- **D4.** The pointer is not security-bearing, since writes still need album write capability (invariant 6 of [](/design/threat-model/validation/#server-side-validation-invariants)).
- **D5. Always a container.** `resolve_default_album(context)` never returns a view. The import planner ([](/design/import/pipeline/#plan--confirm)) uses it when the user picks no album.
- **D6. Undeletable while designated.** The user must repoint first.

#### Scope Grammar (Local Source → Album Mapping)

- **M1.** A **scope** is the canonical identity of an import source:

```rust
Scope {
  platform:    PlatformTag,     // closed enum (shared with device cohorts)
  source_kind: SourceKind,      // closed enum: camera_roll | screenshots | app_collection | folder | watched_dir | removable_volume
  locator:     String,          // canonical, per the table below
}
// scope_id = SHA-256( canonical-CBOR([ "capsule-import-scope/v1", platform, source_kind, locator ]) )
```

- **M2.** `scope_id` is deterministic, so same-platform devices agree. Locators are chosen for stability across reinstall:

| Platform | Source                                      | Canonical locator                                               | Notes                                                                |
| -------- | ------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------- |
| iOS      | camera roll / screenshots / user collection | smart-album subtype name, or the collection's `localIdentifier` | `localIdentifier` is per-device; cross-device only via override rows |
| Android  | MediaStore bucket                           | **relative path** (`DCIM/Camera`)                               | never `BUCKET_ID` (differs across devices and OS versions)           |
| Desktop  | folder / watched dir                        | canonicalized path (symlinks resolved)                          |                                                                      |
| Any      | removable volume                            | volume UUID + relative path                                     | stable across mount points                                           |

- **M3.** **Resolution order** (first match wins): explicit user pick → `scope_id` override row → per-`SourceKind` default row → `default_album_id` pointer → the stored default album id ([](#the-default-album)).
- **M4.** The planner records which rule fired.
- **M5.** **Rows** (`scope_overrides`, `source_kind_defaults`) live in the library-settings document ([](/design/metadata/#the-library-settings-document)), E2E-encrypted, LWW per key.
- **M6.** **Unmapped sources ask once**, and the answer becomes the scope's override row.
- **M7.** Automated imports never invent destinations.
- **M8.** v1 ships only explicit pick → pointer → stored default album; the override and default rows are deferred with the library-settings document.

### Album Order and Recency

- **O1.** Every native app and the CLI list container albums in one order, computed once in `capsule-library`, which the CLI links directly and the native apps reach through the FFI.
- **O2.** No app sorts albums on its own.
- **O3. Most recent asset first.** An album ranks by the latest effective capture time ([](/design/metadata/#as-imported-and-user-values)) among its assets that are neither hidden nor trashed. An album with no such asset ranks by its own creation time.
- **O4.** Ties break by ascending `album_id`.
- **O5. What ranks.** Albums shared by another owner rank like the user's own, and smart and aggregated albums rank by their members.
- **O6.** The system albums (All, Trash) and the Hidden view are listed apart from that order.
- **O7. The web client is the exception.** It holds no keys in v1, so it cannot read capture times and keeps its key-free order from the sync feed until in-browser decrypt lands.
- **O8. Derived, never stored.** Recency is a query over the local index ([](/design/filesystem/client/#local-index-staleness)), so imports, moves, deletes, restores and capture-date edits change it with nothing extra to keep in step.
- **O9. Not on the server.** Capture times are inside the encrypted metadata, so the server cannot compute album recency and is never asked to.
- **O10. No viewing history.** Albums record no viewing or opening time, synced or on the server.
- **O11.** Any state a later "recently viewed" view needs is per-device and local only.

### System & Smart Albums (Views)

- **W1.** Views are computed client-side from the local index ([](/design/filesystem/client/#local-index-staleness)). A view is **not** an MLS group, holds **no** AMK, owns no assets and is **not** a sharing boundary.
- **W2.** The aggregated federated album ([](/design/federation/#federated-shared-albums-aggregated-albums)) is a view.
- **W3.** **System albums** are **All** (every visible asset) and Trash ([](#recycling)).
- **W4.** **Smart albums** are user-defined predicates over sidecar and AI fields. Membership is **computed, never stored**, so editing a definition or asset moves and re-encrypts nothing.
- **W5.** Definitions are carried in the library-settings document ([](/design/metadata/#the-library-settings-document)); this doc owns their shape.
- **W6. A saved search is a smart album.** The search grammar compiles into this predicate tree ([](/design/search/#compiling-to-a-predicate)), so saving a search stores the predicate the live search ran, and opening a smart album in search shows it as the same chips.

#### Smart-Album Definition Schema

- **P1.** **Deferred post-v1** with the library-settings document; System views ship in v1. Normative as written.
- **P2.** Today only the `tags_user` `contains` term is evaluated (`capsule-core::sidecar::smart_album`).
- **P3.** The grammar is closed, versioned and declarative: definitions sync to every device, so they must evaluate identically and carry no code, regex or unbounded input.

```rust
SmartAlbumDefinition {
  smart_album_id:   UUIDv7,
  predicate_schema: u16,              // currently 1; a later value gates evaluation on older clients
  display_name:     Lww<String>,      // ≤ 256 bytes
  predicate:        Predicate,
  sort:             Option<SortSpec>, // closed key set; default (capture_time, desc)
}

Predicate =                           // depth ≤ 8, ≤ 64 terms total
  | All(Vec<Predicate>)               // AND — empty ⇒ matches every asset
  | Any(Vec<Predicate>)               // OR  — empty ⇒ matches none
  | Not(Box<Predicate>)
  | Term(Term)

Term { field: QueryField, op: Operator, operand: Operand }  // operand shape fixed by (field, op)
```

- **P4.** Every field reads the asset's **effective** value: the user's register if written, else the as-imported field ([](/design/metadata/#as-imported-and-user-values)).

| Class        | Fields                                                                                                                                                                                          | Valid operators                            | Operand                                                                                                                                                             |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| temporal     | `capture_time`, `import_time`                                                                                                                                                                   | `before`, `after`, `in_range`              | RFC 3339 full-date or date-time (half-open `[start, end)` for `in_range`). Without an offset it compares the capture's local wall-clock time; with one, the instant |
| enum         | `content_type`, `media_kind` (`photo`\|`video`\|`live`), `media_subtype` ([](/design/metadata/#closed-enum-value-sets)), `gps.datum`                                                            | `eq`, `in`                                 | value(s) from the field's closed enum; `content_type` also accepts the named set `raw`                                                                              |
| numeric      | `rating`, `dimensions.width`, `dimensions.height`, `capture_settings.iso`, `capture_settings.focal_length_35mm`                                                                                 | `eq`, `gte`, `lte`, `in_range`             | `u32` (`[lo, hi]` for `in_range`)                                                                                                                                   |
| trinary/bool | `cull`, `hidden`                                                                                                                                                                                | `is`                                       | `pick`\|`neutral`\|`reject`; `true`\|`false`                                                                                                                        |
| set          | `tags_user`, `tags_ai`, `stack_type`, `people_cluster`, `album_id`, `device_id`                                                                                                                 | `contains`, `contains_any`, `contains_all` | ≤ 64 members, each ≤ 256 bytes                                                                                                                                      |
| text         | `text` (caption, labels at every level and recognised text), `camera` (`capture_settings.camera_make`, `camera_id.model`), `lens` (`capture_settings.lens_make`, `capture_settings.lens_model`) | `matches` (substring), `eq` (whole value)  | 1–256 bytes                                                                                                                                                         |
| spatial      | `gps`                                                                                                                                                                                           | `within`, `near`                           | `within`: south, west, north, east in WGS-84 degrees (west > east crosses the antimeridian); `near`: a WGS-84 point and a radius of 1 m–20,000 km                   |
| presence     | `gps`, `caption`, `tags_user`, `camera_id`, `capture_settings`                                                                                                                                  | `exists`                                   | `bool`                                                                                                                                                              |

- **P5. Closed.** An unknown `field`/`op` or a mistyped `operand` is a **structural rejection**, not a tolerated unknown.
- **P6.** Extending the grammar needs a later `predicate_schema`, plus a sidecar-schema bump ([](/design/metadata/#schema-versioning-rules)) for a new sidecar field.
- **P7.** A newer `predicate_schema` is preserved verbatim and never evaluated.
- **P8. No local state.** A term names only synced data.
- **P9.** Search resolves names, places and fuzzy matches before saving ([](/design/search/#compiling-to-a-predicate)), so no term refers to a place-name cache, a suggester or an embedding, and semantic similarity is never a term.
- **P10. Text folding is pinned.** `text`, `camera` and `lens` compare after NFC normalization, Unicode default case folding and diacritic removal, using the tables of the Unicode version that `predicate_schema` names (Unicode 16.0 for schema 1).
- **P11.** A newer Unicode version is a new `predicate_schema`, so two devices never fold differently.
- **P12. Spatial terms are exact and pinned.** `within` and `near` evaluate on the location normalized to WGS-84 ([](/design/places/#the-location-index)), with geodesic distance on the WGS-84 ellipsoid, computed with the pure-Rust `libm` on every target.
- **P13.** A GCJ-02 location is normalized approximately and so can sit just inside or outside a boundary, but it does so the same way on every device.
- **P14.** **`hidden` is gated.** A definition with a `hidden is true` term is evaluated only in a context that passed the Hidden view's fresh-local-auth gate ([](#hidden-assets)). Elsewhere it matches nothing.
- **P15. AI terms.** `tags_ai` terms are evaluated against the current generation of the task that produces them, never a pinned release.
- **P16.** AI outputs from a superseded generation evaluate as excluded (AI staleness, [](/design/ai/#generation-cutover)), so a weight release moves an album to the new generation at cutover instead of emptying it.
- **P17.** A `people_cluster` term names a `person_id`, which survives model bumps ([](/design/people/#search-and-smart-albums)).
- **P18. Convergence.** The whole definition is one LWW register (a stamped `None` deletes it), so there is no partial-predicate merge.
- **P19.** Evaluation is a pure function of `(definition, decryptable assets)` in sorted `asset_id` order.
- **P20. Recognised text** is read from the synced, model-tagged derivative ([](/design/ai/#text-recognition)), never from a device's own unpublished recognition, so a saved search equals the live one.

## Asset Stacking

- **S1.** Stacks group related files (RAW+JPEG, bursts, live photos) by best-effort auto-detection. v1 auto-detects only RAW+JPEG (plus XMP sidecar attachment); manual stacking works for every type.
- **S2. Stacking is metadata-only.** A stack edit writes each member's `stack_membership` LWW register (leave = stamped `None`) and emits a `metadata-update` provenance record per asset.
- **S3.** A stack edit never deletes, rewrites or merges bytes; "best photo" is just `role = primary`.
- **S4.** Multi-asset edits are staged and committed atomically ([](/design/filesystem/maintenance/#atomic-writes-and-crash-recovery), [](/design/threat-model/validation/#atomicity-invariants)).

### Stack Membership Schema

```rust
StackMembership {
  stack_id:     UUIDv7,
  stack_type:   StackType,    // closed enum per protocol_version
  role:         StackRole,    // primary | member | proxy
  member_index: Option<u32>,  // burst sequence, chapter index
}
```

- **SM1.** A new stack type requires a later-dated `protocol_version`; the Rust enum is normative.

### Stack Types

- **ST1. Photography & mobile:** RAW + JPEG pair; burst (best photo in front); Live Photo (still + short clip, including an Android motion photo's extracted clip, [](/design/import/pipeline/)); portrait/depth (image + depth map); smart selection (AI-grouped near-duplicates, [](#near-duplicate-review)); edited copy (an original + an edited file another app saved beside it), which needs a later-dated `protocol_version`.
- **ST2. Technical & creative:** exposure bracketing (HDR); focus stack; pixel shift; panorama.
- **ST3. Video & audio:** proxy/optimized (master + proxy); chaptered video (e.g. `GOPR001.mp4`, `GOPR002.mp4`); dual-system audio (video + external WAV/AIFF).
- **ST4. Planned auto-detection.** Live Photos (by the platform's pairing identifier, or a motion photo's embedded clip) and edited copies (the platform's edit relationship, else a `-edited`/`_edited` sibling with the same capture time) are stacked at import, under the same metadata-only rule.

## Near-Duplicate Review

- **N1.** Near-duplicates (re-saves, resized copies, near-identical frames) are found from the synced semantic embeddings ([](/design/ai/#synced-embeddings)) and resolved in one review that never loses metadata.
- **N2. Grouping.** Assets of one library within the model's near-duplicate distance form a group.
- **N3.** Members of one stack are never grouped against each other.
- **N4.** Grouping is a pure function of `(embeddings, model_id, model_version)`.
- **N5. Keeper suggestion.** The largest original, then the most set user fields, then the earliest import. The user may pick another.
- **N6. Resolve.** Either stack the group (`smart selection`, keeper as `primary`), or keep one and trash the rest.
- **N7.** Trashed copies follow the retention window ([](#retention-window)); the review never purges.
- **N8. Merge into the keeper.** Before anything is trashed, the keeper receives, in one atomic batch:

| Field                    | Merge                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Container album          | Unchanged; the others' albums gain nothing, because a trashed copy's album keeps its own entry until purge |
| `tags_user`, labels      | Union                                                                                                      |
| `rating_lww`             | Maximum                                                                                                    |
| `caption_lww`            | The keeper's caption; every other distinct caption is appended to `superseded_captions`                    |
| `gps_user`               | Set only when every member's effective location agrees within 10 m                                         |
| `capture_timestamp_user` | Unchanged                                                                                                  |
| `hidden`                 | `true` if any member is hidden                                                                             |
| `cull`                   | Pick if any member is a pick                                                                               |

## Labels

- **L1.** Users attach free-form **labels** at four levels. Every level stores labels as an OR-set with `add_id` binding ([](/design/metadata/#add-id-binding)), so concurrent adds and removes from any number of devices converge deterministically, and every change is a signed `metadata-update`.

| Level                  | Where the labels live                                                        | Readable by               |
| ---------------------- | ---------------------------------------------------------------------------- | ------------------------- |
| **Asset**              | `tags_user` in the asset's sidecar ([](/design/metadata/#sidecar-schema-v1)) | the asset's album members |
| **Region** of an image | `regions` in the asset's sidecar, one OR-set per region                      | the asset's album members |
| **Stack**              | the stack's `StackDocV1`                                                     | the stack's album members |
| **Album**              | the album's `AlbumDocV1`                                                     | the album's members       |

- **L2.** **A label** is a Unicode string, NFC-normalized and trimmed, 1–256 bytes, case-preserving.
- **L3.** A label carries no hierarchy and no type; meaning is the user's.
- **L4. User and AI labels never mix.** AI suggestions live only in `tags_ai` and reach a user label only by an explicit promote ([](/design/metadata/#tag-provenance-and-namespacing)).
- **L5.** **A region** is a circle `{cx, cy, r}` or rectangle `{x, y, w, h}` in coordinates normalized to `[0, 1]` over the original's **display orientation** (after EXIF orientation), so it survives every derivative size.
- **L6.** A circle's centre is a fraction of width and height and its radius `r` a fraction of the shorter side, `min(width, height)`, so a circle is round on any aspect ratio.
- **L7.** A circle or rectangle lies wholly inside the image.
- **L8.** Each region has a UUIDv7 and its own labels OR-set, and deleting a region is a stamped `None` in its LWW register.
- **L9. Stack and album records.** `StackDocV1` (keyed by `stack_id`) and `AlbumDocV1` (keyed by `album_id`) are signed, versioned documents sealed under the album's current AMK, following the sidecar's rules: version first, unknown keys preserved under the signature, CRDT fields only.
- **L10.** `AlbumDocV1` also carries the album's name (LWW), so a restored or newly joined device sees it; the name follows the label rule at creation and at every rename.
- **L11.** On the device these label records are plaintext at rest like sidecars ([](/design/filesystem/client/#desktop-library-layout)).
- **L12.** Every member of a stack belongs to the same container album, and moving one member out removes it from the stack.
- **L13. Privacy.** Region labels can name people, so regions are stripped by default on export and from share links ([](/design/share-links/)), and kept only when the user opts in for that export ([](/design/metadata/#privacy-on-export)).
- **L14.** Asset, stack and album labels follow the same rule as captions.
- **L15. Search.** Smart-album `contains` predicates over `tags_user`, and the `text` term, match a label at any level attached to the asset: its own, its live regions', its stack's and its album's.
- **L16.** A deleted region's labels never match, and a stack's labels match only while the asset is a current member of that stack.
- **L17. Merge.** Asset, stack and album labels merge as OR-sets.
- **L18.** A region's register merges as a semilattice: deleting a region is final (its tombstone absorbs any concurrent or later edit, and a region id is never reused), and two live writes keep the later shape and the union of their labels.
- **L19.** Album names merge by LWW.
- **L20. Restore.** A backup artifact carries each album's and stack's record sealed under its AMK, so a restored device recovers album names and labels rather than showing `Recovered album`.

## Culling

- **U1.** Culling is a **trinary flag per asset**, `pick | neutral | reject`, in the sidecar's `cull` LWW register ([](/design/metadata/#sidecar-schema-v1)). `neutral` is the wire-absent default, and the flag is independent of the star `rating`.
- **U2. Workflow.** Flagging never touches bytes and is reversible.
- **U3.** The only destructive step is moving rejects to trash ([](#recycling)), soft per retention.
- **U4. Groups.** A stack has no flag of its own; its state is **derived** from members (all-rejected, any-pick, else mixed).
- **U5.** Flagging a collapsed stack writes each member atomically like any stack edit ([](#asset-stacking)).
- **U6. Sync.** Converges like every LWW field ([](/design/metadata/#grouping-convergence-requirement)).

### Culling UI

- **UI1.** Every native client's culling surface is built for speed without a pointer and for use without sight.
- **UI2. Keyboard first.** With a hardware keyboard attached, the whole pass works without a pointer: one key each for pick, neutral and reject, next and previous asset, expand and collapse a stack, and the reject sweep.
- **UI3.** A verdict advances to the next asset.
- **UI4.** Bindings are discoverable in the platform's usual way: the menu bar on macOS, the hold-⌘ shortcut overlay on iPadOS, an in-app shortcut list on iPhone, the keyboard shortcuts helper on Android.
- **UI5. Accessible.** Each verdict is also an accessibility action on the focused asset (VoiceOver and TalkBack custom actions), with no gesture as its only path.
- **UI6.** The asset's current flag and its position in the pass are announced.
- **UI7.** Flag state is never shown by colour alone.
- **UI8. Audited before it ships.** A culling surface passes each platform's full automated accessibility audit with no exclusions: `performAccessibilityAudit(for: .all)` on Apple platforms and the Compose UI accessibility checks on Android.

## Import Rules

- **I1.** A rule organizes assets automatically: a **trigger**, a **filter** and one or more **actions**. Rules run on a client; the server never evaluates one.
- **I2. Triggers.** An asset is imported; its embeddings become available ([](/design/ai/#synced-embeddings)); its recognised text becomes available ([](/design/ai/#text-recognition)).
- **I3. Filter.** A smart-album predicate ([](#smart-album-definition-schema)), evaluated on the triggering asset.
- **I4. Actions.** Add a label, move to a container album, hide, set a cull flag.
- **I5.** Each action is the ordinary signed operation the user could have performed, written by the device that ran the rule.
- **I6. Never destructive.** No action deletes, trashes or replaces bytes.
- **I7.** A run that would act on more than 500 assets pauses and asks.
- **I8. Preview.** Creating or editing a rule shows what it would do to the existing library as a dry run, and applies to existing assets only when the user confirms.
- **I9. Once per asset.** A rule acts on an asset once, recorded per `(rule_id, asset_id)` in the local index.
- **I10.** A rule's actions are idempotent, so two devices running the same rule converge on the same state.
- **I11. Storage.** Rules are a section of the library-settings document ([](/design/metadata/#the-library-settings-document)), one LWW register per `rule_id`.

## Hidden Assets

- **H1.** A `hidden` asset (sidecar LWW, wire-absent = visible) is excluded from default views (timeline, search, system views) and appears only in the Hidden view behind the fresh-local-auth gate (SR1 in [](/design/local-gallery/#security-requirements)).
- **H2.** Hiding is view-layer only, neither deletion nor access control: the asset keeps its album and keeps syncing.

## Recycling

- **R1.** Delete defaults to trash, a soft delete synced as a signed `delete` lifecycle record.
- **R2.** A hard delete happens only when the user empties trash, retention expires, or the user requests immediate deletion.
- **R3.** Deletion is a lifecycle action like any other ([](/design/cryptography/provenance/#provenance-of-library-modifications), [](/design/authorization/#the-closed-action-set)).

### Deletion State Machine

- **X1.** Deletion is owned entirely by `capsule-library`'s `Workspace` and reaches the apps through the FFI as verbs: delete, restore, purge and list trash.
- **X2.** An app holds no deletion or retention logic of its own and never writes the index row directly.
- **X3.** Live and Trashed are derived from the asset's signed chain, never stored on their own, so rebuilding the index reproduces them.
- **X4.** Purged is recorded as a tombstone only on the evidence [](/design/sync/#discovering-what-changed) names (the retention window seen closed, or a delete entry marked `purged`) or by this device's own purge.
- **X5.** Missing bytes are never read as a purge, because a device whose scope is metadata-only holds no bytes for a Trashed asset either.

```mermaid title="Deletion states"
stateDiagram-v2
  direction LR
  [*] --> Live
  Live --> Trashed: delete
  Trashed --> Live: restore, before retention_until
  Trashed --> Purged: purge (emptied, expired or immediate)
  Purged --> [*]
```

| From    | Verb    | To      | Record                                                                       | Refused when                                                          |
| ------- | ------- | ------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| live    | delete  | trashed | signed `delete` carrying `retention_until`                                   | never; a delete of a trashed asset signs nothing and keeps its window |
| trashed | restore | live    | signed `trash-restore`                                                       | now is at or after `retention_until`                                  |
| trashed | purge   | purged  | before `retention_until`, a signed shorter-retention `delete` re-issue first | the asset is not trashed: a purge never skips the trash               |

- **X6.** **Delete** appends a signed `delete` record carrying `retention_until`, then updates the index from it.
- **X7.** A delete that writes only the index is not a delete: it never syncs, and a rebuild brings the asset back.
- **X8.** **Expiry** is judged by the signed `retention_until`, on the device as on the server, never by when the local row changed. A late purge loses nothing; an early one can.
- **X9.** Every expiry and restore decision reads the `retention_until` of the asset's latest `delete` record, and a `delete` with no readable window never expires.
- **X10.** The device judges expiry exactly as [](/design/peering/#sync) does: only once a sync has drained the feed to its head, so a restore made on another device is applied first, and by the server's clock as that drain saw it (the latest `changed_at`), never its own. A device clock running ahead would purge early, and its tombstone would then refuse a restore the server accepted in time.
- **X11.** The device never purges on expiry an asset whose `delete` the server has not indexed (a held delete, below), since the server has no window running for it; only the user's own purge removes that asset.
- **X12.** A device that cannot drain the feed does not purge on expiry. A device that never signed in has no drained feed, so its trash empties only when the user purges.
- **X13.** **Purge** before `retention_until` (emptying the trash, or immediate deletion) first appends the signed shorter-retention re-issue the retention window ([](#retention-window)) requires, so the chain and the server agree that the purge is due.
- **X14.** Purge then removes the original, the sidecar, every derivative and cache entry, and the index row, including its stack memberships.
- **X15.** The provenance file stays as the tombstone-with-history ([](/design/filesystem/client/)).
- **X16.** The kept chain is the peering tombstone itself: no other file records a purge, whether this device purged by its own decision or on the evidence [](/design/sync/#discovering-what-changed) names, so an index rebuild reproduces Purged from the provenance file alone.
- **X17. Tombstone.** A kept chain headed by a `delete` with no sidecar and no original beside it is the library's peering tombstone.
- **X18.** The workspace reads it back on open, holds the asset at that head, and refuses any backup or peer copy of it.
- **X19.** The tombstone's head is also the re-issue an early purge must deliver, so a failed delivery is resent from it.
- **X20.** A chain with a lost sidecar and any other head is damage, not a purge.
- **X21. An upload in flight is redacted.** Deleting an asset whose upload has not finished aborts this device's open upload sessions for it, drops its pending tiers ([](/design/transfer/upload/#upload-tiering-staged-uploads)), and removes it from this device's upload queue on every server it was queued for. A restore returns it to Live, and so to the queue.
- **X22.** Every device redacts the same way: a device that learns of the delete over peering ([](/design/peering/#sync)) holds the asset Trashed, so it uploads no create of it either.
- **X23.** No device uploads an asset in the trash only so that its delete can follow.
- **X24. Held records.** The server never sees a lifecycle record for an asset it has not indexed ([](/design/peering/#delegation)).
- **X25.** A lifecycle record goes to the server only once the server's feed lists the asset, whichever device uploaded its create.
- **X26.** The record then goes as every record after the head the server holds, in chain order, so the `delete` supersedes the create and each later record chains onto the one before.
- **X27.** Until the feed lists it, the record is held and travels to the user's other devices over peering, and any device holding the chain sends it once the create is indexed.
- **X28.** If the create never reaches the server, no record after it does either.
- **X29. An upload carries the create.** The server takes nothing but a `create` through an upload, so whatever an asset's chain holds when it is uploaded, the upload carries its `create` record, and every record after it is a held record, Live asset or Trashed. A push sends them once its own uploads are done and a fresh drain lists the create.
  - **X29.1.** The create carries the exact sealed metadata blob it binds, which cannot be sealed again. So the first edit that replaces that blob keeps a copy of it beside the chain, in the capture-month shard, for the asset's life; only a purge removes it. An asset edited before its first upload therefore uploads its create with the create's blob, and its edits follow as held records.
  - **X29.2.** A library edited before it kept that copy cannot upload such a create, and the upload is refused before any byte is sent.
  - **X29.3.** Where the server already holds the create (the feed lists the asset and holds its original) and an edit has superseded its blob, nothing of it is left to upload, so the push skips it rather than failing and sends only the records after it.
- **X30. Where held records live.** In the asset's own provenance chain, the only thing any delivery sends from.
- **X31.** The delegation ledger ([](/design/peering/#delegation)) keeps a copy of a delegated asset's stretch only to know which assets wait on a hand-off's custody; once it releases them, they are delivered like any other.
- **X32.** Every delivery compares the chain with the head a fresh feed drain names and sends only what the server lacks, so losing the upload queue, the delegation ledger or the index loses nothing, and a stretch one command delivered is not sent again by another.
- **X33.** A purge keeps the chain as the tombstone, so a held `delete`, and the shorter-retention re-issue an early purge appends, outlive the purge and are sent from the tombstone if the create is indexed later. The server then purges by that re-issued window.
- **X34.** **A restore while the delete is held** is sent after the delete it undoes, in the same delivery.
- **X35.** A restore that undoes a held delete whose `retention_until` has passed is never sent, and neither is the delete or anything after them. Whether the window has passed is judged by the later of the device's clock and the latest server `changed_at` the drain saw. The server keeps the asset Live at the head it holds, and the library keeps every record. The chain is hash-linked, so a later delete of the asset never reaches the server either: it stays Live there, and only the library's trash holds it.
- **X36. Redaction never weakens what keeps data safe.** The local original stays pinned exactly as an unredacted staged upload pins it, until T2 is custody-confirmed or the asset's purge.
- **X37.** A restore of an asset whose delete is still held, made before `retention_until` by the device's clock, is never lost because the held records reached the server late.

### Retention Window

- **T1.** `retention_until` is **signed into the `delete` manifest** at delete time, in its server-visible envelope, so the keyless purge worker enforces it against the server's trusted clock ([](/design/filesystem/server/#postgresql-what-the-server-knows)).
- **T2.** The default is 30 days, extendable per delete or album policy.
- **T3.** The server **cannot accelerate** a purge: a hard purge before `retention_until` is rejected, whatever the server config.
- **T4.** The server **cannot delay** a purge beyond a user-issued `trash-restore` or signed shorter-retention re-issue.
- **T5.** `trash-restore` before `retention_until` recovers the asset and appends a record; the delete manifest stays in the chain.
- **T6.** A `trash-restore` the server accepts at or after `retention_until`, by the same trusted clock, is refused `409 error.upload.retention_elapsed` and writes nothing, whether or not the purge has run.
- **T7.** A purged asset cannot be restored.
- **T8.** A restore that reaches the asset after its purge committed is refused the same way, even if the server accepted it just before the window closed. No restore ever meets a purged row, and a refused one leaves the asset in the trash until the purge.

## Known Gaps

- Auto-detection covers only RAW+JPEG; Live Photo, motion-photo and edited-copy detection are not implemented, and the edited-copy stack type does not exist.
- Near-duplicate review and import rules are not implemented; both wait on synced embeddings, and rules on the library-settings document ([#1454](https://github.com/Capsulsaurus/Capsule/issues/1454)).

## Validation

- **V1.** Each rule above is a unit or smoke test. Notably, under a mocked clock purge is refused before `retention_until` and `trash-restore` at or after it, and smart-album evaluation is byte-identical across platforms.
- **V2.** A near-duplicate resolution applies the merge table before any trash and never purges.
- **V3.** An import rule never deletes, pauses past its cap, and acts once per asset however many devices run it.
