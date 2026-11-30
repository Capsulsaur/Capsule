---
title: Notifications
description: What a key-free server can and cannot tell you — local alerts, the contentless wake tier, and the self-hostability rule that decides the transport matrix
audit: none
---

This page owns alert delivery and the vocabulary.

- **G1.** The server holds only ciphertext, so it can tell a client _that_ something changed, never _what_.
- **G2.** The short-poll sync feed stays the fallback for any push ([](/design/networking/#adverse-network-posture)).

## Vocabulary

| Term      | Direction                    | Carries                                                 | Owner                                                                   |
| --------- | ---------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------- |
| **Alert** | device → its own user        | Localized text composed **on-device**                   | This page                                                               |
| **Wake**  | server → client              | Nothing: "something changed for you"                    | This page                                                               |
| **Hint**  | server ↔ server, peer ↔ peer | "A new event exists in album A"; advisory, no authority | [](/design/federation/#pull-only-federation), [](/design/peering/#sync) |

- **G3.** Alert classes and trigger predicates live in `capsule-core::notify`, one decision function for every platform; delivery is native per client.

## Tier 0 — Local Alerts

**This is all of v1.**

- **A1.** **No alert text ever originates from a server.** Clients render copy from their own catalogs, keyed by a class decided locally.

### Alert Classes

- **A2.** The classes are a closed enum. Thresholds belong to the trigger owner, and parameters are plain values interpolated into catalog strings, never text.

| Class                                 | Trigger owner                                                | Parameters                                                           | Pre-armable |
| ------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------- | ----------- |
| `sync_stale`                          | [](/design/sync/#notifications)                              | `count`, `days_behind`                                               | **Yes**     |
| `recovery_check_due`                  | [](/design/backup-recovery/#schedule-and-triggers)           | `snooze_budget` (`available`/`spent`), `recovery` (`check`/`rewrap`) | **Yes**     |
| `quota_soft` / `quota_grace_expiring` | [](/design/quota/#thresholds-and-states)                     | `grace` (`counting`/`expired`), second only                          | No          |
| `quarantine_pending`                  | [](/design/threat-model/scenarios/#quarantine-surfaces)      | `count`                                                              | No          |
| `drop_pending`                        | [](/design/web-upload/#drop-and-adoption-lifecycle)          | `count`                                                              | No          |
| `recovery_claim`                      | [](/design/backup-recovery/#opt-in-trusted-contact-recovery) | `days_left`                                                          | No          |
| `album_activity`                      | [](/design/cryptography/mls/#comments-and-reactions)         | `count`, `kind` (`comment`/`reaction`)                               | No          |
| `drop_sensitive` (**Planned**)        | [](/design/ai/#sensitive-content)                            | `count` (flagged drops not yet reviewed)                             | No          |

### The Pre-Arm Rule

- **P1.** An alert whose trigger is a **deadline the device can compute** MUST be pre-armed as a scheduled local notification when the deadline becomes known, and MUST be re-armed or cancelled on every state change that moves it.
- **P2.** `sync_stale` cannot rely on background time, because it reports that the OS gave the app none. It is armed for two weeks after each successful sync and fires from the OS timer.
- **P3.** Server-side conditions (`quota_*`, `quarantine_pending`, `drop_pending`) cannot be pre-armed and surface at next launch.
- **P4.** The client loop is one idempotent refresh, run after every state change: read the facts, take the badge set from `evaluate_alerts` and the per-class instants from `pre_arm_deadlines`, then reconcile the OS timers against them.
- **P5. One timer per present class**, at its instant; a moved instant or changed copy cancels and re-arms it. An absent class holds none.
- **P6. `next_alert_deadline` is never the client's input.** It is the minimum, and arming only it loses the later class's alarm.
- **P7. The armed copy is fixed at arm time**, because the alarm fires with the app not running. `sync_stale` carries the current un-synced count and the days to its deadline, and `recovery_check_due` its `recovery` split.
- **P8.** A tap on `recovery = rewrap` opens the guided re-wrap, never the routine verification prompt.

### Delivery

| Platform | API                                                                                                                           | Fires with app not running |
| -------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| iOS      | `UNUserNotificationCenter` (calendar triggers at an absolute UTC instant, one request identifier per class)                   | Yes                        |
| Android  | `NotificationManager` from an `AlarmManager.setAndAllowWhileIdle` alarm, one `PendingIntent` per class, re-armed after reboot | Yes                        |
| Desktop  | Native OS notifications                                                                                                       | While running              |
| CLI      | Exit codes and stderr                                                                                                         | n/a                        |

- **D1.** Permission is requested the first time a class has something to say, never at first launch: the first refresh that has a timer to arm asks, once.
- **D2.** Android alarms are inexact, without the `SCHEDULE_EXACT_ALARM` special-access grant. An inexact alarm fires late but never early, so its alert is still true on arrival.

### Shared Alert Mechanics

- **S1. Snooze is bounded, then becomes a badge** that never escalates back to an alert. A snooze lasts a day and defers the class's timer to its end. After three consecutive snoozes the class is badge-only until its condition clears, which restores the budget.
- **S2.** The recovery check is snoozed by its own cadence scheduler, which owns its snooze lengths and budget ([](/design/backup-recovery/#schedule-and-triggers)).
- **S3. Disabling suppresses the warning, never the behavior** it reports on.
- **S4. No alert ever blocks** any flow.
- **S5. Permission denial is not an error.** Every class degrades to its in-app badge, with no retry and no nag.
- **S6. Copy is a catalog key** under `notification.*` in `locales/` ([](/design/i18n/)): `notification.<class>.title` / `.body`. An enumerated parameter selects the key (`notification.recovery_check_due.rewrap.*`, `notification.quota_grace_expiring.expired.*`). A count is the message's plural quantity; the catalog compiles only a whole-message plural.

## Tier 1 — Wake

**Post-v1, opt-in, off by default.**

### 1. A Wake Carries No Payload

- **W1.** No album, actor, asset, count or timestamp.
- **W2.** The client answers with its ordinary poll (`/v1/sync`, `/v1/quota`, `/v1/drops`) and composes any alert locally.

### 2. Wake Is Never a Correctness Dependency

- **W3.** Every client MUST reach the same state with wake permanently unavailable; only timeliness degrades.

### 3. Self-Hostable Transports Only

- **W4.** **A wake transport MUST require no credential that the operator cannot generate themselves.** So no **APNs** or **FCM** (bound to the published app), and no project relay.

| Transport                                                                                                                  | Credential                     | Platforms        |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ---------------- |
| Web Push ([RFC 8030](https://www.rfc-editor.org/rfc/rfc8030)) + VAPID ([RFC 8292](https://www.rfc-editor.org/rfc/rfc8292)) | Operator-generated keypair     | Desktop          |
| UnifiedPush                                                                                                                | A distributor the user chooses | Android, desktop |
| `none` (**default**)                                                                                                       | —                              | All              |

- **W5.** **iOS has no wake tier, permanently**, so events from other actors surface at next launch.

### 4. Registration and Abuse

- **W6. Opt-in per device, revocable.** The endpoint is opaque bytes on the device row, cleared when the device's session is revoked.
- **W7. Coalesced and rate-capped.** The server coalesces behind a floor interval; a client ignores wakes above a rate and falls back to its schedule.
- **W8. Jittered**, so wake timing is not a clean activity side-channel.

## Non-Goals

Server-composed or rich notifications; APNs, FCM or relays; comment and reaction alerts composed or relayed by a server (a device raises `album_activity` only after it has synced the activity itself); email; presence.

## Known Gaps

- `recovery_claim` and `album_activity` are not implemented: `AlertClass` (`capsule-core::notify`) has neither;
- the Apple mock lane arms into an in-memory scheduler rather than `UNUserNotificationCenter` until the Rust-backed adapter is composed;
- the Android app has no flow yet that records the facts the predicate reads;
- the pre-armed delivery smoke has not run on a device.

## Validation

Tiers per [](/design/principles/#validation-tiers).

- **V1. Trigger predicates (unit):** each class fires exactly at its threshold.
- **V2. Pre-arm lifecycle (unit):** arm, re-arm, cancel; never two timers per class.
- **V3. Snooze, disable, denial (unit):** each degrades to a badge and changes no behavior.
- **V4. Pre-armed delivery (smoke, per platform):** fires with the app terminated, and its tap opens the class's destination (P8). On Android the alarm also survives a reboot. Run by hand on a device or simulator.
- **V5. Wake contentlessness (unit, post-v1):** no library-derived field; response identical to the scheduled poll.
