---
title: Authentication
description: Identity, account portability, session and access tokens
audit: none
---

- **G1.** The server can prove a request comes from a session it issued, not who the user is.
- **G2.** The **master key**, held client-side, is the identity root.
- **G3.** Every login credential authenticates a _session_ only, and the master key never derives from, and is never visible to, the credential verifier.

Endpoint shapes and status codes are in [](/reference/api/auth/).

## Account Types

- **AT1. Registered accounts** have a unique identity and their own master key, and sign in with password (+ optional TOTP) or OIDC ([](#choosing-an-auth-path)).
- **AT2. Delegated/sponsored accounts** have their own keys, wrapped under a random per-sponsoree KEK that the sponsor's master key wraps, and no recovery path of their own. The sponsor authenticates and manages them and has full access ([](/design/cryptography/keys/#delegatedsponsored-accounts)).
- **AT3. Non-registered accounts** have no identity or master key: share links ([](/design/share-links/)) encapsulate keys to the link secret, and web-upload links ([](/design/web-upload/)) let a guest seal to a link-scoped key with no read access.

## Creating an Account

- **CA1.** Registration takes **an address, a password and the account's identity anchor**, and signs the caller in with a token pair.
- **CA2.** No display name, username or invitation code: the server stores as little about a person as it can.
- **CA3.** Passwords have a 12-character floor and no composition rule.
- **CA4.** A taken address is `409 error.auth.user_already_exists`, an account oracle by decision, bounded by the per-source registration budget ([](/design/authorization/#rate-limits)). Every attempt whose body parses, refused ones included, is charged.
- **CA5. Open registration needs a default quota.** The server refuses to start with password registration enabled and no default quota limit, unless the operator sets the default to `unlimited` explicitly ([](/design/quota/#thresholds-and-states)).
- **CA6.** A new account has **no device directory and therefore cannot write** (invariant 7 of [](/design/threat-model/validation/#server-side-validation-invariants)), so the client publishes its first directory immediately after registering ([](/design/device-enrollment/#first-device-enrollment)).
- **CA7.** There is no token introspection.
- **CA8.** There is no password reset; recovery is the escrow blob ([](/design/backup-recovery/)).

### The Identity Anchor

- **IA1.** The anchor is the User IK public key ([](/design/cryptography/keys/#user-identity-keys-user-iks)) that every directory publish and every global sign-out verifies under ([](/design/cryptography/keys/#device-directory)).
- **IA2.** Whoever sets it owns the account's write identity for the account's life, so no credential the server verifies may set or change it after the fact.
- **IA3. A password account is anchored at registration.** The request carries the IK public key and an IK signature over a domain-separated message naming the address and this server's origin (proof of possession). A bad proof is `400`, and nothing is created. There is no window between creating the account and pinning its anchor in which a phished password can pin a different one.
- **IA4. An OIDC account is anchored by its first directory publish.** Its first sign-in creates it before any client key exists. The window is accepted because squatting it requires the identity-provider credential, and on that path the provider is the account's root by decision ([](#choosing-an-auth-path)).
- **IA5. No sign-in credential and no operator command replaces an anchor.** Neither a password, a second factor nor a provider assertion can. It changes only by a recovery-signed identity rotation ([](/design/cryptography/keys/#identity-rotation)), which needs the one secret no device or server holds.
- **IA6.** The first directory publish, which must verify under the anchor, pins the recovery verification key beside it.
- **IA7. An account that never publishes a directory is swept 7 days after registration.** It cannot have written anything, so deleting it loses nothing and frees the address.
- **IA8.** The client persists the master key and IK before it registers, so a crash between registering and publishing resumes ("finishing setup") rather than orphaning the anchor.

### Passkeys Are Not in v1

- **PK1.** No passkey surface ships. Building one is new work and reopens the `rustls`-only rule ([](/design/networking/#transport-security)), because `webauthn-rs` links `openssl` for attestation parsing.

### The Second Factor

- **SF1.** TOTP is the local path's second factor.
- **SF2. Login with a confirmed factor answers `202 Accepted` with a challenge.** No session, cohort or refresh token exists until it completes. Clients read the `202` from the status, and the SDK returns a `LoginOutcome`, never a challenge shaped like a failure.
- **SF3. Verifying the challenge opens the session**, so the advisory `cohort_hash`/`device_id` ride that request.
- **SF4. A challenge is single-use.** The session it opens burns it; a completed challenge is never re-armed for another code inside its 5-minute life.
- **SF5. Every route that checks a code is charged twice, before the code is checked**: once per challenge and once per account ([](/design/authorization/#rate-limits)). The routes are verify-login, verify-enrollment and disable. The challenge is the login challenge, the pending enrollment, or the session presenting the disable.
- **SF6.** The per-challenge counter bounds one ceremony. The per-account counter bounds the loop of minting fresh challenges. The per-account counter cannot be spent by a stranger, because every route that reaches it requires the password or a live session first.
- **SF7. Enrollment requires a fresh credential** ([](/design/authorization/#freshness-gated-operations)) and gates nothing until confirmed. It issues a secret and an `otpauth://` URI, is refused over a confirmed factor and replaces a pending one.
- **SF8.** The confirming code is **spent** into the replay ledger.
- **SF9. Disabling requires a live code**, not just a session.
- **SF10. A code is accepted at most once** (RFC 6238 §5.2) by compare-and-set on the highest step used.
- **SF11.** Parameters are fixed: SHA-1, 6 digits, 30 s step, ±1 step drift.
- **SF12. The secret is sealed at rest** under a dedicated server key, so a database or backup leak yields no second factor. The key is independent of the token key ([](#session-and-access-tokens)), so rotating the token key after a leak never strands a factor.
- **SF13. A store outage fails sign-in closed.**
- **SF14.** Reauthentication takes a password alone, because an existing session has already passed the factor.

### The Profile Surface

- **PS1. The profile is the caller's own** id, address, optional display name and creation time: the whole of what the server stores about a person.
- **PS2.** The route has no `{user_id}` segment, so reading another's profile is unrepresentable; other accounts' public facts are the device directory ([](/design/cryptography/keys/#device-directory)).
- **PS3. Only the display name is editable.** An absent key leaves it unchanged and an explicit `null` clears it. It is trimmed and ≤128 chars, and control characters are **refused**, not rewritten.
- **PS4. A password change authenticates with the current password** and is charged as a re-authentication ([](#sign-in-limits)). It closes **every** session of the account, then re-opens the caller's.
- **PS5.** A wrong current password is `403`, never `401`.
- **PS6. The login address is immutable.** Changing it without proof of control of the new address is an account takeover, so the port has no method for it until such proof exists.

## Sign-In Limits

- **SL1.** Password guessing is bounded by counting, never by locking. An account is **never locked**.
- **SL2.** The budgets are in [](/design/authorization/#rate-limits).
- **SL3. Per source.** Login, re-authentication and registration are charged against the resolved client address (IPv4 address, IPv6 `/64`) on every attempt whose body parses, before Argon2 runs.
- **SL4. Per address, a soft delay.** Failed sign-ins against one presented address are free up to a small allowance. After that, each failure sets a not-before instant that doubles up to a cap, and the run decays after a quiet period; the numbers are in [](/design/authorization/#rate-limits). An attempt before the instant is answered `429 error.auth.rate_limited` with `Retry-After`, without verifying the password and without being charged. The run clears on a success or a password change.
- **SL5. Keyed on the address as presented, never on the account.** The key is a keyed hash of the address string, so the counter store holds no addresses, and an unknown address is slowed exactly as a known one is.
- **SL6. A known device is exempt from the address delay.** Every successful sign-in also returns a **sign-in device token**: server-signed, bound to the keyed hash of the address, and valid for 365 days. A later sign-in presenting it for the same address is charged against that token's own small failure budget instead of the address delay. A stranger flooding an address therefore slows only devices that have never signed in to it.
- **SL7.** A thief who holds a device token for an address and is guessing its password is bounded by the token's budget.
- **SL8. Re-authentication and password change are charged per session**, not against the address delay. They are performed by a session, so a stranger's failures at the sign-in door cannot block an owner's re-prove, and a stolen session's guesses are bounded by that session's budget.
- **SL9. The answer is one shape.** A slowed address, an unknown address and a wrong password differ only in status (`429` vs `401`), and the `429` depends on the presented string alone.
- **SL10. Residual risk, accepted.** An attacker who knows an address and keeps the delay at its cap from many sources can slow the first sign-in of a brand-new device to one attempt per delay cap.
- **SL11.** Refused sign-ins on an existing account reach its activity log, coalesced ([](/design/activity-log/)).

## Choosing an Auth Path

- **CH1.** Both paths mint the same sessions ([](#session-and-access-tokens)) and differ only in who verifies the credential.
- **CH2.** A deployment may enable either or both.
- **CH3. Local auth** (password + optional TOTP) is the default, with no external dependency, for personal and household servers.
- **CH4. OIDC** (authorization code + PKCE, Capsule as relying party only) suits deployments with an IdP or wanting SSO. Account lifecycle policy lives at the IdP.

### Signing In Through an Identity Provider

- **IP1.** Authorization code + PKCE, plus the device grant ([](#signing-in-without-a-browser)). No implicit or hybrid flow.
- **IP2. Ceremony.** Authorize takes the client's `redirect_uri` and `binding_challenge` and answers the provider URL, `state` and a 10-minute deadline; the client receives the redirect itself.
- **IP3.** The callback takes `state`, `code` and `binding_verifier` and answers exactly as password login does (token pair or `202` TOTP challenge), through the same session code.
- **IP4. Redirect allow-list.** Exactly `OIDC_REDIRECT_URL`, or, only when `OIDC_ALLOW_LOOPBACK_REDIRECT` is on (default off), `http` on `127.0.0.1`/`[::1]` at any port (RFC 8252 §7.3; `localhost` refused per §8.3). The redirect is stored with the ceremony and replayed byte-for-byte to the token endpoint. Refusal is `400 error.auth.oidc_redirect_invalid`.
- **IP5. Begin is rate-bounded** as an unauthenticated write ([](/design/authorization/#rate-limits)). It is charged per source first, so one caller cannot spend the deployment-wide buckets behind it. Then it is charged per admitted redirect host (`429 error.auth.rate_limited`), and finally against the ceremony store's capacity (`503 error.auth.oidc_at_capacity`).
- **IP6.** The host key is chosen **after** redirect validation and all refusals share one deployment-wide bucket, so a caller cannot mint counter keys.
- **IP7.** Limiter ceilings are partitioned per key kind so a flood on one surface cannot starve another.
- **IP8. The callback is charged per source** before `state` is looked up.
- **IP9. `state` is single-use**, burned on the first callback whatever the outcome. Unknown, spent and expired are one answer, `401 error.auth.oidc_state_invalid`.
- **IP10. Client binding defends against login CSRF.** `binding_challenge` is the S256 hash (43-char unpadded base64url) of a ≥256-bit client secret; a malformed one is `400 error.request.malformed` before any budget is charged.
- **IP11.** The callback compares `binding_verifier` in constant time **after** burning `state` and **before** contacting the provider; a mismatch is the same `401 error.auth.oidc_state_invalid`.
- **IP12.** The SDK also refuses a foreign `state` locally (RFC 6749 §10.12).
- **IP13. ID-token checks:** alg ∈ {RS256, ES256, EdDSA}, never `none` or HMAC; signature against the provider JWKS; `iss` exactly `OIDC_ISSUER`; `aud` contains the client id; `azp` if present; `exp`/`nbf`/`iat` with 60 s skew; `nonce` matches; bounded `sub`.
- **IP14.** Every failure is one wire code, `401 error.auth.oidc_token_invalid`, with detail in the log.
- **IP15.** A provider refusing the exchange is `401 error.auth.oidc_exchange_failed`; an unreachable one is `500 error.auth.oidc_unavailable`, distinct from `error.auth.unavailable`.
- **IP16. Discovery is lazy**: first use, cached 1 day, so an IdP outage never blocks local auth. It is refused if its `issuer` differs from the configured one (mix-up defence). Endpoints must be `https` unless the issuer is a loopback IP literal, in which case plain-HTTP endpoints must also be loopback.
- **IP17.** JWKS is refetched on an unknown `kid` at most once a minute, and unconditionally after an hour to drop revoked keys.
- **IP18.** `OIDC_CA_BUNDLE` adds trust anchors.
- **IP19. Accounts are keyed on `(issuer, subject)`, never linked by address.** First sign-in creates a password-less account.
- **IP20.** A **verified** IdP email already held by any account is `409 error.auth.oidc_address_taken`; unverified emails reserve and collide with nothing.
- **IP21.** Explicit linking is a separate, out-of-scope ceremony.
- **IP22. A federated account is a row in the one account table with a null credential.** Registering over its verified address is `409 error.auth.user_already_exists`. A null credential never authenticates and is never charged to a sign-in budget.
- **IP23.** A profile with no verified address omits `email`.
- **IP24. OIDC ignores the password sign-in delay** ([](#sign-in-limits)).
- **IP25. A confirmed TOTP factor is honoured**: the callback answers the same `202` challenge.
- **IP26. A session's credential instant is the provider's.** A session opened through the provider records the ID token's `auth_time` as `authenticated_at` when the token carries it, and the callback instant otherwise. An identity-provider session cookie therefore never counts as a fresh credential.
- **IP27. Re-authentication through the provider.** Authorize takes an optional re-authentication flag on an authenticated request. The flag sends `max_age=0` (OpenID Connect Core §3.1.2.1). Its callback MUST carry an `auth_time` inside the freshness window ([](/design/authorization/#freshness-gated-operations)) and name the session's own `(issuer, subject)`. It then refreshes that session's `authenticated_at` instead of opening a new session. Any other outcome is `401 error.auth.oidc_token_invalid`.
- **IP28. Scopes are fixed at `openid email`.** `profile` is not requested.
- **IP29. `server-info` publishes `auth.oidc: { authorize, callback }` or `null`**, endpoints only, never issuer or client id. Unconfigured, the OIDC routes answer `404 error.auth.oidc_not_configured`.
- **IP30. Configuration** (`capsule-server/src/config.rs`): `OIDC_ISSUER` (absent = off), `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (optional; absent = public PKCE-only client, RFC 8252 §8.5), `OIDC_REDIRECT_URL`, `OIDC_ALLOW_LOOPBACK_REDIRECT`, `OIDC_CA_BUNDLE`.
- **IP31.** An issuer without a client id, or the reverse, is a startup fault.
- **IP32.** Ceremonies live in PostgreSQL (in-memory in development), and `capsule-server/compose.yaml` ships a [dex](https://github.com/dexidp/dex) service (`--profile oidc`).

#### OIDC-Only Deployments

- **OO1.** `PASSWORD_AUTH_DISABLED` (default off) narrows the audited surface to the identity provider.
- **OO2. `serve` refuses it without `OIDC_ISSUER`**.
- **OO3. Register, login and reauthenticate answer `403 error.auth.password_disabled`** before anything else: no rate-limit charge, body validation, directory lookup or Argon2. A malformed body, an unknown address and a slowed address get the same answer.
- **OO4. Every local account is refused**, including one created before the switch. There is no break-glass account; the operator's recovery is turning the switch off.
- **OO5. Existing sessions are not revoked.** A password session lives out its sliding and hard expiry but cannot re-authenticate with a password, so freshness-gated operations are closed to it.
- **OO6.** A session opened through the provider re-proves through the provider ([](#signing-in-through-an-identity-provider)).
- **OO7. `server-info` publishes `auth.password_disabled: true`** beside `auth.oidc`, so a client hides its password form. Absent means `false`, as on a server predating the switch.

#### Signing In From the CLI

- **CL1.** `capsule auth login --oidc` is the RFC 8252 native-app flow and needs no extra server surface.
- **CL2.** The command listens on `127.0.0.1` at an ephemeral port with redirect `http://127.0.0.1:{port}/callback`. The server must enable loopback redirects, and the CLI prints that remedy on refusal.
- **CL3.** The URL is always printed. It is also opened unless `--no-browser`, only if it parses as absolute `http(s)`, and on Linux/BSD only under a graphical session.
- **CL4.** The command waits ≤5 min, never past the ceremony deadline.
- **CL5.** Only a loopback callback carrying this ceremony's `state` ends the wait; anything else is ignored, so another local process cannot cut the sign-in short. A provider `error` for this `state` ends it, and `error_description` is printed with control characters stripped.
- **CL6.** The session is settled by the same function as a password sign-in, TOTP prompt included.

#### Signing In Without a Browser

- **DG1.** Headless clients use the device authorization grant (RFC 8628): `capsule auth login --oidc --device`.
- **DG2. The server proxies the provider and the `device_code` never leaves it.**
- **DG3.** Begin takes a `binding_challenge` and answers a server-minted 128-bit `handle`, `user_code`, `verification_uri` (+ `_complete` if given), `interval` and `expires_by` (the minimum of the provider's `expires_in` and 15 min).
- **DG4. Polling** takes `handle`, `binding_verifier` and the advisory `cohort_hash`/`device_id`. Success answers as the callback does (tokens or `202`). Otherwise:

  | Provider answer                                         | Capsule answer                                          | Ceremony |
  | ------------------------------------------------------- | ------------------------------------------------------- | -------- |
  | `authorization_pending`                                 | `400 error.auth.oidc_device_pending`                    | kept     |
  | `slow_down`, or poll sooner than one interval           | `429 error.auth.oidc_device_slow_down`, interval += 5 s | kept     |
  | `access_denied`                                         | `401 error.auth.oidc_device_denied`                     | burned   |
  | `expired_token`; unknown/spent handle; binding mismatch | `401 error.auth.oidc_device_expired`                    | burned   |
  | other refusal                                           | `401 error.auth.oidc_exchange_failed`                   | burned   |
  | unreachable                                             | `500 error.auth.oidc_unavailable`                       | kept     |

- **DG5. The interval is server-enforced** at the provider's value, ≥5 s, and an early poll is refused without asking the provider.
- **DG6.** A client that waits one interval before every poll and adds 5 s per `slow_down` stays in step.
- **DG7. The ID token passes every callback check except the nonce, which MUST be absent**: a token carrying a nonce was minted for another authorization request. The back-channel request with a server-held device code replaces the nonce's binding.
- **DG8. `binding_verifier` is checked in constant time on every poll** before the provider is asked; a mismatch burns the ceremony.
- **DG9.** A session, TOTP challenge, refused ID token or taken address also burns the ceremony. It is burned before the session opens, so racing polls open one.
- **DG10. No grant support** (no `device_authorization_endpoint`, or `unauthorized_client`/`unsupported_grant_type`) is `404 error.auth.oidc_device_unsupported`; other device-endpoint refusals are `500 error.auth.oidc_unavailable`.
- **DG11.** `verification_uri` is held to the endpoint scheme rule, and `user_code` to ≤64 chars with no control characters.
- **DG12. Begin checks** binding shape first, then the per-source begin budget, then one deployment-wide budget, then store capacity ([](/design/authorization/#rate-limits)).
- **DG13.** Polls are bounded by the begin budget × one provider call per interval.
- **DG14.** The CLI prints the address and code, never opens a browser, and gives up at `expires_by`.

## Identity and Discovery

- **ID1.** Handles are `user@server.tld` (Matrix-style).

**`.well-known/` never enumerates users.**

- **ID2.** `.well-known/capsule/server-info` is public and server-scoped only: API base, auth and federation endpoints, server signing key, `protocol_version` range and `min_protocol_version` cutoffs.
- **ID3. User lookup is authenticated**: local clients by session token, federated peers by a federation capability token ([](/design/federation/#federation-capabilities)) rate-limited per peer.
- **ID4. Anonymous WebFinger** returns only what the user opted into (default nothing), limited to handle and display name, never keys, devices or album hints, per the deny-by-default rule ([](/design/threat-model/schema-rules/#schema-evolution-and-field-grammar)).

### The `.well-known/capsule/*` Registry

- **WK1.** All `.well-known/capsule/*` paths are public and take no credential.
- **WK2.** A new path MUST add a row.

| Path               | Contents                                               | Owner                                                                          |
| ------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `server-info`      | Server-scoped facts above. Never a user list.          | [](#identity-and-discovery)                                                    |
| `moved/{user}`     | IK-signed moved certificate (post-v1).                 | [](#account-portability)                                                       |
| `revoked-jti`      | Federation capability revocations (≤24 h).             | [](/design/federation/#token-lifecycle-and-chain-of-trust)                     |
| `deprecation`      | Min-supported-client announcements.                    | [](/design/threat-model/schema-rules/#min-supported-client-deprecation-policy) |
| `attestation-keys` | Storage-attestation public keys + append-only history. | [](/design/transfer/durability/)                                               |

## Account Portability

**Post-v1.**

- **AP1.** The User IK ([](/design/cryptography/keys/#user-identity-keys-user-iks)) is already a server-independent root; only the handle is host-bound.
- **AP2.** No DID system.
- **AP3.** The new server registers the account under the **same IK**, leaving the key hierarchy unchanged.
- **AP4.** The old server publishes `.well-known/capsule/moved/{user}`, `{ old_handle, new_handle, moved_at, ik_sig }`, cacheable 24 h. It is the only well-known record naming a user, admissible because the user signs and initiates it.
- **AP5.** Resolvers verify `ik_sig` against the IK from the signed device directory ([](/design/cryptography/keys/#device-directory)) and re-resolve.
- **AP6.** An unverifiable certificate is ignored (the old handle keeps resolving) and surfaced.
- **AP7.** No server can forge a migration, because the IK signs the move.

## Session and Access Tokens

- **TK1.** The session and access tokens are **EdDSA JWTs** signed with the server's Ed25519 token key (`JWT_ED25519_DER`).
- **TK2.** Both are classical only, per the operational-signature carve-out ([](/design/cryptography/primitives/#signature-scheme)).
- **TK3.** Each token names its kind (`access`, `refresh`, or the half-finished `second_factor`), and every verifier takes the kind it expects, so one kind is never accepted as another.

### Session ID

- **SI1.** A server-generated UUIDv7 identifying the session record.
- **SI2.** The session ID is **not a secret**: the record carries its creation time in the clear beside it.

### Session Token

- **ST1.** The **refresh token**: a JWT naming the account, the session id and the session's lineage ([](#token-lineage-and-reuse)).
- **ST2.** The session token is stored on the client and presented only to obtain a new pair. Its expiry is the session's remaining life ([](#session-expiry-and-revocation)).
- **ST3. What the server stores is not a credential.** The session ledger holds session ids, lineages and timestamps, never a bearer secret. A leaked database, replica or backup therefore yields no live session on its own.
- **ST4.** The token key is the one secret that turns a leaked database, replica or backup into every live session, so it is held as the deployment's most sensitive secret ([](/guides/self-hosting/)). Rotating it signs every device out.

### Access Token

- **AC1.** A **15-minute** JWT issued against the session token, presented as the bearer credential on every authenticated request.
- **AC2.** The access-token lifetime is fixed, not configurable: it bounds what a _lost_ access token buys, not what a _revoked_ one does ([](#explicit-revocation)).

### Token Lineage and Reuse

- **LN1.** A **lineage** is the chain of sessions one sign-in produces through refreshes.
- **LN2.** A refresh closes the presented session and opens its successor in the same lineage, so a refresh token is good once.
- **LN3.** The lineage id is minted at sign-in, carried in every refresh token and never moved, as the hard cap's sign-in instant is ([](#hard-expiry)).
- **LN4. Reuse revokes the lineage** (refresh-token rotation with reuse detection, RFC 9700 §4.14.2). A refresh token whose session is closed while its lineage still has a live session is a stolen or replayed token. The server closes every session of that lineage and records the event in the account's activity log. The legitimate device and the thief both re-authenticate. Only the one who holds the password and factor gets back in.
- **LN5. A lost response is retried, not punished.** A client that retries a refresh within 60 s of the rotation receives a fresh pair for the same successor session, provided that successor has not itself been refreshed. Outside that window the retry is reuse.
- **LN6. Refreshes are budgeted per lineage** ([](/design/authorization/#rate-limits)), so a stolen token cannot rotate a lineage faster than an honest client ever does.

## Session Expiry and Revocation

- **EX1.** A session token stops being honoured on sliding expiry, hard expiry, rotation or reuse ([](#token-lineage-and-reuse)), a password change (PS4), or revocation by the user or the operator ([](#explicit-revocation)), and nothing else.
- **EX2.** Expiries are enforced at access-token issuance.

### Sliding Inactivity Expiry

- **SX1.** 180 days (`SESSION_TTL_DAYS`) without an access-token issuance.
- **SX2.** Each issuance resets the clock; activity alone does not, since a request records last-used time and never extends the session.

### Hard Expiry

- **HX1.** 365 days (`SESSION_HARD_CAP_DAYS`) from sign-in, **never reset**. It caps the window for a silently exfiltrated token on an active device (the malicious keyholder of [](/design/threat-model/#client-class-taxonomy)).
- **HX2.** Both expiries are whole days, set per deployment and never per session. Zero, a negative count, or a cap shorter than the sliding window refuses the boot as a configuration fault.
- **HX3.** A stored session keeps the deadline it was opened under, so a changed value applies from its next refresh. A lowered value then refuses a session idle longer than the new window, or a lineage older than the new cap, as expired, and rotates one inside both with only what the new values leave it. A raised value lengthens nothing until that refresh.
- **HX4. The cap survives rotation.** The session record carries its lineage's sign-in instant; a refresh carries it forward unchanged and a re-authentication does not move it.
- **HX5. A session lives until the earlier of the two expiries**, and its refresh token is issued for exactly that remaining life, never a whole window past the cap.
- **HX6. A deploy never shortens a live session.** A record that predates the sign-in instant measures its cap from its own creation.

### Explicit Revocation

The session ledger supports:

1. **RV1. List** active sessions with last-used time.
2. **RV2. Revoke one** session, authenticated by any active session token.
3. **RV3. Revoke all**, authenticated by **proof of master-key possession**, which is an IK signature verified against the identity anchor (RV6), not a session token, so a stolen token cannot lock the user out of every device.

- **RV4.** Revoke-all is two requests.
- **RV5.** An authenticated `POST /v1/auth/logout/all/challenge` issues a single-use challenge; it is authenticated so it is not an account-existence oracle.
- **RV6.** An **unauthenticated** `POST /v1/auth/logout/all` redeems an IK signature over a domain-separated message containing that challenge, verified against the account's identity anchor ([](/design/cryptography/keys/#device-directory)), never a request-supplied key.
- **RV7.** The challenge is burned on every attempt.
- **RV8. Revocation is immediate.** The bearer scheme reads the ledger on every authenticated request, so an in-flight access token is refused on next use.
- **RV9. An unreadable ledger refuses** (fail closed) with `503 error.auth.unavailable` and `Retry-After`, never `401` ([](/design/authorization/#when-the-counter-store-fails)).
- **RV10. Last-used is coarse**: at most one write per minute per session.
- **RV11. Nothing revokes a session automatically except reuse.** The server never revokes on a heuristic. The one automatic revocation is a lineage whose refresh token was replayed ([](#token-lineage-and-reuse)), recorded in the account's activity log.
- **RV12. An operator can revoke, and it is recorded.** On a confirmed server-side compromise the operator has two levers. One is a maintenance command that revokes every session of one account or of all accounts, recording an operator-revocation event in each affected account's activity log. The other is rotating the token key, which invalidates every token at once.
- **RV13.** Neither of the two operator levers touches keys, directories or data, so the user's own revoke-all remains the only path that proves master-key possession.

## Device Cohorts

- **DC1.** Reinstalling re-enrolls with a new `device_id`, because device keys are hardware-bound ([](/design/metadata/#add-id-binding)), so one phone accumulates ledger entries.
- **DC2.** The **cohort hash** groups sessions from one physical device and is a grouping aid only.

### Per-Platform Primary Identifier

| Platform | Primary identifier                                               | App reinstall        | OS reinstall | Factory reset |
| -------- | ---------------------------------------------------------------- | -------------------- | ------------ | ------------- |
| iOS      | Keychain random 128-bit seed, `ThisDeviceOnly`, non-synchronized | yes (not guaranteed) | no           | no            |
| Android  | SSAID (signing-key-scoped `ANDROID_ID`)                          | yes                  | no           | no            |
| macOS    | `IOPlatformUUID`                                                 | yes                  | yes          | yes           |
| Windows  | `MachineGuid`                                                    | yes                  | no           | no            |
| Linux    | `/etc/machine-id` (only ever hashed)                             | yes                  | no           | no            |

- **PI1.** The promise is **reinstall-stable everywhere, reset-stable only on macOS**. A factory-reset phone is a new cohort.

### Encoding

```text
cohort_hash = SHA-256( canonical-CBOR([ "capsule-device-cohort/v1", user_id, platform_tag, primary_id ]) )
```

- **EN1.** The input is canonical CBOR ([](/design/metadata/#canonical-cbor-encoding)) with a closed `platform_tag` enum.
- **EN2.** `user_id` is folded in so one device under two accounts yields unlinkable hashes.
- **EN3.** The cohort hash is implemented once in `capsule-core` (`cohort`).

### Privacy and Scope

- **PV1.** Sent **only** in the session-opening request body, and registered in the header census ([](/design/threat-model/validation/#universal-headers)) as a body field. **Never** in signed artifacts, to federated peers or in `.well-known`.
- **PV2. Advisory only.** It is client-asserted and unverifiable, so **no authorization or capability decision may read it**, and it never substitutes for `device_id` or the DSK. Absent or garbage values behave identically to valid ones.

### Server Storage and Surfacing

- **SS1.** The session record carries `cohort_hash`, and a durable `device_cohorts(user_id, cohort_hash, first_seen, last_seen)` map outlives session expiry.
- **SS2.** Recording a cohort **never fails a sign-in**: it is written after the session, and a failure is logged and dropped.
- **SS3.** The cohort hash appears only in the session listing. There is no filter by cohort and no "revoke cohort" verb; revocation names a `session_id`.
- **SS4.** The UX asserts ("a device you've used before, last seen _date_") with no "not my device" toggle. Disputes go through a support report bundling `{cohort_hash, [(device_id, session_id, first_seen, last_seen)]}`.

## Known Gaps

- The server still locks an account after repeated failed sign-ins: `AccountLocked` answers `423` (`capsule-server/src/routes/auth.rs:436`), charged against the per-account `LOGIN_ATTEMPTS` budget of 5 failures in 15 minutes (`capsule-server/src/counter/budgets.rs:21`). The per-address delay and the sign-in device token that replace it are not implemented.
- Refresh rotation detects no reuse: no lineage claim or reuse check exists in `capsule-server/src`, so a replayed refresh token is not caught and no lineage is revoked ([](#token-lineage-and-reuse)) ([#1438](https://github.com/Capsulsaurus/Capsule/issues/1438)).
- An unreadable session ledger is not answered `503` with `Retry-After`; the server answers `500` or `401` today ([](/design/authorization/#when-the-counter-store-fails)) ([#1439](https://github.com/Capsulsaurus/Capsule/issues/1439)).
- TOTP enrolment and the escrow `PUT` carry no freshness gate ([](/design/authorization/#freshness-gated-operations)), and TOTP secrets are stored as plaintext base32 (`capsule-server/src/auth/totp/postgres.rs:136`) rather than sealed at rest.
- The operator session-revoke maintenance command does not exist ([#1440](https://github.com/Capsulsaurus/Capsule/issues/1440)).
- Registration carries no identity key or proof of possession, and no sweep removes accounts that never publish ([](#the-identity-anchor); invariant 37 in [](/design/threat-model/validation/)) ([#1441](https://github.com/Capsulsaurus/Capsule/issues/1441)).

## Validation

- **V1. Token round-trip (unit):** session token → access JWT → verify; after key rotation, old JWTs verify within their grace window.
- **V2. Expiry (unit, mock clock):** sliding refreshes on each issuance, hard does not and survives rotation; rejection happens at access-token issuance.
- **V3. Revoke-all (unit):** rejected without master-key proof; with it, every other session is invalidated.
- **V4. Revocation immediacy (unit):** a revoked session's live access token is refused on next use.
- **V5. TOTP:** `202` on a confirmed factor; code replay refused; per-challenge and per-account caps on verify-login, verify-enrollment and disable; a completed challenge cannot open a second session; enrollment refused on a stale session; the stored secret is not its base32 plaintext; store outage fails closed.
- **V6. Identity anchor (integration):** registration without a valid proof creates nothing; a publish under a different IK after registration is `403`; an account with no directory is swept after its window and one with a directory never is.
- **V7. Sign-in limits (unit, mock clock):** the per-source budget trips before Argon2 runs; the address delay doubles to its cap, refuses without verifying or charging, decays and clears on success; a known and an unknown address are slowed identically and answer byte for byte alike; a valid device token for the address bypasses the delay and one for another address does not; re-authentication failures never slow the address; a parallel burst is admitted at most the allowance.
- **V8. Lineage (unit):** a replayed refresh token closes every session of its lineage; a retry inside the grace window returns the same successor; a retry after the successor rotated is reuse.
- **V9. OIDC freshness (integration):** a callback whose `auth_time` is outside the window does not make a session fresh; re-authentication for another `(issuer, subject)` is refused.
- **V10. OIDC (integration):** an in-process loopback mock provider (offline, container-free) covers key rotation, the refetch floor, a wrong PKCE verifier, every claim refusal, binding mismatch and each device-grant answer; gated round trips run against dex (`CAPSULE_TEST_DEX=1`).
- **V11. Account portability (smoke, post-v1):** moved certificate from A; B registers the same IK; peers follow the move.
- **V12. Cohort:** cross-language known-answer vectors; the same `primary_id` under two `user_id`s gives distinct hashes; absent, malformed and colliding values behave identically; a tripwire asserts no signed schema has a cohort field; the durable map outlives sessions.

The auth → library-query E2E case is in the [E2E case index](https://github.com/Capsulsaurus/Capsule/blob/master/capsule-e2e/src/lib.rs).

## Related

- [](/design/authorization/): the closed lifecycle-action set every write proves against.
- [](/design/device-enrollment/): how a device joins the account and the device directory ([](/design/cryptography/keys/#device-directory)).
- [](/design/backup-recovery/): recovering the master key after device loss.
