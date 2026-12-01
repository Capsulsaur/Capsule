# ADR-0042 — Agents implement, and a human decides

- **Status:** accepted
- **Date:** 2026-12-01
- **Supersedes:** —
- **Superseded by:** —
- **Contract:** [The cycle](../capsule-docs/src/content/docs/development/cycle.md)
- **Issues:** #1525

## Context

`AI.md` required a person to review every line by hand and to understand all of it. One maintainer working with many agents
does not do that, and a public policy that says otherwise is false.

## Decision

The maintainer decides the design, the threat model, the formats and the accepted risks, and answers for what is merged.
Agents implement, test, review and attack. What stands in for reading every line is evidence that does not depend on
the agent that produced it: rules that can fail a test, gates, separate drivers and oracles, and repeated runs of
the real system on synthetic data.

## Consequences

- No security claim rests on an agent having reviewed something, and none of this is an independent audit.
- Contributors answer for what they submit, however it was made.
- The design has to be legible to a human, or the one decision that is theirs is empty.
