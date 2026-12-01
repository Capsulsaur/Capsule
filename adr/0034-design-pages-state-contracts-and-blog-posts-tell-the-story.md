# ADR-0034 — Design pages state contracts and blog posts tell the story

- **Status:** accepted
- **Date:** 2026-11-29
- **Supersedes:** —
- **Superseded by:** [ADR-0041](0041-pages-argue-then-bind-in-rule-blocks.md), in part: a page gives its reasons
- **Contract:** [Core Principles § Doc Structure](../capsule-docs/src/content/docs/design/principles.md#doc-structure)
- **Issues:** #1404

## Context

Design pages carried rationale inline by rule, and grew to about 165,000 words. An auditor could not read a contract without reading the argument for it, and the same argument was told on several pages.

## Decision

A design page states the contract, with at most one sentence of reason where the rule is unusable without it. An ADR records the decision and the options rejected. A blog post explains it to readers and is never normative or the only record. A code comment says why this implementation.

## Consequences

- An assumption or a property the contract depends on is part of the contract, so it stays.
- A page links its story; the link renders as a card.
- A post may report an experiment only with data that exists.
