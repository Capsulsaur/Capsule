---
title: Derivative Versions
description: The generator tuple in derivative manifests and the opt-in policy that regenerates outdated derivatives
maturity: tentative
audit: none
---

A derivative records which generator and parameters made it, so a client can tell an outdated one from a current one and, **only when the user opts in**, replace it. Formats and tiers are [](/design/thumbnails/#thumbnail-and-preview-formats)'s; signing is [](/design/cryptography/provenance/#derivative-provenance)'s.

## Where It Lives

| Part                                              | Module                                       | Status                                                                               |
| ------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------ |
| Still generation and signing                      | `capsule-core::media::derivative`            | Implemented, no tuple                                                                |
| Manifest                                          | `capsule-core::crypto::provenance::manifest` | Implemented, no tuple ([#1362](https://github.com/Capsulsaurus/Capsule/issues/1362)) |
| Generation at import and re-seal                  | `capsule-library::lifecycle::derivatives`    | Implemented                                                                          |
| Embedding regeneration loop                       | `capsule-core::ml::regen`                    | Implemented, no real runner                                                          |
| `derivative-add` and `derivative-replace` writers | —                                            | Planned: both actions are in the closed set, nothing emits one                       |
| Re-optimisation policy                            | —                                            | Planned                                                                              |

## Generator Tuple

`DerivativeCore.generator`, a signed map, required on every write after the freeze:

| Field     | Type          | Meaning                                                                     |
| --------- | ------------- | --------------------------------------------------------------------------- |
| `family`  | closed enum   | `still`, `video`, `embedding`                                               |
| `version` | `u16`, from 1 | Output-affecting code: decoder, resize, colour, encoder or its pinned build |
| `params`  | `u16`, from 1 | The parameter row: long edge, quality, subsampling, effort                  |

- `generated_by_client` stays audit-only and is never compared.
- A tuple is **current**, **outdated** (known and lower) or **unknown** (this build does not list it). Comparison is only within one `(family, role, format)`. Unknown is never outdated: an older client never replaces a newer client's work.
- `version` and `params` are constants beside the code they describe. A golden test per `(role, format)` pins the output of a fixture; changing the output without raising one of them fails it.
- For `embedding`, `version` is the pipeline version and `model_id`/`model_version` keep their meaning ([](/design/ai/#embedding-provenance)).
- `DerivativeCore` does not preserve unknown keys today, so the tuple and unknown-key preservation land together, before the [](/design/foundations/version-registry/#the-freeze).
- A manifest without the tuple is pre-freeze data. It reads as outdated.

## What Can Be Re-Optimised

| Output             | Version carrier                          | Trigger                            | Write                                                                                                       |
| ------------------ | ---------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Thumbnail          | Generator tuple                          | Outdated tuple                     | `derivative-replace`                                                                                        |
| Preview            | Generator tuple                          | Outdated tuple                     | `derivative-replace`                                                                                        |
| Missing format     | None: the deferral record                | A build that can now encode it     | `derivative-add`                                                                                            |
| Embedding          | `(model_id, model_version)`              | [](/design/ai/#generation-cutover) | `derivative-replace`                                                                                        |
| LQIP               | `lqip` format version in the sidecar     | A newer format version             | `metadata-update`                                                                                           |
| Extracted metadata | Planned extractor version in the sidecar | A newer extractor                  | `metadata-update`, as-imported values never overwritten ([](/design/metadata/#as-imported-and-user-values)) |

Originals are never re-optimised ([#1397](https://github.com/Capsulsaurus/Capsule/issues/1397)).

## Policy

Off by default. The user opts in per output row, per device. Opting in never alters import: a new asset always gets the current generator.

**Eligibility.** All must hold, else the asset is skipped and reported by reason:

1. the album is owned by the account, so the quota charge is the owner's;
2. the device holds the album's write tier at the current epoch and the AMK;
3. the **original's plaintext is local** and matches the signed sidecar hash; nothing is downloaded for this;
4. the build has the target encoder;
5. the asset is not in the trash, held, or awaiting custody;
6. the account is below its soft quota limit ([](/design/quota/#thresholds-and-states));
7. the device is charging and on an unmetered link ([](/design/sync/#auto-syncing)).

**Which device, and deduplication.** For each asset, eligible devices rank by `SHA-256(asset_id ‖ device_id ‖ target tuple)`, computed over the unrevoked devices in the directory. Rank `n` waits `n × 24 h` from when it first saw the target tuple, then syncs, re-reads the role's chain head and proceeds only if the head is still outdated. The clock is local and only spreads load; correctness rests on chain advance: two writers name one predecessor and the second is refused. The loser discards its output, adopts the winner and does not retry.

**Budgets.** Per device per day: 200 assets and 256 MiB uploaded. Uploads run in the lowest scheduler class ([](/design/transfer/download/#transfer-scheduler)).

## Non-Regression Check

Before signing, the candidate MUST:

1. decode in the sandboxed path to exactly the tier's dimensions and orientation;
2. carry no EXIF, XMP or ICC beyond the tier's contract;
3. be no larger than 1.25 × the current derivative;
4. score no lower than the current derivative against the source, by the tier's metric, beyond its tolerance;
5. open after seal.

A failure keeps the current derivative and records `(asset, role, format, tuple)` locally as declined, so it is not retried until the tuple changes. A current derivative that itself does not decode skips tests 3 and 4.

## Replacement

Prerequisite: the server verifies the manifest's signer ([#1363](https://github.com/Capsulsaurus/Capsule/issues/1363)) and compares the role's chain head atomically before it accepts a link. Until both exist, two devices can fork a chain and strand what follows, so no client re-optimises and no old blob is released.

A role's chain holds every format of that role, so the effective derivative of `(role, format)` is the **last accepted link naming that format**.

| Aspect         | Rule                                                                                                                                           |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Order          | Seal, upload blob, upload manifest, finalize; the old derivative serves until then                                                             |
| Old manifest   | Kept in the chain forever                                                                                                                      |
| Old blob       | Released once the replacement is finalized, then swept after the grace window ([](/design/filesystem/server/#deletion-and-garbage-collection)) |
| Local old file | Replaced atomically after the server's receipt                                                                                                 |
| Key            | Fresh prefix, under the derivative rules of [](/design/cryptography/encryption/#re-keying-on-rewrite)                                          |
| Quota          | Both blobs count from session creation until the sweep; the account needs room for the new one                                                 |
| Upload failure | Nothing changes; the candidate is dropped, not queued                                                                                          |

## Other Views

| Observer              | Sees                                                                                                                                                        |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server                | A new sealed blob and a signed manifest. The tuple is server-visible plaintext and reveals the client build's age, which `generated_by_client` already does |
| Other device, online  | A sync entry. It swaps the tier when the new blob is fetched, with no flash to LQIP                                                                         |
| Other device, offline | Keeps painting its cached tier; on return a collected address resolves through sync to the new link                                                         |
| Older client          | Verifies and paints a tuple it does not list; never replaces it                                                                                             |
| Album member          | The same as another device; may not re-optimise an album it does not own                                                                                    |
| Share viewer          | Unchanged: a link serves the addresses its record names, and the collector keeps them while it lives                                                        |
| Federated peer        | A new derivative manifest, bounded by the pull budget ([](/design/quota/#federated-blobs))                                                                  |

## CLI

`capsule derivatives status --json` counts current, outdated, unknown and missing per role. `capsule derivatives optimize [--role R] [--limit N] [--dry-run] --json` runs one pass now, skipping eligibility rule 7 only. Both are Planned.

## Validation

| Property                                                                  | Tier  |
| ------------------------------------------------------------------------- | ----- |
| Output change without a tuple change fails the golden test                | Unit  |
| An unknown tuple is never selected                                        | Unit  |
| Each eligibility rule and each non-regression test refuses alone          | Unit  |
| Two devices race: one link lands, one is refused, no loop follows         | Smoke |
| Kill at each step leaves the old derivative readable                      | Smoke |
| Quota returns to its prior level plus the size difference after the sweep | Smoke |
| A newer tuple verifies on an older reader and survives re-encoding        | Unit  |

All are Planned.

## Open Decisions

1. The perceptual metric and tolerance per tier ([#1395](https://github.com/Capsulsaurus/Capsule/issues/1395)).
2. Whether a writer in a shared album may re-optimise with the owner's consent.
3. Whether `params` stays an opaque row number or expands into signed fields.
4. The daily budgets, which are placeholders until measured.
