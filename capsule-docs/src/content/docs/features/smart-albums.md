---
title: Smart Albums
description: Albums defined by a query rather than a membership list
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:d93392efb295c9aa79ac0a697a7e2f6217557f62f97de0648348c464949a8a25
---

A **smart album** is a saved query. Its contents are whatever currently matches, so nothing is
copied and no membership is stored. The server holds only ciphertext, so every predicate is
evaluated **on your own device**.

## What a predicate can say

The grammar and merge rules are owned by [](/design/organization/#system--smart-albums-views).

## The kinds that depend on machine learning

Albums per person, trip, pet or scene are predicates over on-device model output
([](/design/ai/)). Core-tier model choice is bounded by the weakest supported device, so every device
organizes a library the same way.
