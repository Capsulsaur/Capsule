# ADR-0033 — A contentless public push relay wakes clients

- **Status:** accepted
- **Date:** 2026-11-29
- **Supersedes:** — (no ADR; it would replace the self-hostable-transports-only rule of [Notifications § Tier 1](../capsule-docs/src/content/docs/design/notifications.md#tier-1--wake))
- **Superseded by:** —
- **Issues:** —

## Context

The notifications doc rules out APNs, FCM and any project relay, because a wake transport must
need no credential the operator cannot generate. It concludes that iOS has no wake tier,
permanently, so an event from another actor appears at next launch. It offers Web Push and
UnifiedPush instead.

Two facts limit that position. APNs and FCM credentials belong to the app's publisher, so no
self-hosted server can wake the published iOS app, however it is configured. And the web client
has no service worker and never will, so the Web Push row for the web cannot be built: in a
browser, push is delivered to a service worker.

The rule protected two things: that the server depends on nobody, and that nobody outside the
deployment learns what happens in a library. Both can hold with a relay that is optional and
carries nothing.

## Decision

The project runs an optional wake relay, and publishes it for operators who sign their own apps.
A device seals its push token to the relay's public key, bound to one server's wake key, and
gives the sealed handle to its server. The server sends the handle to the relay, and the relay
sends a constant, contentless background push. The relay keeps no registry. It is off by default
for the device and for the deployment, and no client depends on it for correctness. The web
client has no push.

The proposed contract is the push-relay design page. This record gains its `Contract:` line when
it is accepted.

## Consequences

- iOS gains a wake, at Apple's budget of a few an hour, and never a guaranteed one.
- The relay learns that a device with a given token uses a server at a given address, and when
  it is woken. A relay and a server acting together can link an account to a token. The opt-in
  text must say both.
- The project operates a public service. Its running cost is small; its abuse handling, key
  custody and on-call duty are not free. Ending it costs users timeliness only.
- The notifications, clients and web-client pages change when this is accepted, and the
  service-worker row for web alerts is removed whether or not it is.
- Protocol names are reserved in v1 so that a later release needs no migration. Nothing is
  implemented before v1 ships.

Roads not taken:

- **No relay, UnifiedPush only.** It needs no service, and leaves iOS with no wake.
- **A registry at the relay.** Simpler handles, but the relay then stores every device and its
  server, which is a list worth stealing.
- **Plain tokens at the server.** Simpler still, but every server operator then holds stable
  device identifiers.
- **Visible pushes with encrypted content.** More reliable delivery, at the price of a
  server-timed alert and a decrypting extension holding keys.
