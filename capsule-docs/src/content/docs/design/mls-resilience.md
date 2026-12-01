---
title: MLS Resilience
description: How Capsule's MLS layer recovers from lost commits, state divergence, and group corruption
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:f3128062bed5922144db8d8ad8dbadf33d055ce9e71f93dd280dba803a16dea6
  basis: sha256:1de79582cf0bc94a4433cc18235e7f834a8ab552b1603c25d93c3da98f428718
---

Recovery contracts for the honest MLS failures the base protocol leaves open (`capsule-core/src/crypto/authority/openmls_authority/resilience.rs`). Steady state: [](/design/cryptography/mls/). Attacks: [](/design/threat-model/).

## Failure Modes

### Lost commit

A device's commit never reaches the server.

- **L1.** A device that does not see its epoch on the server's chain within a detection timeout re-submits with backoff.
- **L2.** Duplicates are rejected, so retries are safe.
- **L3.** An exhausted retry budget is surfaced to the user, never silently dropped.

### State divergence

- **D1. Local is behind:** replay the missed commits from the server's chain.
- **D2. Local is ahead** (it holds a commit the server's chain lacks): treat it as a lost commit ([](#lost-commit)) first.
- **D3.** A device that is ahead discards its state and **re-bootstraps in full** only after the retry budget is spent, or on a _provable fork_, where the server has advanced past the parent with a different commit.
- **D4.** Partial repair is never attempted.

### Concurrent commits with the wrong ordering

- **O1.** When two members commit in the same epoch, MLS ordering decides the winner, and the loser is **automatically re-proposed** against the resulting epoch, without a prompt.
- **O2.** Invariant: one write-tier key per epoch.

### Group re-keying ceremony

- **K1.** A full-group re-key rotates every leaf and opens a fresh epoch. Every member exports that epoch's AMK from the MLS key schedule and escrows it **before** first use ([](/design/cryptography/keys/#where-an-amk-comes-from)), and the committer mints the epoch's write-tier key.
- **K2.** It runs as quiesce → commit chain → resume, on the crash-resumable, `intent_id`-keyed machinery of the album upgrade ceremony ([](/design/versioning/#album-upgrade-ceremony)).
- **K3.** The album stays on the prior epoch until the ceremony completes, so two write-tier keys are never live at once.
- **K4. Triggers:** admin, suspected compromise, or scheduled policy.
- **K5. Stalled run:** any of the album owner's devices recovers the AMK lineage from the account's album key escrow ([](/design/backup-recovery/#album-key-escrow)), which holds every escrowed epoch's AMK and the album's write-tier and admin seeds, and drives a clean epoch. OGKs, which would hold the lineage for the owner set as a whole, are post-v1 ([](/design/cryptography/keys/#owner-group-keys-ogks)).

## Recovery Posture

- **P1.** The server chain is authoritative. The server can order commits but cannot forge MLS state.
- **P2.** Re-bootstrap is always available: another device can remove and re-add a broken device ([](/design/cryptography/mls/#add-new-device-for-existing-member)).
- **P3.** Losing MLS state loses the in-flight ratchet, not access to data. A corrupted ratchet recovers through recovery paths 1, 3 or 4 ([](/design/backup-recovery/#recovery-paths)).
- **P4.** Divergence is quarantined and shown to the user, never silently accepted.

## Contract Skeleton

- **S1.** A single `reconcile_with_server` entry point serves every failure mode. Its `ReconcileOutcome` is one of:

| Outcome         | Needs        |
| --------------- | ------------ |
| `UpToDate`      | —            |
| `Reconciled`    | —            |
| `Diverged`      | User action  |
| `Unrecoverable` | Re-bootstrap |

- **S2.** Re-keying is `rekey_group`.

## Validation

- **V1. Lost commit (smoke):** a network failure during a commit; the retry succeeds without producing a duplicate epoch.
- **V2. Divergence (unit):** state that disagrees with a mocked chain is detected, and reconciliation reaches the server's state.
- **V3. Concurrent rotation (smoke):** the two rotations serialize, and one replays on top of the other.
- **V4. Re-key atomicity (smoke):** a crash mid-ceremony resumes on restart.
