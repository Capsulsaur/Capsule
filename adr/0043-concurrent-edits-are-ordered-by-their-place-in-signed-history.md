# ADR-0043 — Concurrent edits are ordered by their place in signed history

- **Status:** accepted
- **Date:** 2026-12-01
- **Supersedes:** —
- **Superseded by:** —
- **Contract:** [Merge rules § Register order](../capsule-docs/src/content/docs/design/metadata/merge.md#register-order)
- **Issues:** #1534, #1503

## Context

A caption, a name or a label edited on two devices needs one winner on every device. The code picks the later wall-clock
time, then the larger device id. A model of that code shows three faults: a device whose clock is ahead wins every later
edit, two values one device stamps with the same time make replicas disagree, and the log of displaced values grows by
re-merging and keeps entries in arrival order. Album, stack and group documents have no history to order by at all.

## Decision

A register write is ordered by its position in the signed history that carries it, then by device id, then by the hash
of its value. An asset's history is its provenance chain. Album, stack and group documents get one: each version names
the one it replaces and its number, and a server accepts a version only on the current one. A write made on a stale base
is merged and re-signed on the current one. The displaced log keeps the sixteen highest writes by the same order. The
writer's clock is recorded and orders nothing.

## Consequences

- The state of a register is a function of the set of writes seen, so merging converges with or without a server.
- Between two edits made apart, the one accepted last wins.
- Stored bytes change for every register and document: this is cheap only before the freeze.
- Roads not taken: a logical counter, which a member could set high once and win forever; the wall clock with fixes,
  which still lets a wrong clock decide.
