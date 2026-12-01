---
title: Weight Registry
description: The signed append-only list of model weights, the project release keys behind it, and recovery from a stolen key or a fork
maturity: tentative
audit: none
governs: none # unbuilt; the record, verifier and fetcher come with #1276
---

Model weights change more often than apps, so they are released without a client build. A client then runs a file it fetched from the internet, over every decrypted photo, and publishes what it computed to other people. The weight registry says which files those may be. It is the only thing Capsule signs as a project rather than as a user, and none of it is built.

## Threat

A mirror or a compromised host serves other bytes for a known model. Someone rewrites the list, or replays an old one to undo a withdrawal. A signing key is stolen.

**Limits.** A withheld head goes unnoticed: a host that keeps serving the registry from before a `yank` delays that yank for every client that reads it nowhere else. A bound needs a signed head that expires, which conflicts with keeping clocks out of validity ([](#k1)), and waits on a decision before this is built. A stolen registry key is trusted up to its bound until the root supersedes it. If the successor root is stolen, only a client release recovers.

## Design

The registry is a log in the repository, published with every change. Each record is chained to the one before it and signed. Release records are signed by a registry key that a record in the same log delegates, so changing that key needs no client release. The two root keys are compiled into every client, and only they delegate.

```mermaid title="Who signs what"
flowchart LR
    active["Active root<br/>offline"]:::accent
    successor["Successor root<br/>offline, held apart"]:::accent
    key["Registry key<br/>hardware token"]:::store
    log["release, supersede, yank"]:::server
    client["Client"]:::client
    active -->|"delegate, checkpoint"| key
    successor -->|"delegate: retires the active root"| key
    key --> log
    log -->|"must extend the cached copy"| client
```

## The Log

:::rules[Records]{planned="#1276" open="a bound on the head's freshness"}

R1. The registry is a signed, append-only list of every weight release, and the only source of truth for which `(model_id, model_version)` pairs exist. Corrections and withdrawals are new records, `supersede` and `yank`, never edits.

R2. A release record identifies the release: `model_id`, `model_version`, task, `pipeline_version` and `released_at`. It names the bytes by SHA-256 and size with one or more source URLs; a platform recogniser names its framework and version instead ([](/design/ai/#text-recognition)).

R3. It also carries what admits and runs the release: the weight licence, every training dataset with its licence and any exception ([](/design/licensing/#model-weights-and-datasets)); the evaluation sets, scores and the comparison that justified it; a known-answer input, its output and a tolerance; the fixed constants its postprocessing reads; and the device floor, as minimum RAM and tier.

R4. A fetched registry must extend the cached one byte for byte. One that drops, reorders or rewrites a record, or fails a signature, is refused and the cached one stays, unless F1 admits it.

R5. A client that meets a synced AI output whose pair its snapshot lacks refreshes the registry first. If the pair is still unknown, it refuses the output and keeps the asset's other data.

R6. The publishing gate refuses to sign a record that would push its tier over its ceiling ([](/design/ai/#feature-map)). A shared backbone counts once, in the lowest tier that uses it. Clients do not recheck ceilings.

:::

## Project Release Keys

The keys are generated offline by the maintainer, never by a client. All are hybrid Ed25519 and ML-DSA-65 ([](/design/cryptography/primitives/#signature-scheme)).

:::rules[Release keys]{planned="#1276" complete}

K1. Validity is decided by log position, never by a clock. `released_at` is self-asserted.

K2. Every record's signature covers its `seq` and the hash of the record before it, so it cannot be replayed at another position or in another log.

K3. Every client compiles in two root public keys, the active root and a pre-committed successor, made at one offline ceremony. A root signs only `delegate` and `checkpoint` records and lives on hardware tokens with sealed offline backups. The successor's are held apart, and it is unused until a rotation or a compromise.

K4. The registry key signs only `release`, `supersede` and `yank`. It lives on a hardware token and is never a CI secret.

K5. A `delegate` names one registry key and `max_seq`, the last position it may sign. A release record at position `n` verifies only under the most recent `delegate` before `n`, and only if `n` is at most `max_seq`. A fresh one is published before a delegation runs out.

K6. Rotating the registry key is a new `delegate` and needs no client release. Records the old key signed before it stay valid, and later ones are refused.

K7. Rotating the root is a `delegate` signed by the successor. From that position every client, updated or not, refuses the old root; delegations it signed earlier stay valid. A client release then compiles in the successor as active with a new successor.

K8. Retirement is sticky. A client that has seen the retiring `delegate` records it locally, and no fetched log, fork or `checkpoint` reverses it.

:::

## Failure handling

:::rules[Compromise and forks]{planned="#1276" complete}

F1. A client accepts a log that diverges from its cache only if all four hold: a root-signed `checkpoint` in it, naming a position and its hash, covers the common prefix; a later `delegate` in it supersedes the key that signed every cached record past the divergence; neither is signed by a root the client no longer trusts; and the divergence lies after every root-signed record in the cache. Any other divergent log is refused as a rollback.

F2. On accepting it, the client discards the forked suffix and its AI outputs, and regenerates them ([](/design/ai/#generation-cutover)).

F3. A stolen registry key is superseded by a root-signed `delegate`. What it published before is withdrawn with `yank` records, never by rewriting the log.

F4. If the active root is stolen, K7 runs at once and takes effect without a client release. The holder of a stolen successor can retire the active root, and only a client release replacing both recovers.

:::

## Validation

Not tested, because unbuilt. The tests that must exist: an unknown pair refused; a log that drops, reorders or rewrites a record refused; an overridden URL serving other bytes refused; a record at `max_seq` accepted and the next refused; an old-root signature refused after a successor `delegate` and kept before it; a `delegate` by neither root refused; a divergent log accepted only as F1 says, and refused when it would discard a root-signed record or is signed by a retired root; a record replayed at another `seq` or after another hash refused; a tier over its ceiling refused before signing.

## Gaps

The registry, its keys and the head's freshness [#1276](https://github.com/Capsulsaurus/Capsule/issues/1276), the licence gate [#1453](https://github.com/Capsulsaurus/Capsule/issues/1453).
