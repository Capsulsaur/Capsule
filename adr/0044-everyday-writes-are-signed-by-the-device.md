# ADR-0044 — Everyday writes are signed by the device, and the identity key signs identity

- **Status:** accepted
- **Date:** 2026-12-01
- **Supersedes:** —
- **Superseded by:** —
- **Contract:** [Keys § User Identity Keys](../capsule-docs/src/content/docs/design/cryptography/keys.md#user-identity-keys-user-iks)
- **Issues:** #1591, #1589

## Context

Sidecars, album, stack and group documents are signed by the user's identity key, the account's root signing key. A
device therefore holds that key in memory for every routine edit, nothing says which device made a change, and revoking a
device does not bound what it signed. Separately, a P-256 signature has a second valid form that anyone can compute, and
record identities hash signature bytes.

## Decision

The identity key signs the device directory, identity and recovery-key changes, the revoke-all proof, the registration
proof and an account revocation certificate. Every everyday write is signed by the device that made it and names it, and
a reader resolves that device in the author's directory. A P-256 signature verifies only in its low-S form, and every
signer converts to it.

## Consequences

- Stored bytes of sidecars and documents change, and readers need the author's directory, which they already fetch for
  manifests.
- Until device revocation exists the gain is attribution, not containment: every enrolled device still holds the master
  key.
- Low-S keeps record identities as they are, and costs one conversion in each signer.
