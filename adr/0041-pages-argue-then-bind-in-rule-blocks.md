# ADR-0041 — Pages argue, then bind in rule blocks

- **Status:** accepted
- **Date:** 2026-12-01
- **Supersedes:** —
- **Superseded by:** —
- **Contract:** [Developer docs](../capsule-docs/src/content/docs/design/developer-docs.md)
- **Issues:** #1525

## Context

[ADR-0034](0034-design-pages-state-contracts-and-blog-posts-tell-the-story.md) limited a page to one sentence of reason, and the rationale moved to posts that were never
published. Pages became about 3,800 bold labels on bullets, in no order, with no sign of which lists were whole, which
rules were built, or how one followed from another. Labels could not be linked, so no check could tell a live citation
from a dead one. Copied constants and module lists were wrong within weeks.

## Decision

A page gives its problem, its threat, its design with the reasons, and then its rules. A rule is written in a
`:::rules` block: an anchor, a label, a statement, and the issue that tracks it when it is not built. A block says whether
it is whole. Code values are shown from the source. A page names the files it governs, and that list is the only map
from code to pages. This amends ADR-0034: the argument returns to the page, and the rejected options stay in ADRs.

## Consequences

- Old labels resolve through `capsule-docs/rule-ledger.tsv`, where each is kept, merged, moved or dropped with a reason.
- Page routes and `invariant N` numbers stay, since code cites them.
- Whether a rule is built is declared by its author and not proven by a check.
