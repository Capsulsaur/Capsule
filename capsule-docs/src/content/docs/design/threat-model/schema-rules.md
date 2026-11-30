---
title: Schema Rules and Open Questions
description: Schema evolution, forbidden client behaviors, deprecation policy, and unresolved design questions
audit: none
---

Fields live in their owner docs; this doc fixes how they may evolve.

## Schema Evolution and Field Grammar

[](/design/principles/#postels-law-asymmetric):

- **E1. Requests:** unknown fields _inside_ a known schema are preserved verbatim, at every depth. Unknown **top-level** fields are rejected. An undeclared `sidecar_schema` or `crypto_suite_id` is rejected outright.
- **E2. Responses:** unknown fields are preserved verbatim, so a newer server never breaks an older client.
- **E3. Bounded sizes:** every field has a schema-declared maximum, and oversize is rejected.

### Closed Enums

- **E4.** Every enum in a signed or validated structure is **closed per `protocol_version`**: an unknown value is a structural error, never a future value to ignore.
- **E5.** Adding a value requires a new `protocol_version` ([](/design/versioning/#album-protocol-version-pinning)).
- **E6.** Both the server (invariant 16) and client decode enforce closed enums ([](/design/threat-model/validation/)).
- **E7.** Value sets live in their owner docs: actions in [](/design/authorization/#the-closed-action-set), metadata enums in [](/design/metadata/#closed-enum-value-sets), derivatives in [](/design/cryptography/provenance/#derivative-provenance), stacks in [](/design/organization/#stack-membership-schema).

### Timestamp Grammar

- **T1.** `timestamp`/`ts` fields are RFC 3339, **self-asserted and audit-only**, never used for authorization or ordering ([](/design/cryptography/keys/#write-authorization)).
- **T2.** The server records its own `received_at` for time-based policy.
- **T3.** A write-only drift bound (default ±30 days) surfaces broken clocks and is not a security control.

## Forbidden Client Behaviors

- **B1.** An index of negated owner-doc rules. Receivers reject the consequence structurally regardless.

| #   | A correct client never…                                                                                           | Owner                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| F1  | Re-signs under a lower `crypto_suite_id`                                                                          | [](/design/cryptography/primitives/#versioning-identifiers)              |
| F2  | Signs for an epoch whose write-tier key it lacks                                                                  | [](/design/cryptography/keys/#write-authorization)                       |
| F3  | Removes an OR-set `add_id` it never observed                                                                      | [](/design/metadata/#add-id-binding)                                     |
| F4  | Strips `_unknown` or `superseded_captions` on write-back                                                          | [](/design/metadata/#collaborative-metadata)                             |
| F5  | Overwrites or truncates a provenance chain                                                                        | [](/design/cryptography/provenance/#chained-append-only-structure)       |
| F6  | Sends `revoke_all_sessions` without master-key proof                                                              | [](/design/authentication/#explicit-revocation)                          |
| F7  | Decodes remote-origin bytes outside the sandbox                                                                   | [](/design/clients/#sandboxed-decoder)                                   |
| F8  | Promotes an AI tag to a user tag except by a signed op                                                            | [](/design/metadata/#tag-provenance-and-namespacing)                     |
| F9  | Retries `429`/`409`/`426` with the same payload                                                                   | [](/design/threat-model/validation/#protocol-and-capability-negotiation) |
| F10 | Orders a merge or authorizes a write by a self-asserted `ts` or `timestamp`                                       | [](/design/metadata/#collaborative-metadata)                             |
| F11 | Sizes an allocation from a length a server or peer states                                                         | [](/design/networking/#http-transport)                                   |
| F12 | Hashes, seals, derives a key or encodes a signed record with its own re-implementation instead of the shared core | [](/design/threat-model/risks/)                                          |

## Min-Supported-Client Deprecation Policy

1. **Announce** at `/.well-known/capsule/deprecation` at least the announcement window (default 90 days) before cutoff, naming the date and the minimum surviving `protocol_version`.
2. **Warn:** until cutoff, responses carry `X-Capsule-Min-Client-Build` and a `Warning:` header.
3. **Cut off:** the version leaves `[Min, Max]`. Its writes get `426`; reads still succeed.
4. **No stranded data:** every recovery path ([](/design/backup-recovery/#recovery-paths)) still works. Only the old binary is stranded.

- **D1.** The policy is never retroactive: albums pinned to a dropped version stay readable forever, just not writable.

## Open Questions

- **Q1. Cross-server album replication** (deferred to v2). v1 pins each album to one home server. The interim answer is the aggregated album ([](/design/federation/#federated-shared-albums-aggregated-albums)).
