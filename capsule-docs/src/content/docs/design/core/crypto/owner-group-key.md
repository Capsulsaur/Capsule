---
title: Owner Group Key
description: The deferred key for libraries with several co-owners, the format space reserved for it, and what must not claim it
maturity: tentative
audit: none
---

The owner group key (OGK) lets **several co-owners hold one library**, so that any one of them recovers every album without the others. It is **deferred past v1**, and nothing implements it. [](/design/cryptography/keys/#owner-group-keys-ogks) owns the sketch; this page owns the boundary around it.

## Where It Lives

No module exists, and none is listed as planned. The only traces in code are doc comments in `capsule-core::drop` and `capsule-library::lifecycle::drops` naming a future re-wrap; they assert nothing at run time.

Public surface: none. No wire field, escrow slot, error code, CLI command or FFI type carries an OGK.

## Purpose

| Question                                    | Answer                                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Whose key is it?                            | One per library `owner_id`, held by every co-owner's devices                                                        |
| What does it seal?                          | Each album's AMK versions, never file keys or assets                                                                |
| What does it add over album membership?     | Recovery of albums a co-owner never joined, and one library identity for several accounts                           |
| Does one account with many devices need it? | No: every enrolled device holds the master key and the album escrow ([](/design/backup-recovery/#album-key-escrow)) |
| Does a shared album need it?                | No: album membership delivers the AMK ([](/design/cryptography/keys/#album-master-keys-amks))                       |
| Does partner sharing need it?               | No: it adds album members ([](/design/authorization/#partner-sharing))                                              |
| Does a sponsored account need it?           | No: the sponsor holds the sponsoree's key-encryption key ([](/design/protocol/identity/sponsored-accounts/#keys))   |
| Does trusted-contact recovery need it?      | No ([](/design/backup-recovery/#opt-in-trusted-contact-recovery))                                                   |

## v1 Substitutes

| Need                                | v1 answer                                                                                                  |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Survive loss of every device        | Master-key escrow plus album-key escrow                                                                    |
| Survive loss of the recovery secret | A remaining device, Shamir shares, or a trusted contact                                                    |
| Two people share everything         | A shared album per collection, or partner sharing                                                          |
| Guest drops opened by any device    | The Drop Key is sealed under the master key, which every device of the account holds                       |
| Library settings across devices     | Blocked: [](/design/metadata/#the-library-settings-document) is keyed by the OGK and waits for another key |

## Reserved Format Space

Reserved means: a v1 writer never emits it and a v1 reader refuses it, so a later version can define it without reinterpreting old data.

| Space                                   | Reservation                                                      | Enforced today                                                    |
| --------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| `owner_id` distinct from `user_id`      | Kept distinct in every schema that has both                      | Schema only; every owner is one user                              |
| HKDF label prefix `owner-group/`        | No other use                                                     | No                                                                |
| MLS exporter label prefix `capsule ogk` | No other use                                                     | No                                                                |
| Master-seal purpose `ogk`               | No other use ([](/design/cryptography/keys/))                    | No                                                                |
| Escrow slot kind                        | A new slot beside identity and albums, never a new use of either | Both slots refuse a blob of the wrong kind                        |
| Directory and manifest fields           | None reserved; an addition is a new optional key                 | Directory and asset manifest only; derivative manifests drop them |
| `key_epoch` in the blob header          | Always an album epoch or 0; never an OGK epoch                   | Header Planned                                                    |

No format carries an empty or placeholder OGK field.

## What Must Not Claim It Exists

A page, string, comment or error that says the OGK holds, escrows or recovers anything **in the present tense** is a defect. Until it exists:

- no recovery path counts it;
- no damage bound relies on it;
- no UI offers co-ownership;
- no test fixture mints one.

Statements to bring in line are listed here so the owner pages can be corrected; they stay normative for a later version only:

| Page                                              | Statement                                             |
| ------------------------------------------------- | ----------------------------------------------------- |
| [](/design/cryptography/keys/)                    | AMKs are escrowed "in the OGK", in the opening list   |
| [](/design/backup-recovery/#recovery-paths)       | Path 3 is listed as an independent path               |
| [](/design/web-upload/#1-provision-native-client) | The Drop Key's private half is escrowed under the OGK |
| [](/design/threat-model/)                         | Per-user compartment lists the OGK                    |

## Constraints on a Later Design

Any future design MUST:

1. respect [](/design/backup-recovery/#single-root-invariant): the OGK is a wrap reachable from each co-owner's master key, never a second root;
2. seal keys only, so removing a co-owner never re-encrypts assets;
3. rotate on every owner-set change, and re-escrow only AMKs minted afterwards, stating plainly that a removed co-owner keeps what it held;
4. be opt-in per library, with v1 libraries unchanged until they opt in;
5. be additive in every signed record, and ship as a new `protocol_version`;
6. never let the server add an owner: an owner-set change is owner-signed.

## Defers To

- Key hierarchy: [](/design/cryptography/keys/#key-chain).
- Group operations: [](/design/cryptography/mls/#membership-operations).
- Ownership rows: [](/design/filesystem/server/#ownership-partitioning-and-quota).

## Validation

| Property                                              | Tier | Today                                |
| ----------------------------------------------------- | ---- | ------------------------------------ |
| No v1 module declares an OGK type, label or slot      | Unit | Planned                              |
| A blob sealed for one slot kind is refused in another | Unit | Runs for identity and album slots    |
| Unknown directory and asset-manifest keys survive     | Unit | Runs; derivative manifests drop them |

## Open Decisions

1. Which key carries the library-settings document in v1: a dedicated master-key subkey, or the document waits.
2. Whether co-ownership is wanted at all once partner sharing ships; if not, this page and the keys section are removed.
3. Whether the label reservations are enforced by a constant or by this table alone.
