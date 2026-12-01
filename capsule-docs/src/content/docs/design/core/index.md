---
title: Core
description: "The stateless Rust every client shares: cryptography, metadata and media"
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:472af6dfe859b4c41a541ffbf26410f9133f96b92cc1c735565962176902d779
---

`capsule-core` is stateless and does no I/O of its own. Every client links it, and the server links it without its client features.

<!-- map:start -->

## Cryptography

| Page                                            | Owns                                                         |
| ----------------------------------------------- | ------------------------------------------------------------ |
| [](/design/cryptography/)                       | Overview                                                     |
| [](/design/cryptography/primitives/)            | Cryptographic primitives; Constructions; Version identifiers |
| [](/design/cryptography/keys/)                  | Key hierarchy; Device coordination                           |
| [](/design/cryptography/encryption/)            | Asset and metadata encryption                                |
| [](/design/cryptography/mls/)                   | MLS membership; Ciphersuite binding                          |
| [](/design/cryptography/provenance/)            | Provenance chains; Signed manifests                          |
| [](/design/core/crypto/streaming-encryption/)   | Streaming payloads                                           |
| [](/design/core/crypto/single-shot-encryption/) | Single-shot payloads                                         |
| [](/design/core/crypto/envelopes/)              | Key envelopes                                                |
| [](/design/core/crypto/signature-coverage/)     | Signature coverage                                           |
| [](/design/core/crypto/owner-group-key/)        | Owner group key                                              |
| [](/design/mls-resilience/)                     | MLS resilience                                               |

## Metadata

| Page                  | Owns                                            |
| --------------------- | ----------------------------------------------- |
| [](/design/metadata/) | CRDTs; Identifiers; Geolocation; Sidecar schema |

## Media

| Page                                          | Owns                                                  |
| --------------------------------------------- | ----------------------------------------------------- |
| [](/design/thumbnails/)                       | LQIP; Thumbnail and preview formats                   |
| [](/design/core/media/derivative-versions/)   | Derivative generator versions; Re-optimisation policy |
| [](/design/core/media/jxl-archival-research/) | Overview                                              |

## Intelligence & Alerts

| Page                       | Owns                                                                  |
| -------------------------- | --------------------------------------------------------------------- |
| [](/design/ai/)            | ML pipelines; Weight registry; Model identities; Embedding provenance |
| [](/design/notifications/) | Alerts; Delivery; Wake tier                                           |

<!-- map:end -->
