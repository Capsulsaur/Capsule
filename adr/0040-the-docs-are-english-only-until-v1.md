# ADR-0040 — The README and the docs site are English only until v1

- **Status:** accepted
- **Date:** 2026-12-01
- **Supersedes:** —
- **Superseded by:** —
- **Contract:** [Internationalization](../capsule-docs/src/content/docs/design/i18n.md)
- **Issues:** #1525

## Context

Twelve READMEs and seventy-two pages were machine-translated, none reviewed by a fluent reader. Every English edit
invalidated twelve copies, and every overclaim was published thirteen times.

## Decision

The translated READMEs and pages are removed, and their routes redirect to English. The app catalogs under `locales/`,
their gates ([ADR-0035](0035-translations-track-their-source.md)) and the README translation tool stay.

## Consequences

- Readers of other languages lose pages nobody could vouch for.
- Restoring them at v1 is a tracked issue. The old text is in git.
