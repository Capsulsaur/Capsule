---
title: Account Activity Log
description: The durable record of an account's security events, what it may hold under E2EE, and who reads it
audit: none
---

The activity log is the account owner's record of what was done **to and with the account** on this server: sign-ins, sign-outs, revocations, credential changes, device enrollment and the links that open the account to someone else. It answers "was that me?" next to the session list ([](/design/authentication/#explicit-revocation)), and an operator and a user reconstruct an incident from it. Code: `capsule-server::activity`.

It is neither the provenance chain ([](/design/cryptography/provenance/)), which signs changes to _library data_, nor the moderation record ([](/design/moderation/)), which records what an operator did to the account. The three are separate records with separate writers.

## Invariants

- **I1. Owner-only.** An account reads its own log and nobody else's, over a route with no account parameter.
- **I2.** There is no admin read over HTTP, as in [](/design/moderation/): no admin authentication model exists.
- **I3.** The operator holding the database credentials can read the table, as they can every table.
- **I4. Append-only.** An event is never updated. Rows leave the log only by the retention bound below, never by a user or a request.
- **I5. Identifiers, never content.** The server is end-to-end encrypted, so no field may carry what only clients can read: no asset content, album names, captions, labels, file names or key material.
- **I6.** An event names _which_ session, share link or drop link by the identifier the server already holds.
- **I7. Recording never refuses the act.** An event is written after the action it describes.
- **I8.** A store that cannot record it is logged at `error` with the event's fields and the action stands.
- **I9. Recording never discloses an account.** `sign_in.password_refused` and `sign_in.throttled` are written only for an address that has an account, so the sign-in's answer, status and code included, is the one an unknown address gets.
- **I10.** Either event is written off the response path.
- **I11. The event set is closed per server version.** Every event the server writes is a kind listed below.
- **I12.** A new kind is an additive change: a client renders a kind it does not know as a generic entry with its time and never refuses the listing.

## Events

