---
title: Share Links
description: Non-registered-account share link generation, permission model, and public-share serving
audit: none
---

A share link grants view access to an album or asset to someone without a Capsule account, a non-registered account ([](/design/authentication/#account-types)) with no master key, IK or MLS membership. [](/design/cryptography/keys/#non-registered-accounts) owns the key material and this doc owns the rest. Code: `capsule-core::sharing`, `capsule-server::share`, `capsule-server::routes::share`.

## Scope (v1)

- **S1.** View-only links to one asset or a whole album, with optional passphrase, optional expiry and revocation.
- **S2.** Out of scope are **writable links**, since a guest has no write key or MLS seat (guest contribution is [](/design/web-upload/), a separate capability), and **per-recipient analytics**, since the server knows a link was used, not by whom.

## Security Contract

Normative.

- **C1. URL format.** `https://server.tld/s/{opaque_id}#{secret}`.
- **C2.** The secret is in the **fragment** and never reaches the server.
- **C3.** `{opaque_id}` carries no scope, which is resolved from the server's record.
- **C4. Opaque-id entropy.** `{opaque_id}` MUST be a **random 128-bit** CSPRNG value, never a UUIDv7 or other structured or sequential id.
- **C5. One `404`.** Not-found, revoked, expired, a malformed id and a blob the link does not name all return the same `404`, never `410`.
- **C6.** The public path discloses nothing about the link: no owner, album, scope or expiry.
- **C7. Rate limits.** The serve path is limited **per `{opaque_id}`** and **per source IP**, charged before the link is resolved and failing closed.
- **C8.** The per-source budget is charged first, so a source that has spent it cannot drain a link's budget.
- **C9.** The budgets are in [](/design/authorization/#rate-limits).
- **C10.** Both limits answer `429 error.share.rate_limited` with a retry instant.
- **C11.** An IPv6 source is its `/64`.
- **C12. Byte budgets.** Each response that carries bytes is also charged its length (the range's length for `206`) against a per-source and a per-link bytes-per-hour budget, in one weighted charge before the body is sent, in the same order as the request budgets. A response that does not fit is refused whole with the same `429`; a response is never truncated to fit.
- **C13.** The byte budgets are in [](/design/authorization/#rate-limits), and the federation weighted charge ([](/design/federation/#per-peer-compartmentalization)) is the model.
- **C14. Key material.** A link carries **file keys, never an AMK**.
- **C15.** An asset link carries that asset's file key; an album link carries the file key of each asset it covers.
- **C16.** The keys travel in the link's scope as authenticated key envelopes ([](/design/cryptography/encryption/#key-envelopes)) under the link secret, and under the passphrase layer when there is one.
- **C17.** With file keys, what a viewer can decrypt is exactly what the record enumerates.
- **C18.** An album link covers the album's assets at issue and never grows; sharing assets added later takes a new link.
- **C19. Source address.** The source is the client address resolved through the deployment's trusted proxies (`TRUSTED_PROXIES`, `TRUSTED_PROXY_HOPS`). A forwarding element is believed only when the hop that sent it is one the deployment named.
- **C20.** Exactly one forwarding field is read, the one `TRUSTED_PROXY_HEADER` names (`X-Forwarded-For` by default, or `Forwarded`), and it holds only if each named proxy appends to that field itself. The other field is ignored, so a named proxy that passes a client's copy of it through unchanged vouches for nothing ([](/guides/self-hosting/#configure)).
- **C21. Passphrase unwrap is client-side.** The server stores only the **wrapped** secret and never receives the passphrase; the client unwraps with the password-based KDF ([](/design/cryptography/primitives/#password-based-kdf)).
- **C22.** The wrapped-secret endpoint shares the serve-path limits, and the Argon2id cost is the brute-force backstop.
- **C23. The privacy strip happens at issue.** The issuing client applies the strip from [](/design/metadata/#privacy-on-export) to every covered sidecar before sealing.
- **C24.** The default strips every row. An opt-in is chosen for that one link and never stored, so the next link is strict again.
- **C25.** The server cannot strip, because share metadata is sealed under the fragment it never sees; its half is **containment**: a link serves **only the content addresses its own record enumerates**.
- **C26. Home-server-only serving.** Only the album's home server ([](/design/federation/#album-ownership-v1-single-home-server)) serves a share. A peer answers with a structured `{ home_server }` JSON pointer, never an HTTP redirect (open-redirect risk) and never content.
- **C27. Revocation is read on every request.** Each serve resolves the link and its revocation and expiry from the database, which every replica shares, so revocation takes effect on the next request.
- **C28.** A store that cannot answer fails closed with the statuses of [](/design/authorization/#when-the-counter-store-fails), never "live" and never the `404`.
- **C29.** Served ciphertext is `Cache-Control: private`, so no shared cache holds it; what a viewer already fetched, together with the fragment, cannot be recalled.
- **C30. Server-served code.** A browser viewer runs code the server serves ([](/design/clients/#web-client)), and that code reads the fragment. "The server never sees the secret" therefore holds against a server that serves honest code, not against one that serves code to exfiltrate the fragment or the plaintext. Subresource integrity does not close this, because the server also serves the page that names the hashes.
- **C31.** The bound is stated, not hidden: an installed native client MUST open share links itself, so the link never runs server code, and each release publishes the web bundle's hash from a reproducible build, so a third party can check what a server serves. Guest drops have the same bound ([](/design/web-upload/#two-confidentiality-properties)).

## Contract Skeleton

- **K1.** The public serve path is `GET /s/{opaque_id}`, which answers `{ metadata_hash, passphrase_protected }`, plus the blobs the link names (the sealed record or ciphertext, `Range` supported) and the passphrase-wrapped scope (`404` when the link has no passphrase).
- **K2.** The owner issues and revokes links under `/v1/shares`.
- **K3.** Shapes are in [](/reference/api/shares/).

### The share metadata record

- **M1.** The blob at `metadata_hash` is a `share-metadata/v1` record: canonical CBOR sealed under `HKDF(ikm=link_secret, salt=opaque_id, info="share-metadata/v1")`, which the server cannot open.

Fields:

- **M2.** `version`: readers refuse any other value.
- **M3.** `expires_at`: for display only; the server enforces expiry from its own record.
- **M4.** `link_scope`: the scope, present **iff** the link has no passphrase. A passphrase link's scope MUST NOT appear here, since the fragment alone opens this record.
- **M5.** `assets`: per-asset parameters (`asset_id`, `content_hash`, `content_type`, `size`, `nonce_prefix`) under the manifest's wire rules, and an optional `sidecar`. The file keys are in the scope ([](#security-contract)), never here: a passphrase link's keys must stay behind the passphrase.
- **M6.** `assets[].sidecar`: the canonical CBOR of the asset's sidecar **after** the strip from [](/design/metadata/#privacy-on-export), and the only place capture metadata travels. It is unsigned once anything was stripped, because the library signature covered the removed fields. It is wire-absent when the issuer sent none, so the field is additive within `share-metadata/v1` and a reader that predates it ignores it. A reader refuses a sidecar that does not decode or that names another asset. Any other field that adds capture metadata MUST be added already stripped.

Viewer sequence:

1. **M7.** Fetch the link.
2. **M8.** Fetch and open the record with the fragment. A record that does not open is "unavailable", like a missing link.
3. **M9.** If `passphrase_protected`, fetch the wrapped secret and prompt.
4. **M10.** Fetch and decrypt each asset's `content_hash`.

### Issuing a link from a native client

- **N1.** The client mints the opaque id, fragment secret and scope, builds the record from each asset's head manifest and sidecar, and issues it through the generated SDK operation.
- **N2.** An album link covers every asset not in the trash at issue; the scope carries one file key per covered asset, recovered under the asset's own `key_mode` (derived, or unwrapped from an adopted drop's `wrapped_file_key`).
- **N3.** Trashed assets cannot be shared.
- **N4.** The fragment is never in a request.
- **N5.** CLI: `capsule share create|revoke`.

### Storing the record

- **T1.** The record travels as the optional base64 `metadata_blob` of `POST /v1/shares`, optional so older clients still issue.

The server, in order:

1. **T2.** rejects `400 error.share.malformed` if it is not base64, exceeds **8 MiB**, or does not hash to `metadata_hash`;
2. **T3.** admits the link as metadata growth under [](#quota) (`403 error.quota.grace_locked` past grace), with or without a record;
3. **T4.** charges the record, refusing `403 error.quota.exceeded` at the hard limit, and only then stores it;
4. **T5.** only then records the link, so no viewer resolves a link whose record is not servable.

- **T6. Garbage collection.** The collector treats any blob in a **live** link's serve set as referenced. When the last such link is revoked or expires, the blob becomes an ordinary orphan.

#### Quota

- **Q1.** The record counts against the issuing account's quota.
- **Q2.** Bytes are attributed per content address, so re-sharing is free and never refused over the limit.
- **Q3.** The charge precedes the store, so a refused record never reaches it, and both run to completion even if the request is cancelled. A crash between them leaves an uncredited charge, accepted as bounded by the hard limit.

## Failure Modes

- **F1. Enumeration:** 128-bit ids, rate limits, one `404`.
- **F2. Revoked link served:** single authoritative home server; revocation is read on every request and fails closed.
- **F3. Passphrase brute force:** Argon2id, client-side unwrap, rate-limited endpoint.
- **F4. Egress abuse through a public link:** byte budgets per source and per link.
- **F5. Viewer keeps keys after revocation:** bounded to the file keys of the assets the record named.
- **F6. Held asset:** the serve path applies the asset's serving hold ([](/design/moderation/#takedown)) and answers the `404`.

## Known Gaps

- An album link seals the album's AMKs, one per epoch, instead of per-asset file keys.
- Share serving has request budgets only, with no byte budget ([#1442](https://github.com/Capsulsaurus/Capsule/issues/1442)).
- The share serve path consults no serving hold.
- Native clients do not yet claim share links, and no release publishes a web-bundle hash ([#1469](https://github.com/Capsulsaurus/Capsule/issues/1469)) ([#1470](https://github.com/Capsulsaurus/Capsule/issues/1470)).

## Validation

- **V1. Opaque-id entropy (unit):** ids are 128-bit and non-sequential.
- **V2. Enumeration (smoke):** not-found, revoked and expired give an identical `404`; limits apply.
- **V3. Client address (integration):** a spoofed `X-Forwarded-For` from an untrusted peer is ignored, a trusted hop's is honoured, and the per-source budget trips independently of the per-link one.
- **V4. Passphrase locality (unit):** the passphrase never crosses the wire.
- **V5. Revocation (smoke):** honoured on the next request; fails closed when state is unreachable.
- **V6. Key material (unit):** an album link's opened scope holds exactly one file key per covered asset and no AMK; an asset outside the record cannot be decrypted with anything the scope holds.
- **V7. Byte budgets (conformance):** a response larger than what is left of either window is refused whole; racing charges admit exactly what fits.
- **V8. Strip and containment (unit):** the recipient-opened record carries no boundary-crossing field, the library sidecar is unchanged, and an opt-in reaches one link only; a link serves nothing outside its record.
- **V9. Home-server-only (unit):** a peer returns a pointer, never content.
