---
title: Metadata
description: The CBOR sidecar schema v1, the CRDT semantics for collaborative metadata, identifiers, and geolocation
audit: none
---

The CBOR sidecar is the canonical metadata record for every asset, plaintext and local only ([](/design/filesystem/client/)). This page is its **single source of truth**.

- **G1.** Every implementation MUST encode the sidecar byte-for-byte as specified, or cross-peer signatures break.
- **G2.** Other docs name fields and never re-declare them.
- **G3.** Rawshift extracts media metadata and Capsule maps it into these fields. Chromahash is called directly, never through Rawshift.

## Sidecar Schema v1

```rust
SidecarV1 {
  sidecar_schema:        u16,             // FIELD 0 — readable before parsing the rest. Currently 1.
  crypto_suite_id:       u16,             // matches the asset's manifest; see Cryptography
  uuid:                  UUIDv7,
  hash:                  bytes,           // canonical plaintext digest; algorithm + length fixed by crypto_suite_id
  capture_timestamp:     RFC3339,         // A1
  capture_timestamp_user: Lww<RFC3339>,   // A2
  import_timestamp:      RFC3339,
  content_type:          String,          // closed enum, below
  dimensions:            Option<{ width: u32, height: u32 }>,
  media_subtype:         Option<MediaSubtype>,     // as imported; wire-absent when none (E3)
  original_filename:     Option<String>,           // wire-absent when unknown (N1–N5)

  // display placeholder (see Thumbnails — LQIP)
  lqip:                  Option<{ chromahash: bytes, format_version: u16, dominant_color: [u8; 3] }>,

  // collaborative metadata (see Collaborative Metadata)
  tags_user:             OR_set<(tag: String, add_id)>,
  tags_ai:               OR_set<(tag: String, add_id, model_id: String, model_version: String)>,
  caption_lww:           Option<{ value: String, ts: RFC3339, by: device_id }>,  // value ≤ 4096 bytes; ts and by are audit-only
  superseded_captions:   Vec<{ value: String, written_by: device_id, ts: RFC3339 }>,  // ≤ 16
  rating_lww:            Option<{ value: u8, ts: RFC3339, by: device_id }>,
  sensitivity_ai:        Lww<Option<{ flagged: bool, model_id: String, model_version: String }>>,  // AI-only; wire-absent when never written

  // organization (semantics owned by Asset Organization); LWW, wire-absent when never written
  stack_membership:      Lww<Option<StackMembership>>,  // leave = a stamped None
  regions:               Map<UUIDv7, Lww<Option<Region>>>,  // labelled image regions; delete = a stamped None, final
  cull:                  Lww<CullFlag>,                 // pick | neutral | reject
  hidden:                Lww<bool>,
  edits:                 Lww<Option<EditRecipe>>,  // R1–R5; wire-absent when never written

  // identifiers (Privacy on Export applies)
  camera_id:             Option<{ model: String, serial: String }>,  // EXIF Model and BodySerialNumber; serial "" when absent
  device_id:             UUIDv4,
  session_id:            UUIDv7,

  // geolocation (Privacy on Export applies to both)
  gps:                   Option<Gps>,     // A1
  gps_capture:           Option<GpsCapture>,  // A7; wire-absent when the original records none
  gps_user:              Lww<Option<Gps>>,  // A2, A3
  // Gps = { lat: f64, lon: f64, source: GpsSource, datum: GpsDatum /* wire-absent ⇒ wgs84 */ }
  // GpsCapture = {                    // every field optional and wire-absent when unknown
  //   alt:             Option<{ m: f64, reference: HeightReference }>,
  //   accuracy:        Option<{ m: f64, kind: AccuracyKind }>,       // horizontal radius
  //   gps_time:        Option<String>,                               // RFC 3339 UTC, the receiver's clock
  //   direction:       Option<{ deg: f64, reference: Option<NorthReference> }>,  // [0, 360)
  //   datum_ambiguity: Option<DatumAmbiguity>,                       // J6
  // }

  capture_settings:      Option<CaptureSettings>,  // K1–K6; wire-absent when the original records none
  video:                 Option<VideoInfo>,        // I1–I4

  // the PRIOR provenance chain head; absent only on create
  provenance_chain_hash: Option<[u8; 32]>,

  _unknown:              Map,             // unknown CBOR keys preserved verbatim, never executed
  signature:             Hybrid(Ed25519, ML-DSA-65),  // covers every byte above, including _unknown
}

CaptureSettings {                     // every field optional and wire-absent when unknown
  camera_make:       Option<String>,   // EXIF Make
  lens_make:         Option<String>,   // EXIF LensMake
  lens_model:        Option<String>,   // EXIF LensModel
  focal_length:      Option<[u32; 2]>, // EXIF FocalLength: millimetres, the rational as stored
  focal_length_35mm: Option<u32>,      // EXIF FocalLengthIn35mmFilm
  f_number:          Option<[u32; 2]>, // EXIF FNumber: the rational as stored
  exposure_time:     Option<[u32; 2]>, // EXIF ExposureTime: seconds, the rational as stored
  iso:               Option<u32>,      // EXIF PhotographicSensitivity
  exposure_bias:     Option<[i32; 2]>, // EXIF ExposureBiasValue: EV, the signed rational as stored
  flash_fired:       Option<bool>,     // EXIF Flash, bit 0
}

VideoInfo {                           // every field optional and wire-absent when unknown
  codec:       Option<String>,         // the container's codec identifier: ISO BMFF sample entry (`hvc1`), Matroska CodecID (`V_VP9`)
  frame_rate:  Option<[u32; 2]>,       // frames per second, the rational as the container records it (30000/1001)
  duration_ms: Option<u64>,            // the presentation duration, in milliseconds, rounded down
}

Region {
  shape:  Circle { cx: f32, cy: f32, r: f32 } | Rect { x: f32, y: f32, w: f32, h: f32 },  // [0, 1], display orientation
  labels: OR_set<(label: String, add_id)>,
}
```