| Kind                            | Written when                                                                                                                                                                                                                                   | `subject`                                                                                                                                                                      |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `account.registered`            | an account is created, by registration or by the first identity-provider sign-in of an identity                                                                                                                                                | its first session, when registration opened one; absent for an account an identity-provider sign-in created, whose `sign_in.oidc` names the session                            |
| `sign_in.password`              | a password sign-in opens a session                                                                                                                                                                                                             | the new session                                                                                                                                                                |
| `sign_in.password_refused`      | a password sign-in is refused because the password is wrong for this account; at most one an hour per account, see [](#retention)                                                                                                              | —                                                                                                                                                                              |
| `sign_in.throttled`             | a password sign-in for this account's address is refused `429` because the address delay has not elapsed ([](/design/authentication/#sign-in-limits)); the account itself is never locked; at most one an hour per account, see [](#retention) | —                                                                                                                                                                              |
| `sign_in.second_factor`         | a sign-in completes its second factor and opens a session                                                                                                                                                                                      | the new session                                                                                                                                                                |
| `sign_in.second_factor_refused` | a second-factor code is refused for a sign-in whose first factor verified                                                                                                                                                                      | —                                                                                                                                                                              |
| `sign_in.oidc`                  | an identity-provider sign-in (browser or device flow) opens a session                                                                                                                                                                          | the new session                                                                                                                                                                |
| `sign_out`                      | a session signs itself out                                                                                                                                                                                                                     | the closed session                                                                                                                                                             |
| `session.revoked`               | a session revokes another session of the account                                                                                                                                                                                               | the revoked session                                                                                                                                                            |
| `session.reuse_revoked`         | planned: a replayed refresh token closes its lineage ([](/design/authentication/#token-lineage-and-reuse)); one event per closed session                                                                                                       | the closed session                                                                                                                                                             |
| `sessions.operator_revoked`     | planned: an operator closes every session of the account ([](/design/authentication/#explicit-revocation))                                                                                                                                     | —                                                                                                                                                                              |
| `sessions.revoked_all`          | every session is revoked with master-key proof                                                                                                                                                                                                 | —                                                                                                                                                                              |
| `password.changed`              | the account password changes                                                                                                                                                                                                                   | —                                                                                                                                                                              |
| `totp.enabled`                  | a second factor is confirmed                                                                                                                                                                                                                   | —                                                                                                                                                                              |
| `totp.disabled`                 | a second factor is removed                                                                                                                                                                                                                     | —                                                                                                                                                                              |
| `escrow.replaced`               | the master-key escrow ([](/design/backup-recovery/#master-key-escrow)) is stored over an earlier one, so the old recovery secret stops working                                                                                                 | —                                                                                                                                                                              |
| `escrow.fetched`                | a session fetches the master-key escrow or the sealed identity ([](/design/backup-recovery/#master-key-escrow)); every fetch, which the escrow-fetch budget bounds ([](/design/authorization/#rate-limits))                                    | which escrow was fetched, `master_key` or `identity`; `session_id` names the fetching device's session, and the request log holds its source address. Never any escrowed bytes |
| `device.enrolled`               | a cross-device enrollment code is redeemed                                                                                                                                                                                                     | —                                                                                                                                                                              |
| `share_link.created`            | a share link is created                                                                                                                                                                                                                        | the link's id                                                                                                                                                                  |
| `share_link.revoked`            | a share link is revoked                                                                                                                                                                                                                        | the link's id                                                                                                                                                                  |
| `drop_link.created`             | a guest-upload link is provisioned                                                                                                                                                                                                             | the link's id                                                                                                                                                                  |
| `drop_link.revoked`             | a guest-upload link is revoked                                                                                                                                                                                                                 | the link's id                                                                                                                                                                  |
| `share_link.served`             | a share link serves the first blob of a window; aggregated, see [](#serving)                                                                                                                                                                   | the link's id; absent for the links past the account's hourly bound                                                                                                            |
| `peer.served`                   | a federated peer, under a capability over one of the account's albums, is served the first blob of a window; aggregated, see [](#serving)                                                                                                      | the peer's id; absent for the peers past the account's hourly bound                                                                                                            |

Not recorded:

- **E1. A sign-in attempt against an address no account answers to**, including a federated account's address, which holds no password.
- **E2. A refused re-authentication or password change.** Both are acted by a session the account already holds, and their refusals are in the request log.
- **E3. Blob downloads by the account or by a member of its albums on this server.** Downloads through a share link or by a federated peer are the security-relevant subset and are recorded aggregated ([](#serving)).
- **E4. A first escrow, and the sealed identity and album-key slots beside it.** Only replacing the master-key escrow is a credential change.
- **E5. Token refresh.**

## Fields

| Field        | Meaning                                                                                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `event_id`   | A UUIDv7 the server mints for the event                                                                                                                     |
| `kind`       | One of the kinds above                                                                                                                                      |
| `at`         | The server's clock when the event was recorded                                                                                                              |
| `request_id` | The `X-Request-Id` of the request that caused it (request ids: [](/reference/api/conventions/#protocol-negotiation)); absent for an event no request caused |
| `session_id` | The session that acted, when one did; absent for an unauthenticated act such as a sign-in or a revoke-all                                                   |
| `subject`    | The identifier the event is about, per the table above                                                                                                      |

- **N1.** There is no client address and no user agent.
- **N2.** The `request_id` ties an event to the server's own log lines for the same request, which carry the method, route, client address and outcome for as long as the operator's log retention keeps them.
- **N3.** The activity log is the durable half and the request log the detailed half.

## Retention

- **R1.** An account's log keeps events for **90 days** and at most **1,000 events**, whichever bound is reached first.
- **R2.** A read never returns an event older than 90 days, whether or not it has been deleted yet.
- **R3.** Recording an event deletes the same account's events beyond either bound, in the same operation, so the log of an active account never exceeds its bound.
- **R4.** An account that records nothing more keeps its expired rows, unread, until it next records or the operator's sweep deletes them.
- **R5.** The sweep is part of `capsule-server gc`, not a request's work.
- **R6.** An applied sweep deletes every event older than 90 days, across accounts, in batches of at most 1,000 rows so it never holds a long lock on the table.
- **R7.** A dry run, the default, reports how many it would delete and deletes nothing.
- **R8.** The sweep deletes only activity events past the retention window, never one inside it.
- **R9.** The count bound keeps a burst of events (a scripted loop against the second factor) from growing the table without limit. Its cost is that such a flood pushes the account's older events out of its log; the request log still holds them for as long as the operator keeps it.
- **R10. Refused sign-ins are coalesced.** Anyone who knows an address can cause `sign_in.password_refused` and `sign_in.throttled`. The sign-in budgets ([](/design/authorization/#rate-limits)) are charged per source and per presented address, never per account, so attempts spread across many sources still reach one account's log.
- **R11.** One event of each of `sign_in.password_refused` and `sign_in.throttled` is written per account per hour, and the attempts after it in that hour are counted into it. The count goes to the operator's log (at `info`) when the window is closed after the hour, by the next attempt of that kind for the account or by a sweep of expired windows (run when many accounts are tracked). An account that goes quiet may never have its count logged above `debug`.
- **R12.** Every attempt is still in the request log.
- **R13.** A wrong-password flood therefore adds at most two events an hour to an account's log and needs weeks of uninterrupted attempts to push out the events before it.
- **R14.** Serving through links and to peers is bounded the same way, at ten events an hour ([](#serving)).
- **R15.** Coalescing is per server process and decides nothing about the sign-in's answer.
- **R16.** Both kinds of refused-sign-in event are written off the response path, at most 16 at a time per server process. One past that bound is not written and is logged at `error` with its fields.
- **R17.** A stopping server waits a few seconds for the ones in flight; any still in flight after that are lost, and the stop logs it at `error`.

## Serving

- **S1.** A blob served to somebody other than the account is one request per blob, so it is recorded **aggregated**: one event per account and link or peer per hour, never one per blob.
- **S2. One event per window.** The first delivery in an hour that carries bytes (`200` or `206`), through a share link or to a peer under a capability, writes one `share_link.served` or `peer.served` naming the link or the peer. Every later one in that hour is counted into it and not written, and the count goes to the operator's log (at `info`) when the window closes, as for the coalesced sign-in events.
- **S3.** A revalidation (`304`), a refused range and a refused fetch serve nothing and record nothing.
- **S4. At most 8 named an hour.** An account's serving names at most **8** links and peers an hour, together. Every further link or peer in that hour is counted into one `share_link.served` or `peer.served` with no `subject`, one of each kind, and not written again.
- **S5.** Serving therefore adds at most ten events an hour, 240 a day, however many links are viewed. It takes about four days of uninterrupted serving across more than eight links and peers to push an earlier event, a sign-in included, out through the 1,000-event bound.
- **S6.** The request log still names every link.
- **S7. Nothing about what was read.** The event carries the link's or the peer's id and no content address, album id, size or client address.
- **S8. Written when the window opens**, so it says that serving started and when.
- **S9.** How much was served is in the operator's log, not the event, because an event is never updated; a count on the event would be an additive field.
- **S10.** An account's own downloads record nothing, and neither do a member's on this server.
- **S11. Windows live in memory**, per server process, in a set apart from the sign-in windows and under the same 16-write in-flight bound, so no blob request makes a store write of its own or waits on one.
- **S12.** Each set holds at most 65,536 open windows, so serving can never fill the sign-in windows. An event that would open one past its set's bound is not written and is logged at `error` with its fields.
- **S13.** A full set is swept for closed windows only once the first of them can have closed, so refusing past the bound costs a request nothing.
- **S14.** A restart forgets the open windows, so the first serve after it writes again.

## The Port

- **P1.** The log is a durable port in the PostgreSQL family, beside the asset index, accounts and moderation, with an in-memory adapter for tests and `--memory` deployments; both pass one conformance suite.
- **P2.** The log is not a generic event store: it records the closed set above and reads one account's events, newest first.

## Reading It

- **D1.** `GET /v1/auth/activity` returns the caller's own events, newest first, at most `limit` of them (default 100, maximum 1,000, which is the retention bound).
- **D2.** The CLI reads it with `capsule auth activity --json`.

## Rate Limits

- **L1.** No event feeds a counter budget ([](/design/authentication/#the-second-factor)).
- **L2.** Every budget, including those on second-factor attempts, link creation and escrow fetches, is declared at the route that causes it ([](/design/authorization/#rate-limits)).
- **L3.** A password sign-in is budgeted per source and slowed per presented address, never locked ([](/design/authentication/#sign-in-limits)), so no budget bounds the refusals one account sees and its refusal events are coalesced instead ([](#retention)).

## Known Gaps

- The server still locks an account after repeated failures and writes `sign_in.locked` (`capsule-server/src/activity/mod.rs`) in place of `sign_in.throttled`.
- The server writes neither `session.reuse_revoked` nor `sessions.operator_revoked`: it detects no token reuse ([#1438](https://github.com/Capsulsaurus/Capsule/issues/1438)) and has no operator revocation command ([#1440](https://github.com/Capsulsaurus/Capsule/issues/1440)).
- The server writes no `escrow.fetched` ([#1437](https://github.com/Capsulsaurus/Capsule/issues/1437)).
