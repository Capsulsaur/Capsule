# Roadmap

The order Capsule ships in. Work is tracked in GitHub issues; this page holds only the order.

1. **Core and server.** Formats frozen, every path that could lose an original closed. Milestone
   [MVP: dogfood](https://github.com/Capsulsaurus/Capsule/milestone/2).
2. **CLI and TUI.** The reference client, complete and robust on real data. Same milestone; the gate
   is [#687](https://github.com/Capsulsaurus/Capsule/issues/687).
3. **macOS**, the first app used daily on real data. Milestone
   [macOS dogfood](https://github.com/Capsulsaurus/Capsule/milestone/3).
4. **iOS and iPadOS**, then **Android**. Milestone
   [v1.0.0](https://github.com/Capsulsaurus/Capsule/milestone/1) and later.
5. **Web and tvOS** serve the core viewing and sharing scenarios only.

Work is ordered by the cost of validating it again. A change to stored or signed bytes
(`format-break`), the wire contract or recovery comes first. Additive work that is tested locally
can wait, and small user-visible pieces of it join day one.

Issues labelled `track:deferred` are not drained automatically.
