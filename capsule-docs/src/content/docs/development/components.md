---
title: Component Map
description: How the components of the Capsule monorepo depend on each other, from the shared Rust core out to each app and the server
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:9e526fc354c9f87851b01dee2a46f4871e10eec19b82315891922824b5604c8e
---

Capsule is one repository. A Rust core holds the logic every client shares, each app reaches it
through a binding for its platform, and the server is a separate Rust binary that speaks to clients
only over its REST contract ([](/design/api-surfaces/)).

## Dependencies

```mermaid title="Components and what each depends on; select one to open its index page"
flowchart TB
  swift[capsule-swift]:::client
  android[capsule-android]:::client
  cli[capsule-cli]:::client
  web[capsule-web]:::client
  ffi[capsule-core-ffi]:::accent
  kotlin[capsule-core-kotlin]:::accent
  wasm[capsule-wasm]:::accent
  sdk[capsule-sdk]
  library[capsule-library]
  core[capsule-core]
  i18n[capsule-i18n]
  ptpip[ptpip-rs]
  server[capsule-server]:::server
  pg[(Postgres)]:::store
  blobs[(Blob store)]:::store
  rawshift[Rawshift]:::external

  swift --> ffi
  android --> kotlin
  web --> wasm
  cli --> sdk
  ffi --> sdk
  kotlin --> sdk
  wasm --> core
  sdk --> library
  sdk --> i18n
  library --> core
  library --> ptpip
  core --> rawshift
  sdk -. REST .-> server
  server --> core
  server --> i18n
  server --> pg
  server --> blobs

  click swift "/design/apps/"
  click android "/design/apps/"
  click cli "/design/apps/"
  click web "/design/apps/"
  click sdk "/design/sdk/"
  click library "/design/library/"
  click ptpip "/design/library/"
  click core "/design/core/"
  click i18n "/design/i18n/"
  click server "/design/server/"
```

An arrow points from a component to what it depends on. A dependency already implied by a longer
path is not drawn (the CLI also links `capsule-library` directly, for example). A test compares the
arrows between crates with their manifests. The dotted arrow is the wire: the SDK's REST client is
generated from the OpenAPI document the server emits, and neither links the other. What crosses the
wire is [](/design/protocol/).

## Data Flow

```mermaid title="Plaintext stays on the client; the server holds ciphertext and a key-free index"
flowchart TB
  subgraph client [Native client]
    core[capsule-core<br/>plaintext, keys, media policy,<br/>sidecars, provenance]:::client
    rawshift[Rawshift<br/>media processing]:::external
    chromahash[Chromahash<br/>LQIP input]:::external
    sdk[Spargen SDK<br/>ciphertext REST]:::client
    core --> sdk
    rawshift --> core
    chromahash --> core
  end
  subgraph server [Kynos server]
    api[Auth and structural validation]:::server
    machines[Upload and sync<br/>state machines]:::server
    pg[(Postgres<br/>key-free index,<br/>sessions and counters)]:::store
    blobs[(Opaque blob store)]:::store
    api --> machines
    machines --> pg
    machines --> blobs
  end
  sdk -- ciphertext only --> api
```

Timeline, search, tag, face and memory queries run against the client's local SQLite catalog. The
server stores opaque ciphertext plus the minimum key-free index needed for authorization, ordering,
quota, lifecycle and retrieval.

## Components

| Component                                                                                        | Role                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`capsule-core`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-core)               | Stateless shared logic: keys and encryption, media policy, sidecars and provenance. It holds no state and does no I/O of its own.                                |
| [`capsule-library`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-library)         | A client's local state over the core: the SQLite catalog, the on-disk library and its lock, import scanning and backup file I/O.                                 |
| [`capsule-sdk`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-sdk)                 | The generated REST client wrapped in Capsule's workflows, and the app-facing uniffi namespace (`capsule_sdk`) through which the apps reach the library and core. |
| [`capsule-i18n`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-i18n)               | Runtime localization for the Rust surfaces, from the strings in the repository's `locales/`.                                                                     |
| [`ptpip-rs`](https://github.com/Capsulsaurus/Capsule/tree/master/ptpip-rs)                       | A pure-Rust PTP/IP initiator for importing straight from a camera ([](/design/import/camera-import/)).                                                           |
| [`capsule-core-ffi`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-core-ffi)       | The one static library an Apple app links, bundling the SDK's and library's uniffi surface.                                                                      |
| [`capsule-core-kotlin`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-core-kotlin) | The Android library over the SDK's shared object and its generated Kotlin bindings.                                                                              |
| [`capsule-core-swift`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-core-swift)   | A SwiftPM harness proving the Swift bindings work before the app links them.                                                                                     |
| [`capsule-wasm`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-wasm)               | The browser surface over the core: opening share links and sealing guest uploads client-side.                                                                    |
| [`capsule-swift`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-swift)             | The SwiftUI app for iPhone, iPad and Mac.                                                                                                                        |
| [`capsule-android`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-android)         | The Jetpack Compose app.                                                                                                                                         |
| [`capsule-web`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-web)                 | The web client: authenticated viewing, share links and guest upload.                                                                                             |
| [`capsule-cli`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-cli)                 | The `capsule` binary and the reference client: every user flow lands here first and is reachable as a `--json` subcommand.                                       |
| [`capsule-server`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-server)           | The Kynos REST/OpenAPI server, holding ciphertext and a key-free index ([](#data-flow)).                                                                         |
| [`capsule-e2e`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-e2e)                 | End-to-end cases over the real SDK, library and server, wired together the way they ship ([](/development/testing/)).                                            |
| [`capsule-docs`](https://github.com/Capsulsaurus/Capsule/tree/master/capsule-docs)               | This site, including the reference pages generated from the server's and SDK's surfaces.                                                                         |
| [`xtask`](https://github.com/Capsulsaurus/Capsule/tree/master/xtask)                             | Repository maintenance tasks.                                                                                                                                    |

Each app's platform contract is [](/design/clients/), and the rules for what may become a shared
library are under [](#dependency-boundaries).

## Dependency Boundaries

Kynos owns HTTP and the Tokio runtime, Spargen generates the client, Rawshift owns codecs and
metadata extraction, and Chromahash is called directly. Blob storage, resumable upload, provenance,
crypto, CRDTs, asset lifecycle and application-state ports stay in Capsule. Each pin carries its
rationale as a comment beside it in the declaring manifest.

Every crate comes from crates.io except Rawshift, which is pinned to a commit of its git `master`
(the root `Cargo.toml`, admitted by name in `deny.toml` `[sources]`) because its gamut codecs are
unreleased. Bump that pin as Rawshift moves, and return to a crates.io release once Rawshift is
stable.

No reusable infrastructure library is extracted until a stable product-neutral contract has at least
two real consumers.