- **S1.** `tags_user` holds the asset's user **labels** and `regions` its labelled image regions. [](/design/organization/#labels) specifies both, with the stack and album label records.
- **S2.** `regions`, `media_subtype`, `original_filename`, `capture_settings`, `video`, `edits` and `sensitivity_ai` are additive top-level keys, added without a `sidecar_schema` bump: older readers keep each verbatim as an unknown key. **Unknown keys are preserved verbatim at every depth**, inside a known value as at the top level, and re-signed with it.
- **S3.** `sensitivity_ai` holds the sensitive-content flag ([](/design/ai/#sensitive-content)). The AI writes it. A user can only dismiss it, writing `flagged: false` under the same `model_id` and `model_version`. It merges as an LWW register under L2.

### Original File Name

`original_filename` is the name the original had when it entered the library. Consumers: export's `original` naming scheme ([](/design/export/#file-and-folder-names)), info page ([](/design/clients/)).

- **N1. Source.**

| Origin              | Name                                                          |
| ------------------- | ------------------------------------------------------------- |
| Desktop             | The imported file's name                                      |
| Apple platforms     | The original filename Photos records for the asset's resource |
| Android             | The MediaStore display name                                   |
| An exporter archive | The name the exporter's record gives                          |

- **N2.** A base name, never a path.
- **N3.** NFC-normalized, with control characters and both `/` and `\` removed, then truncated on a character boundary to 255 bytes, keeping the extension. An empty result is absent.
- **N4.** As imported, never edited. The user names an asset with its caption; a rename changes nothing here.
- **N5.** Stripped by default when sharing, through a share link or to a federated peer ([](#privacy-on-export)). A plaintext export for oneself keeps it, because its file names come from it; the **share** export preset strips it.

### Capture Settings

`capture_settings` records the lens and the exposure; `camera_id` records the camera body. Import fills both from the original's EXIF; the gap is under [](#known-gaps).

- **K1.** These values MUST be in the sidecar: it is the only record that reaches every device without the original ([](#local-and-server-metadata-equivalence)), and derivatives carry no EXIF.
- **K2.** As imported, never edited, with no user register. Re-deriving them from the original (the same repair as for capture time, [](#as-imported-and-user-values)) is a `metadata-update` that rewrites only `capture_settings` and `camera_id`.
- **K3.** EXIF rationals are kept verbatim as the `[numerator, denominator]` pair the file holds. A zero denominator makes the field absent. Display form is a client concern.
- **K4.** Each string is NFC-normalized, has its NUL padding and control characters removed, is trimmed, and is truncated on a character boundary to 128 bytes. An empty result is absent.
- **K5.** EXIF `LensSerialNumber` is not stored.
- **K6.** Camera and lens are search axes ([](/design/search/#indexed-axes)), and `camera`, `lens`, `capture_settings.iso` and `capture_settings.focal_length_35mm` are smart-album terms ([](/design/organization/#smart-album-definition-schema)).

### Video Info

`video` records what a video's container says about its main video track. Consumer: the info page ([](/design/clients/#asset-info-page)).

- **I1.** Import fills it for every `video/*` `content_type` and never for a still.
- **I2.** As imported, never edited. Re-deriving it from the original is a `metadata-update` that rewrites only `video`.
- **I3.** The frame rate is kept as the `[numerator, denominator]` pair the container records. A zero in either term makes the field absent. A variable-rate track records its nominal rate, else none.
- **I4.** `codec` is the identifier verbatim, with control characters removed and truncated to 32 bytes. An empty result is absent. The display name is a client concern.

### As-Imported and User Values

Capture time and location each have two fields: the value the import recorded and the user's correction.

- **A1.** `capture_timestamp` and `gps` hold what the original said when it entered the library: its own EXIF, else the exporter record folded with it. A user edit never overwrites them.
- **A2.** `capture_timestamp_user` and `gps_user` are LWW registers holding the user's correction. Both are wire-absent until first written: an uncorrected sidecar encodes byte-identically to one written before they existed, and older readers keep them verbatim as unknown keys.
- **A3.** A `gps_user` value always has `source = manual`. A stamped `None` means "no location": it hides the imported fix without erasing it.
- **A4.** The **effective** value is the user's register if ever written, else the as-imported field. The timeline, search and every client view use it.
- **A5.** The `media/{YYYY}/{YYYY-MM}` shard is fixed at import from `capture_timestamp`; a correction does not move the bundle.
- **A6.** Re-deriving the as-imported capture time from the original rewrites `capture_timestamp` only and never touches the user's register.
- **A7.** `gps_capture` is what the original recorded about the fix in `gps` beyond its position: altitude, horizontal accuracy, the GPS receiver's time, capture direction, and the datum-ambiguity signal (J6). It is written once at import, only beside a fix taken from the original's own GPS tags, and a user's location edit never touches it. It is a top-level key rather than fields inside `gps` because a reader that predates it keeps an unknown top-level key verbatim and re-signs it, while a field inside `gps` would be lost. Its own structs refuse a key they do not know, so a later field inside it is refused, never dropped.

### Batch Time Corrections

A batch corrects the capture time of a whole selection in one operation.

- **B1. Shift** adds a signed duration to each asset's effective capture time.
- **B2. Set zone** keeps each asset's local wall-clock time and gives it a new UTC offset or IANA zone.
- **B3.** Both write `capture_timestamp_user` per asset and never touch `capture_timestamp`.
- **B4.** The batch is staged and committed atomically ([](/design/threat-model/validation/#atomicity-invariants)) and previewed before and after per asset.
- **B5.** Undo is one more batch, writing the prior effective values back.

### Edit Recipe

`edits` holds a recipe the client applies when it renders:

```rust
EditRecipe {
  recipe_version:       u16,              // FIELD 0. Currently 1.
  crop:                 Option<Rect>,     // [0, 1] of the original's display-oriented frame
  rotate_quarter_turns: u8,               // 0–3, clockwise, applied after the original's own orientation
  mirror:               bool,             // horizontal, applied last
  _unknown:             Map,
}
```

- **R1.** An edit never rewrites the original: `hash`, the original blob and its manifest never change, so an edit needs no `replace` ([](/design/authorization/#the-closed-action-set)) and a restore is still byte-exact.
- **R2.** A recipe change re-renders the thumbnail and preview tiers on the client as a `derivative-replace`, and their provenance names the recipe's hash ([](/design/cryptography/provenance/#derivative-provenance)).
- **R3.** Reset is a stamped `None`.
- **R4.** A reader that does not know `recipe_version` keeps the register verbatim, renders the unedited original and says so. It never applies part of a recipe.
- **R5.** Export offers the edited rendering or the original ([](/design/export/)).

### Schema Versioning Rules

- **V1.** `sidecar_schema` is CBOR field 0 under deterministic key order, so a reader knows the schema before parsing the rest.
- **V2.** A client whose `max_known_sidecar_schema < sidecar_schema` keeps the sidecar's bytes verbatim and **never applies or writes** it (refuse-by-default, [](/design/threat-model/)).
- **V3.** The signature covers `_unknown`, so stripping unknown fields is detectable.
- **V4.** An album's pinned protocol version constrains which sidecar schemas may be written into it ([](/design/versioning/#album-protocol-version-pinning)).

### Closed Enum Value Sets

- **E1.** These value sets are closed ([](/design/threat-model/schema-rules/)); adding a value requires a new, later-dated `protocol_version`.

| Field                             | Values                                                                                                                                          |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `content_type`, images            | `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/tiff`, `image/heic`, `image/avif`, `image/jxl`, `image/x-portable-anymap`          |
| `content_type`, RAW               | `image/x-adobe-dng`, `image/x-sony-arw`, `image/x-canon-cr2`, `image/x-canon-cr3`, `image/x-canon-crw`, `image/x-nikon-nef`, `image/x-fuji-raf` |
| `content_type`, video             | `video/mp4`, `video/quicktime`, `video/x-matroska`, `video/webm`                                                                                |
| `media_subtype`                   | `screenshot`, `screen_recording`                                                                                                                |
| `gps.source`                      | `exif`, `manual`, `derived`                                                                                                                     |
| `gps.datum`                       | `wgs84`, `gcj02`                                                                                                                                |
| `gps_capture.alt.reference`       | `msl`, `ellipsoid`                                                                                                                              |
| `gps_capture.accuracy.kind`       | `bound`, `one-sigma`, `cep50`, `unspecified`                                                                                                    |
| `gps_capture.direction.reference` | `true`, `magnetic`                                                                                                                              |
| `gps_capture.datum_ambiguity`     | `possibly-gcj02`                                                                                                                                |

- **E2.** `content_type` has exactly one canonical MIME value per format, never an alias such as `image/jpg`. The still values are exactly those `StillFormat::mime` returns (`capsule-core/src/media/detect.rs`). The RAW row is the set search and smart albums call `raw`.
- **E3.** Import sets `media_subtype` from the platform's own flag where there is one (Photos' screenshot and screen-recording subtypes), else from a source scope whose `SourceKind` is `screenshots` ([](/design/organization/#scope-grammar-local-source--album-mapping)), else from the file's own screenshot marker. It is never inferred from the pixels. Absent means an ordinary capture. It drives the Screenshots collection and the latest-screenshots shortcut ([](/design/platform-integrations/)).
- **E4.** A `derived` fix is computed from other evidence, such as a GPS track or a neighbouring asset's fix. It is written only by an explicit user action, never automatically (the same rule as promoting `tags_ai` to `tags_user`), and never over an `exif` or `manual` fix.
- **E5.** A position is stored **verbatim** in the datum supplied and never converted at rest, since GCJ-02 → WGS-84 has no exact inverse. BD-09 is never stored: it is folded to GCJ-02 at the input edge with an error-bounded (sub-meter) iterative inverse, and an entry whose fold cannot be certified inside 1 m is refused. A classic datum an original names (`GPSMapDatum` `TOKYO`) has no stored value either, so it is shifted to WGS-84 at the input edge within its published Helmert accuracy, never stored under a datum it is not in. The conversions are the `geocoordinates` library's (J5).
- **E6.** `datum` is an additive key within schema v1, wire-absent when `wgs84`, so pre-`datum` sidecars stay byte-identical. `gps` merges as one atomic value.

### Canonical CBOR Encoding

- **D1.** The sidecar and the encrypted metadata blob ([](/design/cryptography/encryption/#metadata-encryption)), whose plaintext is this document, MUST serialize byte-identically in every implementation: the signed manifest ([](/design/cryptography/provenance/#asset-manifest)) commits to the bytes. Encoding is RFC 8949 §4.2 deterministic (D2–D6).
- **D2.** Definite-length encoding only.
- **D3.** Shortest-form integers.
- **D4.** Bignums (tags 2 and 3) in preferred form (RFC 8949 §3.4.3): a magnitude that fits in 64 bits is the plain integer, and the byte string carries no leading zeros. Canonicalization refuses a negative bignum below -2^127.
- **D5.** Map keys sorted by bytewise order of their encoded form, no duplicates. This includes `_unknown`, re-sorted on write so round-trips are byte-stable.
- **D6.** Floats in the shortest IEEE-754 form that round-trips exactly; canonical quiet NaN. Prefer integers or strings in signed structures.
- **D7.** Conformance is a **blocking cross-language gate** against shared known-answer vectors, the same fixtures the metadata blob wire format uses ([](/design/cryptography/encryption/#metadata-blob-wire-format)).

### Local and Server Metadata Equivalence

- **Q1.** The plaintext of the server's encrypted metadata blob _is_ this signed `SidecarV1`, the same bytes the client stores at `media/{uuid}.cbor`.
- **Q2.** The signed manifest ([](/design/cryptography/provenance/#asset-manifest)) commits to `metadata_blob_hash` on every `create`, `replace` and `metadata-update`.
- **Q3.** A client that decrypts the blob MUST find it byte-identical to its locally stored signed sidecar, and the blob's content hash MUST equal `metadata_blob_hash`.
- **Q4.** A client never persists a sidecar that does not round-trip to the committed hash ([](/design/threat-model/validation/#client-side-validation-invariants)). The server enforces the blob-hash match as invariant 25 of [](/design/threat-model/validation/#server-side-validation-invariants).

### Provenance Binding and Sealing Order

- **P1.** `provenance_chain_hash` references the **prior** chain head, never the write that seals this sidecar.
- **P2.** **`sidecar.provenance_chain_hash` MUST equal the sealing manifest's `prior_provenance_hash`**, both absent on `create`.
- **P3.** Every reader compares the two before it applies a sidecar, and a divergence is quarantined, never applied; a writer setting the field is not enough on its own ([](/design/threat-model/risks/)).

Sealing order:

1. Fix the prior head `H` (`None` on `create`).
2. Author and sign the sidecar with `provenance_chain_hash = H`.
3. Seal it into the metadata blob ([](/design/cryptography/encryption/#metadata-blob-wire-format)) and compute its content hash.
4. Build and sign the manifest with `prior_provenance_hash = H` and that `metadata_blob_hash`; append it as the new head.

### Add-id Binding

- **O1.** `add_id = (device_id: UUIDv4, monotonic_counter: u64)`, the counter incremented per device per (asset, OR-set).
- **O2.** Every OR-set remove targets a specific `add_id`. A remove naming an `add_id` the receiver never observed is **rejected**, not a no-op ([](/design/threat-model/scenarios/)).
- **O3.** A counter MUST never repeat for a `(device_id, asset, OR-set)` once it reached a written sidecar, or two adds alias.
- **O4.** The counter is persisted in the local index ([](/design/filesystem/client/#desktop-library-layout)) and on restart reseeded to one past the maximum counter in the device's own signed sidecars, fetched from the server if not held locally.
- **O5.** It resets to zero only when no sidecar bears the `device_id`; in practice a reinstall enrolls a new `device_id`.

## Identifiers

- **U1.** The sidecar `uuid`, manifest `file_id`, provenance/server `asset_id` and metadata-key-salt `blob_id` are **the same UUIDv7**, minted once at import and never re-minted; validators assert equality.

| Identifier              | Form                                                         | Meaning                                                               |
| ----------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------- |
| `camera_id`             | Device model plus a per-device identifier such as the serial | Camera body                                                           |
| `device_id`             | UUIDv4, so it leaks no creation order                        | Generated on the importing device                                     |
| `session_id`            | UUIDv7                                                       | Authenticated import session ([](/design/authentication/#session-id)) |
| `stack_id`, `import_id` | UUIDv7                                                       |                                                                       |

## Privacy on Export

- **X1.** When an asset crosses a trust boundary (a share link for a non-member, a plaintext export or an external backup handed off, or a federated peer outside the owner's home server; see [](/design/share-links/), [](/design/export/) and [](/design/federation/)), these fields are stripped unless the user opts in **per export**:

| Field                                                                                                                                              | Default on export                                                                                     | Opt-in retains                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Camera serial number (the `serial` of `camera_id`; the model stays)                                                                                | Emptied                                                                                               | Full value                                         |
| Device identifier (`device_id`, every register stamp's device, every OR-set `add_id` device)                                                       | Nil UUID; OR-set elements re-issued under it, tombstones dropped                                      | Full value                                         |
| Session ID                                                                                                                                         | Nil UUID                                                                                              | Full value                                         |
| Edit history (the `superseded` log of every LWW register: prior captions, capture times, flags, locations, region versions)                        | Emptied; only each register's current value leaves                                                    | Retained                                           |
| GPS coordinates (`gps` and every `gps_user` value, superseded ones included when the history is retained)                                          | Snapped to a 1,000 m grid (X10)                                                                       | Full precision                                     |
| GPS capture metadata (`gps_capture` whole: altitude, accuracy, GPS time, direction, datum ambiguity), which locates a capture more finely than X10 | Stripped                                                                                              | Retained, with full-precision coordinates          |
| Personal contact tags (faces matched to a known person)                                                                                            | Stripped with `regions`, the only field that names a face                                             | Retained                                           |
| Image regions and their labels (`regions`)                                                                                                         | Stripped                                                                                              | Retained                                           |
| Original file name (`original_filename`)                                                                                                           | Stripped when sharing, the share preset included; else kept (N5)                                      | Retained                                           |
| Edit recipe (`edits`)                                                                                                                              | Dropped; where an edited rendering leaves, it leaves in its place                                     | Retained, with the unedited original it applies to |
| Placeholder (`lqip`)                                                                                                                               | Kept while no crop is set; under one, recomputed over the edited frame, or dropped where it cannot be | Retained as stored                                 |
| Sensitive-content flag (`sensitivity_ai`)                                                                                                          | Stripped; the recipient's client may flag it again                                                    | Retained                                           |

- **X2.** `capture_settings`, `video`, `media_subtype` and the camera model identify no one and leave unchanged.
- **X2.1. Under a crop, what was cropped out stays home.** When an asset's `edits` sets a crop, a share carries the edited renditions and does not name the original unless the user opts in for that share, because the original, a derivative of the unedited frame and an `lqip` of it each show what the crop removed.
- **X3.** Keys the exporting reader does not know (`_unknown`, at every depth) are always dropped, under every opt-in.
- **X4.** A copy with anything stripped is unsigned.
- **X5.** Stripping applies to the exported copy only; the library sidecar is untouched.
- **X6.** The opt-in is chosen for one export and never stored.
- **X7.** Syncing the same user's own devices is not a boundary crossing.
- **X8.** Stripping is the **issuing client's** obligation, since the server holds no key. The server's half is containment: a share serves only the content addresses its record enumerates.
- **X9.** A share link carries each covered asset's stripped sidecar inside its sealed record ([](/design/share-links/#the-share-metadata-record)). Plaintext export applies the same strip, through its presets ([](/design/export/#trust-boundary)).
- **X10. Coarse location** snaps a fix to a grid of `P` = 1,000 metres, uniform at every latitude, in the fix's own datum. A degree of latitude is `M` = 111,195 metres, rounding is to the nearest, halves away from zero, and the cosine is the pure-Rust `libm`'s:

```text
lat_step = P / M
lat'     = clamp(round(lat / lat_step) * lat_step, -90, 90)
lon_step = P / (M * cos(lat'))
lon'     = 0                                  if lat' = ±90 or lon_step >= 360
           k * lon_step                       otherwise, k = round(lon / lon_step),
                                              one nearer 0 if |k * lon_step| > 180
```

- **X11.** The longitude step uses the **snapped** latitude. The precision `P` is stored and sent in metres; only its display follows the user's region ([](/design/i18n/#language-and-region)).

## Collaborative Metadata

User-editable fields may be edited concurrently and offline, so they are CRDTs.

- **L1.** Tags are OR-sets with `add_id` binding ([](#add-id-binding)).
- **L2.** Single-value fields (`caption_lww`, `rating_lww`, `capture_timestamp_user`, `gps_user`, `stack_membership`, `cull`, `hidden`, `edits`, `sensitivity_ai`) are LWW registers in which the **later write on the asset's provenance chain wins**. The chain is the only order ([](/design/authorization/#authorizing-a-lifecycle-operation)).
- **L3.** A writer extends the chain only at its head. A write made offline against an old head is re-signed on the new head before it is accepted.
- **L4.** A register's `ts` and `by` record who wrote it and when they said they did, and are audit-only: no merge compares them ([](/design/threat-model/schema-rules/)).
- **L5.** `stack_membership` admits a stamped `None`, so join, move and leave are each one LWW write.

### Surfacing Concurrent Edits

- **L6.** The losing value of a concurrent caption edit (one written against a head that another caption write had already superseded) is appended to `superseded_captions` (≤ 16, oldest evicted) with author and time, so the UI can offer restore.
- **L7.** Ratings keep no log: `rating_lww` has no `superseded` entries, in the schema or on the wire.
- **L8.** Clients must never strip `superseded_captions` ([](/design/threat-model/schema-rules/#forbidden-client-behaviors)).

### How Operations Travel

- **T1.** Capsule encrypts **operations**, not state. Merges are commutative and associative, so arrival order and stale replays do not matter.
- **T2.** Operations reconcile into the sidecar, which stays the source of truth. They name **known fields only** (unknown-field ops are version-gated), and reconciliation re-emits `_unknown` verbatim.
- **T3.** Each operation carries the `prior_provenance_hash` chain link, like any lifecycle action ([](/design/authorization/#the-closed-action-set)).
- **T4.** The same path carries each album's album-group assertion ([](/design/federation/#the-album-group-assertion)) and the per-owner library-settings document ([](#the-library-settings-document)). The default-album designation ([](/design/organization/#the-default-album)) is separate: a non-secret server-side pointer.

### The Library-Settings Document

**Deferred post-v1.** The schema is normative as written.

```rust
LibrarySettingsV1 {
  settings_schema:          u16,  // FIELD 0. Currently 1.
  smart_albums:             Map<UUIDv7,     Lww<Option<SmartAlbumDefinition>>>,  // Organization
  scope_overrides:          Map<scope_id,   Lww<Option<album_id>>>,             // Organization — Scope Grammar
  source_kind_defaults:     Map<SourceKind, Lww<Option<album_id>>>,             // Organization — Scope Grammar
  aggregated_album_covers:  Map<group_id,   Lww<Option<asset_id>>>,             // per-viewer; Federation
  people:                   PeopleSection,                                       // People — Corrections
  memories:                 Map<memory_id,  Lww<Option<MemoryState>>>,          // Memories — Synced State
  _unknown:                 Map,
}
```

This page owns the envelope, keying, versioning and merge; the section value schemas are owned by [](/design/organization/#smart-album-definition-schema), [](/design/organization/#scope-grammar-local-source--album-mapping), [](/design/federation/#membership-and-rendering), [](/design/people/#corrections) and [](/design/memories/#synced-state).

- **Y1. Shape.** Every section is a keyed map of LWW registers over `Option<value>`; a stamped `None` is a tombstone. The document has no `signature` field: each mutation is a signed operation. An absent or `None` cover falls back to the newest constituent asset.
- **Y2. Readers.** Readable by the owner's devices and by **no** album co-member, so it is keyed under a dedicated subkey of the account master key, not an AMK.
- **Y3. Id.** `settings_doc_id` is an identifier, not a key: a random UUIDv7 held in the sealed identity ([](/design/cryptography/keys/#registered-accounts)). It is not derived from the master key, so it survives rotation.
- **Y4. Key.** Operations use the metadata-blob wire format ([](/design/cryptography/encryption/#metadata-blob-wire-format)) with its ordinary 56-byte header, `key_epoch = 0` and the content key below, where `settings_key` is the dedicated master-key subkey. Both derivations are **proposed**.

```text
settings_key = HKDF-SHA512(ikm = master key, salt = settings_doc_id, info = "library-settings-key/v1", length = 32)
content key  = HKDF-SHA512(ikm = settings_key, salt = settings_doc_id || nonce, info = "library-settings/v1", length = 32)
```

- **Y5.** A fresh nonce per write re-rolls key and nonce; a reused nonce is refused.
- **Y6. Versioning.** Encoding is [](#canonical-cbor-encoding), with refuse-to-write when `max_known_settings_schema < settings_schema`, as for sidecars. A `SmartAlbumDefinition` with a newer `predicate_schema` is preserved verbatim and never evaluated or stripped.
- **Y7. Merge.** Each mutation is a device-signed, sealed `(section, key, stamped value)` operation with the `prior_provenance_hash` link. Merge is field-wise LWW by position on the document's own operation chain, as in L2, with no cross-field invariants. The `ts` inside an operation is audit-only. The server sees only the header and ciphertext.

- **Y8. Rotation.** A master-key rotation re-seals every live operation under the new `settings_key`, with a fresh nonce, **before** the old master key is dropped ([](/design/cryptography/keys/#key-rotation-and-revocation)). An operation another device sealed under the old key and delivered after the rotation is opened with the old key, which the rotating device keeps until every device has acknowledged the new one, and is re-sealed on receipt.
- **Y9. Sponsored accounts** hold no library-settings document until they are redesigned ([](/design/cryptography/keys/#delegatedsponsored-accounts)).

### Grouping Convergence (Requirement)

- **F1.** **Every grouping operation, manual or AI, is idempotent and order-independent**:

| Structure                                                                                                                      | Mechanism                                              | Why it converges                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tags (`tags_user` / `tags_ai`)                                                                                                 | OR-set                                                 | Add/remove keyed by `add_id`; commutative, associative, idempotent                                                                                             |
| Regions (`regions`)                                                                                                            | Map of LWW registers, each holding an OR-set of labels | Merged as a semilattice: a delete is final, live writes keep the later shape and the union of labels                                                           |
| Caption / rating / `capture_timestamp_user` / `gps_user` / `stack_membership` / `cull` / `hidden` / `edits` / `sensitivity_ai` | LWW register                                           | Total order by provenance-chain position; replay is a no-op                                                                                                    |
| Smart albums, unnamed people clusters, aggregated federated albums ([](/design/federation/))                                   | Computed views                                         | Nothing stored; membership is a deterministic function of inputs ([](/design/organization/#system--smart-albums-views), [](/design/ai/#ai-output-containment)) |
| People corrections (names, merges, assignments)                                                                                | LWW maps in the library-settings document              | People are a pure function of faces plus corrections, so devices that hold the same corrections show the same people ([](/design/people/))                     |
| Container-album membership                                                                                                     | Single home + ordered lifecycle ops                    | One container per asset; a replayed move no-ops ([](/design/organization/#container-albums)); concurrency ordered by MLS commits                               |

- **F2.** Album membership is not a CRDT: MLS commits ([](/design/cryptography/mls/)) already give a total order.

## Tag Provenance and Namespacing

- **W1.** User and AI tags are **structurally separate** OR-sets (`tags_user`, `tags_ai`), so an AI tag can never overwrite user intent.
- **W2.** Every `tags_ai` entry carries `model_id` and `model_version` ([](/design/ai/#embedding-provenance)). Old tags are stale once a new release completes its generation cutover ([](/design/ai/#generation-cutover)); cross-model comparison is forbidden ([](/design/threat-model/validation/#client-side-validation-invariants)).
- **W3. Promote**: an explicit, signed user action, never automatic, copies the entry to `tags_user` with a fresh `add_id`.
- **W4. Dismiss**: an OR-set remove on `tags_ai` by the original `add_id`.
- **W5.** Any future ML field overlaying a user-editable one (face labels, location guesses) uses the same dual namespace.

## Geolocation

- **J1.** E5 fixes the stored datum: WGS-84 by default, or GCJ-02 for coordinates from Chinese maps.
- **J2.** Datum conversion for search, clustering and display is deterministic and client-side, with GCJ-02 → WGS-84 marked approximate ([](/design/places/#datum-and-basemaps)).
- **J3.** Place names are derived from the location and never stored in the sidecar ([](/design/places/#place-names)).
- **J4.** A user's location edit lands in `gps_user` (A2). It may be entered in WGS-84 or GCJ-02, stored verbatim, or in BD-09, which E5 folds to GCJ-02.
- **J5.** The original's GPS tags are read by the EXIF reader (`kamadak-exif`, until Rawshift covers GPS) and handed as raw tag values to the `geocoordinates` library's EXIF adapter, which owns the conversion: degrees/minutes/seconds, the hemisphere from the Ref tag (an absent or invalid Ref is no position, never a guessed sign), range and finiteness checks, `GPSMapDatum`, `GPSAltitudeRef` (sea level or ellipsoid), `GPSHPositioningError` as a bound, and the date and time stamps (a partial stamp gives no time). An invalid auxiliary tag (altitude, accuracy, time, direction) is dropped alone and never costs the original a position that is itself valid. Capsule does no coordinate arithmetic of its own.
- **J6.** An original that names no datum is stored as WGS-84 (E5). When its fix lies inside China, where a Chinese-market device may have written GCJ-02, `gps_capture.datum_ambiguity` is `possibly-gcj02`, so a client marks the pin approximate rather than trusting it to the metre. Like the rest of `gps_capture`, it qualifies the as-imported fix only, so it applies while that fix is the effective one (A4), never to a pin the user set.

## Failure Modes

| Failure                                  | Detected / contained by                                                            | Recovery                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------ |
| CBOR non-determinism                     | [](#canonical-cbor-encoding)                                                       | Byte-identical re-encode |
| Old client strips unknown sidecar fields | Signature covers all bytes; writes above the client's max `sidecar_schema` refused | Quarantine               |

## Known Gaps

- A capture whose EXIF has a local time and no offset cannot be stored faithfully: `capture_timestamp` is an RFC 3339 instant, so import falls back to the import clock (`capsule-library/src/lifecycle/import.rs`, `folded_capture`). The sidecar needs a floating form before the format freeze.
- `edits` and the batch time corrections are not implemented ([#1291](https://github.com/Capsulsaurus/Capsule/issues/1291)), so the `edits` and `lqip` rows and X2.1 have nothing to act on: an `edits` value is an unknown key, which X3 drops, and `lqip` leaves whole.
- The rating register keeps a `superseded` log (`capsule-core/src/metadata/crdt/lww.rs`), where L7 keeps none.
- Unknown keys nested inside a known value are dropped on re-sign: `SidecarV1` preserves them only at the top level (`capsule-core/src/sidecar/sidecar_v1.rs`), where S2 preserves them at every depth. `gps_capture` refuses them instead (`capsule-core/src/sidecar/gps_capture.rs`): a sidecar carrying a later field inside it does not decode on this reader, so the asset is skipped by an index rebuild and quarantined by sync until the reader is upgraded, but nothing is dropped and re-signed.
- The privacy strip rounds in degrees (`round_coordinate` in `capsule-core/src/sidecar/export.rs`), not on the X10 grid.
- Registers order writes by `(ts, device_id)` (`capsule-core/src/metadata/crdt/lww.rs`), not by chain position (L2, [](/design/threat-model/risks/)).
- Import fills neither `capture_settings` nor `camera_id` today: `camera_id` is written as `None` (`capsule-library/src/lifecycle/import.rs:1074`), and the extractor reads only Make and Model (`capsule-core/src/exif/extract.rs`) ([#1447](https://github.com/Capsulsaurus/Capsule/issues/1447)).

## Validation

Each MUST above is a unit test, and D7 is **blocking**. Notable cases:

- **Z1.** Add-id reseed never reuses a counter (O3–O5).
- **Z2.** OR-set and library-settings merges converge byte-identically in every permutation.
- **Z3.** A remove of an unobserved `add_id` is rejected.
- **Z4.** A near-simultaneous caption loser lands in `superseded_captions`.
- **Z5.** A capture-time or location edit keeps the as-imported value through re-import, reopen and index rebuild.
- **Z6.** Each privacy-table row strips by default and leaves the local sidecar unchanged.
- **Z7.** A WGS-84 sidecar encodes byte-identically to the pre-`datum` vector.
- **Z7.1.** A sidecar with no `gps_capture` encodes byte-identically to the pre-field vector; an older reader keeps it verbatim through a re-sign (A7); an unknown key inside it is refused; a location edit leaves it in place; the strict export drops it. Device tag sets (iPhone, Pixel, DJI, Oppo, a Xiaomi inside China), a zero denominator, a bad or absent Ref, an out-of-range position, an invalid auxiliary tag, and BD-09 and Tokyo datums each store what J5 and E5 specify.
- **Z8.** A far-future `ts` on a register write loses to a later write on the chain.
- **Z9.** A sidecar with no `media_subtype`, `original_filename`, `capture_settings`, `video` or `sensitivity_ai` encodes byte-identically to the pre-field vector; an older reader keeps each verbatim and re-signs nothing.
- **Z10.** `video` keeps a fixture's `30000/1001` frame rate exactly, is absent on a still, and drops a zero-term rate and an empty codec.
- **Z11.** `capture_settings` round-trips each EXIF fixture's rationals exactly; a zero denominator, an over-long or NUL-padded string, and a lens serial are each handled as K3–K5 specify.
- **Z12.** A one-byte local mutation fails the local–server equivalence check.
- **Z13.** Sidecars round-trip between schema v1 and v2 readers.
- **Z14.** A sidecar with no `edits` encodes byte-identically to the pre-field vector; a recipe with an unknown `recipe_version` renders the unedited original and is preserved verbatim.
- **Z15.** A batch time shift or zone change writes only `capture_timestamp_user`, commits atomically, and its undo restores every prior effective value.
- **Z16.** An unknown key nested inside every known value survives decode, edit and re-sign at every depth.
- **Z17.** After a master-key rotation every live library-settings operation opens under the new key, at the same `settings_doc_id`, and a rotation interrupted before the last re-seal keeps the old master key.
- **Z18.** The X10 snap matches fixed vectors at the equator, 60°, 89.9°, both poles and the antimeridian, moves no axis more than 500 m, measured at the snapped latitude, away from the poles and the antimeridian, and snapping twice changes nothing.
