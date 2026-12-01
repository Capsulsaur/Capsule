---
title: Core
description: "The stateless Rust every client shares: cryptography, metadata and media"
audit: none
governs:
  - capsule-core/src/lib.rs
  - capsule-core/Cargo.toml
  - capsule-core/src/ambient.rs
  - capsule-core/src/ambient/**
  - capsule-core/src/constants.rs
---

`capsule-core` is the code that every client shares and that decides what is valid: cryptography, metadata and media. It opens no file, socket or database. Two things keep it from being a pure function: it draws randomness from the operating system, and an MLS group it holds changes as it processes commits. Persisting that state is the caller's work.

Every client links it. The server links it without the MLS and media features, and uses its key-free checks, so that client and server cannot disagree about what a valid object is. The browser build links it without MLS, because the MLS provider does not target it.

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
