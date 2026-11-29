---
title: Push Relay
description: An optional, contentless wake relay for the published apps, what it may learn, and how clients work without one
maturity: tentative
audit: none
---

A wake relay asks a device to poll. **Where it lives:** a separate stateless-by-default service, not in `capsule-server`; the server gains only a sender, the apps only a registrar. **Public surface:** the handle, the relay’s `wake` call on the relay, and the registration fields a server stores. **Status: Planned**, after v1; only [](#reserved-in-v1) is proposed for v1. [ADR-0033](https://github.com/Capsulsaurus/Capsule/blob/master/adr/0033-a-contentless-public-push-relay-wakes-clients.md) (proposed) replaces the no-APNs/FCM rule in [](/design/notifications/#3-self-hostable-transports-only) if accepted; until then that rule stands.

**Defers to:** [](/design/notifications/) (alerts, contentless wakes), [](/design/sync/) (the poll), [](/design/authentication/) (device sessions), [](/design/apps/platform/background-transfer/) (what runs after a wake).

## Why a Relay

APNs and FCM accept a push only from the **app publisher's** credentials ([APNs](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns), [FCM](https://firebase.google.com/docs/cloud-messaging)). So the publisher runs the sender. An operator who signs their own app runs the same relay with their own credentials.

## Invariants

1. A wake carries no library, account, album, asset, actor, count or time.
2. Every client reaches the same state with no relay.
3. The relay learns no account identifier. It does see the server's address and its `sender_key`. The server learns no device token.
4. Off by default: opt-in per device by the user, and per deployment by the operator.
5. No user-visible text is composed by a server or a relay.

## Transports

| Transport                                                                                                                                                     | Publisher key | Platforms                      | Background wake                     | Decision                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------ | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `none`                                                                                                                                                        | —             | All                            | No                                  | **Default**                                                                                                                |
| UnifiedPush ([spec](https://unifiedpush.org/developers/spec/android/))                                                                                        | No            | Android, Linux                 | Yes, through the user's distributor | No relay needed                                                                                                            |
| Web Push ([RFC 8030](https://www.rfc-editor.org/rfc/rfc8030), [8291](https://www.rfc-editor.org/rfc/rfc8291), [8292](https://www.rfc-editor.org/rfc/rfc8292)) | No            | Any client with a push service | Yes                                 | The wire format UnifiedPush uses; no browser use                                                                           |
| APNs through the relay                                                                                                                                        | Yes           | macOS, iOS                     | Budgeted                            | Opt-in                                                                                                                     |
| FCM through the relay                                                                                                                                         | Yes           | Android                        | Normal priority                     | Opt-in, only where no UnifiedPush distributor is chosen                                                                    |
| Web client                                                                                                                                                    | —             | Web                            | **None**                            | Browser push needs a service worker, which [](/design/clients/#web-client) rules out permanently. The web polls while open |

## Registration

```mermaid title="Wake registration and delivery"
sequenceDiagram
    participant D as Device
    participant S as User's server
    participant R as Relay
    participant P as APNs or FCM
    S-->>D: wake public key, relay policy
    D->>D: seal token to relay key
    D->>S: opaque handle, relay origin
    Note over S: something changed
    S->>R: handle, signature
    R->>R: open, check, rate cap
    R->>P: contentless push
    P-->>D: wake
    D->>S: ordinary poll
```

**Handle** = HPKE ([RFC 9180](https://www.rfc-editor.org/rfc/rfc9180)) sealing, to a relay public key pinned in the app, of:

| Field        | Purpose                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------- |
| `version`    | Closed: an unknown version is refused                                                        |
| `transport`  | `apns`, `apns_sandbox`, `fcm`                                                                |
| `token`      | The device token                                                                             |
| `sender_key` | The server's Ed25519 **wake key**, used for nothing else. Only its holder may use the handle |
| `not_after`  | At most 30 days; the device re-seals before it                                               |
| `padding`    | To one fixed length, so transport and token length are hidden                                |

- A fresh seal per server and per rotation makes two handles of one device unlinkable to anyone but the relay.
- The device sends the handle to its server only. **Registration never contacts the relay**, so the relay holds no registry.
- The server stores the handle and relay origin on the device row, clears them with the device's session, and admits only relay origins on its allowlist (empty by default), so a handle cannot become a request-forgery primitive.

## Wake Request

the relay’s `wake` call with `{handle, issued_at, signature}`, the signature under the context `capsule/relay-wake/v1` over the relay origin, handle and `issued_at`. The relay refuses a digest it has already accepted within the window.

| Answer | Meaning                                                         | Server does                                           |
| ------ | --------------------------------------------------------------- | ----------------------------------------------------- |
| `202`  | Accepted, coalesced or over the token's cap (indistinguishable) | Nothing                                               |
| `400`  | Malformed, or unknown version                                   | Drops the handle                                      |
| `403`  | Bad signature or stale `issued_at` (beyond 5 min)               | Logs at `ERROR`; keeps the handle                     |
| `410`  | Expired, retired relay key, or the platform unregistered it     | Drops the handle; device re-registers on next contact |
| `429`  | The sender's own rate cap, with `Retry-After`                   | Drops this wake                                       |
| `503`  | Platform or relay down                                          | One retry, then drops                                 |

A wake is never queued durably: the next change sends another.

## Platform Payload and Limits

| Property | APNs                                                                                                                                                                               | FCM                                                                                                                                                                                       |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body     | `{"aps":{"content-available":1}}`                                                                                                                                                  | Data message, one constant key                                                                                                                                                            |
| Type     | `apns-push-type: background`                                                                                                                                                       | Data only, no `notification`                                                                                                                                                              |
| Priority | `5`; [10 is an error for background](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns)                                            | `normal`. High priority without a visible notification is [deprioritised, judged over 7 days per app instance](https://firebase.google.com/docs/cloud-messaging/android-message-priority) |
| TTL      | 1 h                                                                                                                                                                                | 1 h                                                                                                                                                                                       |
| Collapse | Constant id; APNs stores one per bundle id anyway                                                                                                                                  | Constant key; [20-message burst, one refill per 3 min](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas)                                                            |
| Ceiling  | ["Don't try to send more than two or three per hour"](https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app); delivery not guaranteed | [600k/min per project](https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas) by default                                                                                 |

Nothing may be specified against a faster bound than "usually within the hour".

## Abuse Limits

| Limit                                              | Value (to tune)            | Where                                            |
| -------------------------------------------------- | -------------------------- | ------------------------------------------------ |
| Coalescing floor                                   | 30 min plus 0–5 min jitter | Server, per device                               |
| Wakes per token, shared fairly between its senders | 2 per hour                 | Relay, keyed by a daily-salted hash of the token |
| Wakes per `sender_key`                             | 60/s, burst 600            | Relay                                            |

Counters expire within a day. The relay logs counts by outcome only.

## No Relay

Polling, OS-scheduled refresh and pre-armed alerts ([](/design/notifications/#the-pre-arm-rule)) stay. An absent relay is never an error.

## Cost Model

Inputs: 6 wakes per device per day (assumed) or 24 (a wake every hour); one Worker request and one per-token counter request per wake; 7 ms CPU (Cloudflare's own example, to measure). Prices: [Workers](https://developers.cloudflare.com/workers/platform/pricing/) $5/month, 10M requests included then $0.30/M, 30M CPU-ms then $0.02/M; [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) 1M requests then $0.15/M. [FCM](https://firebase.google.com/pricing) is listed as no-cost, and the [Apple Developer Program](https://developer.apple.com/programs/) ($99/year) is already needed to publish.

| Devices   | Wakes/month at 6 | Cost/month | Wakes/month at 24 | Cost/month |
| --------- | ---------------- | ---------- | ----------------- | ---------- |
| 1,000     | 0.18M            | $5         | 0.72M             | $5         |
| 100,000   | 18M              | ≈ $12      | 72M               | ≈ $44      |
| 1,000,000 | 180M             | ≈ $107     | 720M              | ≈ $426     |

Durable Object duration and storage are excluded (to measure), as are logs and staff. Whether a Worker can hold HTTP/2 to APNs is unproven; a small VM is the fallback.

## Failure Modes

Relay down costs timeliness only.

| Failure               | Effect                                                                   |
| --------------------- | ------------------------------------------------------------------------ |
| Relay key lost        | All handles answer `410`; devices re-seal to the next pinned key         |
| Relay key compromised | Handles held by attackers open to tokens; rotate the key, expire in 30 d |

## Threats

| Adversary              | Learns or does                                                   | Bound                                                                                          |
| ---------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Curious relay          | Token, server address, wake times. Can link one device's servers | No account, no content; jitter; unlogged. **Not hidden:** that a device uses server X          |
| Relay plus server      | Links an account to a device token                               | Not defended; the user's opt-in text says so                                                   |
| Hostile server         | Spends wakes, and contends with the user's other servers         | Per-sender share of the token's cap; the device can turn one server's wakes off                |
| Holder of a raw token  | Can seal a handle of its own for that device                     | Contentless and capped. Not prevented: the seal authenticates no sender                        |
| Leaked server database | Handles                                                          | Useless without the wake key, which is not in the database                                     |
| APNs or FCM            | Token, app, timing                                               | No content. Inherent                                                                           |
| Publisher              | Can push any app instance at will, relay or not                  | Inherent to APNs and FCM; the app treats every push as a bare wake and renders nothing from it |

## Reserved in v1

| Hook                                                                               | v1 behaviour                           |
| ---------------------------------------------------------------------------------- | -------------------------------------- |
| `server-info` optional `wake` member (wake public key, allowed relays, transports) | Absent; clients ignore unknown members |
| Device row: opaque `wake_registration` bytes, at most 2 KiB, versioned             | Reserved name, not stored              |
| Register and clear routes on the device's own session                              | Names reserved, `404`                  |

## Validation

- **Contentless (unit).** Every platform body is a constant; wakes for different changes are byte-identical apart from the handle.
- **Handle (unit).** Fixed length; wrong key, sender, version or expiry refused; vectors shared by Rust, relay and apps.
- **Privacy (unit).** The server's registration type has no token field; the relay's log schema has no identifier.
- **Abuse (smoke)** against a mock platform; **convergence (E2E)** with wakes on, dropped and duplicated.

## Open Decisions

1. Accept ADR-0033 at all; `none` plus UnifiedPush is the alternative.
2. Hide the server's address from the relay with Oblivious HTTP ([RFC 9458](https://www.rfc-editor.org/rfc/rfc9458)). Not proposed for the first release.
3. Hosting: Workers or a VM, after measurement.
