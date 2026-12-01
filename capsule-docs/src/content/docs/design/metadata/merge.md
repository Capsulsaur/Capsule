---
title: Merge Rules
description: How concurrent metadata edits converge, what the argument for that is, and where it does not hold yet
audit: none
governs:
  - capsule-core/src/metadata/crdt/**
  - capsule-core/src/sidecar/region.rs
  - capsule-core/src/sidecar/album_doc.rs
  - capsule-core/src/sidecar/stack_doc.rs
---

Two devices edit one photo while neither can see the other. Later they meet, directly or through a server that cannot
read either edit. Nobody is there to ask which one was meant. The merge has to give both devices the same answer, and
must not quietly throw a person's words away to get it.

## Failure it answers

The failure is a lost edit that nobody notices: a caption overwritten by an older one, a removed tag that comes back, a
rename that wins because its device's clock was wrong. A divergence is the milder version: both devices keep an answer,
and they are different answers.

Merging decides between writes that are already authorized. It does not decide who may write: a device that holds the
album's write key can overwrite any field, visibly and in the chain ([](/design/threat-model/#c2)).

## Design

Fields that hold many values are sets in which every add has an id, so a remove names the add it removes and never one
it has not seen. Fields that hold one value are registers, in which one write wins. Both are merged on the client,
inside the sidecar, because the server cannot read them. Membership of an album is neither: MLS commits already give it
a total order.

```mermaid title="Two devices edit offline, then meet"
sequenceDiagram
  participant A as Device A
  participant S as Server
  participant B as Device B
  Note over A,B: both hold the chain at head H
  A->>S: update, chained on H
  S-->>A: accepted, head is H1
  B->>S: update, chained on H
  S-->>B: refused, the head is H1
  B->>S: fetch what it missed
  Note over B: designed: merge, re-sign on H1 and send again
```

The last step is the part that is missing. The server refuses the stale write, so nothing is overwritten, but no client
merges the two sidecars and re-signs ([](/design/metadata/#l3)). A test of the sets and registers alone does not show
that two devices converge.

## Add ids

An add id is `(device id, counter)`. The whole construction rests on it being unique: if one id ever names two adds, a
remove of the first removes the second.

:::rules[Add ids]{complete}

O1. A device's counter rises by one per add, per asset and per set, and never repeats once it has reached a written
sidecar.

O2. After a restart the counter starts one past the highest the device's own signed sidecars show, removed adds
included. It starts at zero only when none bears the device id, which in practice means a new device id.

O3 (planned #1606). A remove names an add id the receiver has observed. One that does not is refused, and is not a no-op.
The operation refuses it; merging another replica's set takes the union of its removes without that check.

:::

::source{file="capsule-core/src/metadata/crdt/or_set.rs" symbol="AddId"}

::source{file="capsule-core/src/metadata/crdt/or_set.rs" symbol="OrSet"}

## Register order

Every register needs an answer to one question: of two writes, which is later? Two answers are on the table, and
neither is settled.

- **By the writer's clock** (`ts`, then device id), which is what the code does. It is a total order that every device
  computes alike from the two writes alone, so it converges whatever order they arrive in. It also lets a device whose
  clock reads 2099 win every later edit, with nothing anyone can do about it ([](/design/threat-model/risks/#r12)).
- **By position on the asset's provenance chain**, which no device controls and no clock enters. But a position belongs
  to a write that was accepted, and a write made offline has none until it is re-signed on the current head. Whether
  the result is still independent of arrival order, and what a merge of two replicas that never met a server does, has
  not been argued.

The owner has not chosen, and a merge rule should not be invented in passing. Until there is an argument for convergence,
L2 to L4 of [](/design/metadata/#collaborative-metadata) stay planned and the code's order is what holds.

:::rules[Registers, whatever the order]{complete}

R1 (planned #1534). No merge depends on a self-asserted time: a far-future `ts` wins nothing.

R2. The value a concurrent caption edit displaces is kept in the `superseded` log of the caption, at most 16 of them,
so a client can offer it back.

R3 (planned #1503). A rating keeps no such log, in the schema or on the wire.

R4. A write whose time does not parse changes nothing.

:::

::source{file="capsule-core/src/metadata/crdt/lww.rs" symbol="Lww"}

## Operations

A sealed operation is smaller than a sealed document, and shows the server less of what changed. The design sends
operations and reconciles them into the sidecar, which stays the source of truth. Today a `metadata-update` carries the
whole re-sealed sidecar, and the library merges the records of an album, a stack and a group, not two sidecars.

:::rules[How operations travel]{open="the operation's own encoding" planned="#1606"}

T1. Operations are encrypted and sent, not state. Applying them is commutative and associative, so arrival order and
stale replays do not matter.

T2. An operation names known fields only, and reconciling it re-emits unknown keys verbatim.

T3. Each operation carries the `prior_provenance_hash` link, like any lifecycle action
([](/design/authorization/#the-closed-action-set)).

T4. The same path carries each album's group assertion ([](/design/federation/#the-album-group-assertion)) and the
settings document ([](/design/metadata/settings/)). The default-album designation does not travel on it: it is a
non-secret pointer on the server ([](/design/organization/#the-default-album)).

:::

## Grouping

Grouping is where two devices disagree most visibly, because the same album then looks different on each. The requirement
is [](/design/metadata/#f1); this is how each structure meets it, and the list is closed.

| Structure                                        | Mechanism                                                        | Why it converges                                                                     | Today                                             |
| ------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Tags                                             | OR-set                                                           | Union of adds and of removes                                                         | Holds, given unique add ids                       |
| Regions                                          | Map of registers, each with a set of labels                      | A delete is final; live writes keep the later shape and the union of labels          | Holds over the code's register order              |
| Single values                                    | Register                                                         | Depends on [](#register-order)                                                       | Converges by clock, and a wrong clock wins        |
| Smart albums, unnamed people, aggregated albums  | Computed views                                                   | Nothing is stored: membership is a function of the inputs                            | Not built, aggregated albums excepted             |
| People corrections                               | Registers in the settings document                               | People are a function of faces and corrections                                       | Not built                                         |
| Album membership                                 | One home album and ordered lifecycle operations                  | A replayed move does nothing; concurrent moves are ordered by MLS commits            | Not on MLS yet ([#1359](https://github.com/Capsulsaurus/Capsule/issues/1359)) |

:::rules[Grouping]{complete}

G1. Album membership is not a CRDT. It has a total order of its own.

:::

## AI tags

A model's guess and a person's statement look alike once stored. So they are stored apart
([](/design/metadata/#w1)), and only a person moves one across.

:::rules[AI tags]{complete}

W1. Every AI tag carries the id and version of the model that made it. Tags of different models are never compared, and
old ones are stale once a new release completes its cutover ([](/design/ai/#generation-cutover)).

W2. Promoting is an explicit signed act of the user, never automatic, and copies the tag to `tags_user` under a fresh add
id.

W3. Dismissing is a remove from `tags_ai` by the original add id.

W4. A later ML field that overlays one a user can edit (a face label, a location guess) uses the same two namespaces.

:::

## Failure handling

A remove of an add nobody observed is refused at the operation. A write with an unreadable time is ignored. A record
signed for another album, stack or group is refused before it is merged. A stale write is refused by the server and stays
on the device that made it.

## Validation

- Sets: `capsule-core/tests/crdt_laws.rs::or_set_merge_is_commutative_associative_idempotent`, `capsule-core/src/metadata/crdt/or_set/tests.rs::remove_of_unobserved_add_id_is_rejected`.
- Add ids: `capsule-core/src/metadata/crdt/counter/tests.rs::reseed_never_reuses_a_written_counter`, `capsule-library/src/lifecycle/open/tests.rs::add_id_counter_reseeds_strictly_greater_after_reopen`.
- Regions: `capsule-core/tests/crdt_laws.rs::region_merge_is_commutative_associative_idempotent`, `capsule-core/src/sidecar/region/tests.rs::a_delete_absorbs_an_edit_stamped_after_it`.
- Registers: `capsule-core/src/metadata/crdt/lww/tests.rs::merge_converges`, `superseded_log_is_capped` and `unparseable_timestamp_is_a_no_op` in the same file.
- Records: `capsule-core/tests/crdt_laws.rs::album_doc_merge_is_commutative_associative_idempotent`, `stack_doc_merge_is_commutative_associative_idempotent`.

There is no law test for registers with their logs, none for a set whose add id is issued twice, and none that drives two
devices through a server to one sidecar.

## Gaps

- Nested unknown keys and the rating log ([#1503](https://github.com/Capsulsaurus/Capsule/issues/1503)).
- Album membership on MLS ([#1359](https://github.com/Capsulsaurus/Capsule/issues/1359)).
- The register order, the re-sign of a stale write, and a merged remove of an unobserved add have no issue yet.
