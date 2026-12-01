---
title: Sponsored Accounts
description: How a user could provision, control, pay for and release an account whose keys they hold
maturity: draft
audit: none
governs: none # nothing is built
---

A **sponsor**, a registered account, would provision an account for a **sponsoree**, such as a child, and be able to open its keys. Nothing here is built ([#1386](https://github.com/Capsulsaurus/Capsule/issues/1386)). It does not depend on any other deferred feature.

## Blocking Flaws

Nothing on this page may be built until these four are resolved. Each needs a cryptographic design and not a change of wording.

1. **The claim carries the key.** Whoever copies a claim holds the account's key encryption key (KEK) even after the claim is redeemed, expired or revoked. The KEK must travel over an authenticated key agreement between devices. A suspected exposure or a reissue must rotate the KEK, the identity key and every album epoch.
2. **Graduation does not bind the new identity.** Neither the release nor its timeout names the new identity key, so whoever holds the old one can complete it. The start must commit to the new identity key, recovery key and device under a key the sponsor never held, and the release must sign that commitment. An account with only software keys has no such key and needs an answer.
3. **Suspend, resume and close have no signed form.** A server could forge a close and purge. Purging must rest on a signed object that cannot be replayed.
4. **Joined albums.** The sponsor also holds their keys. Graduation must remove the old leaves and rotate every joined album, or promise less.

The KEK also seals several secrets directly. Each needs a key of its own purpose, as for the master key.

## Threat

The trust is explicit and one-way: the sponsor can read everything the sponsoree owns, and the sponsoree cannot verify what the sponsor does with it. Decryption by the sponsor happens on its own device and is **not observable**. Use sponsorship only where that trust already exists. A user who needs integrity independent of anyone holds a registered account.

A compromised sponsor holds the KEK of every sponsoree. It can impersonate their devices, rewrite their provenance history ([](/design/cryptography/provenance/#provenance-of-library-modifications)) and write to their albums. This is bounded and not eliminated.

| Threat                                               | Bound                                                                             |
| ---------------------------------------------------- | --------------------------------------------------------------------------------- |
| Coercive sponsor                                     | Cannot hide the sponsorship or disable export, delete or graduation requests      |
| Intercepted claim                                    | Unbounded: flaw 1                                                                 |
| Server forges a grant, or drops the sponsorship mark | Both are signed, and the directory has a version floor                            |
| Sponsor compromise                                   | Limited to its own sponsorees                                                     |
| Unseen reader in a shared album                      | The directory says so before an invite, and an album may refuse sponsored members |

## Design

```mermaid title="Sponsored account lifecycle"
stateDiagram-v2
    [*] --> Provisioned: sponsor creates
    Provisioned --> Active: first device enrolls
    Provisioned --> Expired: 7 days unclaimed
    Active --> Suspended: sponsor suspends
    Suspended --> Active: sponsor resumes
    Active --> Graduating: sponsoree starts, sponsor consents
    Graduating --> Independent: re-key completes
    Graduating --> Active: cancelled
    Active --> Closed: export window ends
    Suspended --> Closed: export window ends
    Expired --> [*]
    Closed --> [*]
    Independent --> [*]
```

:::rules[Invariants]{complete planned="#1386"}

I1. A sponsor is a registered account with a confirmed recovery secret. A sponsoree cannot sponsor. A registered account never becomes sponsored. An account has at most one sponsor, with no transfer.

I2. The server never holds the sponsoree's keys in the clear and cannot create a sponsorship. A grant and a release are signed by the sponsor's identity key. What else must be signed is flaw 3.

I3. Sponsorship is never hidden. The sponsoree always sees the sponsor and the permissions, and the directory carries the sponsorship under its signature, so an album owner sees it before inviting.

I4. Graduation never deletes data. Closing purges only after its export window.

:::

## Keys

:::rules[Key handling]{complete planned="#1386"}

K1. Each sponsoree has a KEK of 32 random bytes, wrapped under the sponsor's master key. It is never derived: a derivation would let the sponsor reproduce it after revocation. It takes one server slot per sponsoree, under the write rules of the album key escrow ([](/design/backup-recovery/)).

K2. The sponsoree's identity key, device keys and album keys are generated normally on its own device. Their private halves are wrapped under the KEK, except halves that hardware holds. There is no recovery secret before graduation.

K3. Access to a shared album is ordinary group membership. The KEK is never a content key.

K4. Revocation is signed by the sponsor's identity key. It rotates the KEK and wraps the survivors again, publishes a revocation certificate that clients and federated peers check, and removes the sponsoree's devices from every group, which advances the album epochs. The sponsor's master key is untouched.

K5. Recovery is only through the sponsor. The sponsoree has no passphrase or escrow of its own, and a sponsor who loses the master key loses every sponsoree's data. Whether a sponsoree's devices may then graduate by timeout is open.

K6. The blast radius of a sponsor stops at its own sponsorees. Other users verify a sponsoree's directory and provenance like any peer's.

:::

The sponsor can decrypt every asset in albums the sponsoree owns, and assets in albums others share with it, which the other members must be shown. It cannot learn the password, hardware-held keys, or data sealed after graduation in owned albums.

## Lifecycle

### Create

The sponsor proves a fresh credential ([](/design/authorization/#freshness-gated-operations)). Its client draws and seals the KEK and sends a grant signed by its identity key: version, sponsorship id, both account ids, permissions, quota cap and time. The server verifies it under the sponsor's anchor and limit, and creates the account with no anchor and no password.

### Hand Over

A claim is a QR code or file with the server's origin, the sponsoree's id, a single-use 128-bit code and the KEK sealed under a second 128-bit secret in the same claim. The server holds only a hash of the code. A claim expires after 7 days and can be reissued. Whoever redeems it first holds the account, which is flaw 1.

### First Device

1. The device redeems the code, opens the KEK, and sets a password or links an identity provider.
2. It shows the sponsor's safety number and what the sponsor can decrypt, and requires acceptance.
3. It draws the identity and device keys, seals them under the KEK and pins the anchor with a proof of possession ([](/design/authentication/#the-identity-anchor)).
4. It publishes the directory with the sponsorship, creates the default album and stores its escrow.

Later devices use [](/design/device-enrollment/#cross-device-add), with the KEK in place of the master key.

### Graduation

1. The sponsoree starts on an enrolled device, which draws a master key and a recovery secret and completes the type-back.
2. The sponsor answers with a signed release or a signed refusal. It may delay graduation and not refuse it. No answer within 30 days, or closing, is consent.
3. The device draws a new identity key, because the sponsor held the old one. The server accepts the change only with the release or its timeout, and peers show it as a first contact.
4. Every device enrolls again with new keys, and the new directory drops the sponsorship and pins the recovery key.
5. The device re-keys every owned album and escrows under the master key.
6. The server moves the charge to the account's own quota atomically, or refuses.

Afterwards the former sponsor still reads what it already fetched, permanently, and opens old-epoch blobs it obtains later. It cannot open what is sealed after the re-key in owned albums, nor sign as the account. Joined albums are flaw 4.

## Permissions

The set is closed, carried in the grant, changed only by a newer signed grant and enforced by the server. Deleting, restoring, exporting, signing out and asking to graduate are always allowed.

| Permission   | Default | When off                                      |
| ------------ | ------- | --------------------------------------------- |
| Upload       | on      | Session creation is refused                   |
| Join albums  | on      | Roster entries naming the account are refused |
| Share links  | off     | Issuing one is refused                        |
| Upload links | off     | Provisioning one is refused                   |

## Quota

Usage counts against the sponsor. A grant may set a cap below the sponsor's limit. Session creation is refused when either is exceeded, and the refusal names which. The sponsor sees totals per sponsoree, and the sponsoree sees only its own.

## Failure handling

| Loss                           | Path                                                         |
| ------------------------------ | ------------------------------------------------------------ |
| All of the sponsoree's devices | The sponsor reissues a claim and the old devices are revoked |
| The sponsoree's password       | The sponsor resets it, and no key changes                    |
| The sponsor's master key       | Open: graduate by timeout, or the data is lost               |
| Both                           | The data is lost                                             |

Suspending refuses growth and leaves keys alone. Closing leaves read, export and delete for 30 days and is announced to every device, and the sponsoree may graduate meanwhile without consent. Every act of either side is an event in both accounts' activity logs ([](/design/activity-log/)).

## Validation

Nothing is tested, because nothing is built.

## Gaps

[#1386](https://github.com/Capsulsaurus/Capsule/issues/1386) covers the whole page. The default sponsoree limit and quota cap are open, and so is K5's question. The four flaws come first.
