---
paths:
  - "capsule-server/**"
---

# capsule-server

## Rules

- The public server surface is Kynos REST with an **OpenAPI 3.2** contract, pinned with `openapi_as(SpecVersion::V3_2)`. Do not reintroduce Salvo, GraphQL or gRPC, and never emit or commit a 3.1 or 3.0 contract.
- Blob storage and the [transfer protocol](../../capsule-docs/src/content/docs/design/transfer/index.md) are Capsule-owned behind narrow ports. Do not add `object_store` or generic CAS or transfer crates.
- Authentication state and upload-session state are separate ports whose adapters are PostgreSQL and in-memory (ADR-0015). PostgreSQL backs every durable and expiring port; each expiring port keeps its own table with per-row expiry. Do not introduce a generic TTL or CAS abstraction, and do not reintroduce Valkey or another side store.
- Errors carry a stable `code` from `capsule_i18n::error_codes`; the error-code contract is in [i18n.md](i18n.md).
- `capsule-server/openapi.json` is generated: regenerate with `mise run openapi-kynos`, never edit by hand (`openapi-check-kynos` fails on drift). The federation pull client in `build.rs` follows the Spargen rule in [capsule-sdk.md](capsule-sdk.md).

## Docs

Follow:

- The pages `mise run docs-for -- <changed files>` prints. It reads each page's `governs` list, so nothing here repeats it.
- [API practices](../../capsule-docs/src/content/docs/development/api-practices.md) — layering and store conventions, everywhere in the crate.
- [Threat model — Validation](../../capsule-docs/src/content/docs/design/threat-model/validation.md) — the server's refuse-by-default checklist.
- [Self-hosting — Container image](../../capsule-docs/src/content/docs/guides/self-hosting.md#container-image) — `health/` and the image.

Keep current:

- [API surfaces](../../capsule-docs/src/content/docs/design/api-surfaces.md) — its surface ↔ reference page ↔ owner-doc table, when a surface or its owner changes (`check-docs-truth` runs the endpoint census against `openapi.json`; exemptions live in `capsule-docs/endpoint-census-allowlist.txt`).
- [`openapi/contract.md`](../../capsule-server/src/openapi/contract.md) — the contract every operation shares, emitted as the document's description; a test fails when a route skips the protocol gate without being listed there.
- `capsule-server/openapi.json` (`mise run openapi-kynos`) and the hand-written [API reference overview](../../capsule-docs/src/content/docs/reference/api.md).
- The module list in the [crate docs](../../capsule-server/src/lib.rs) — a new or renamed top-level module.
- [Self-hosting guide](../../capsule-docs/src/content/docs/guides/self-hosting.md) — any change to `config`, `cli.rs`, `health/`, `client_addr`, `Containerfile`, `compose.yaml`, `.env.example`, `deploy/` or the migration procedure. `mise run test-image` proves what it says of the image.
- [Troubleshooting](../../capsule-docs/src/content/docs/guides/troubleshooting.md) — the startup refusals, logging (`RUST_LOG`, `LOG_FORMAT`) and the `scrub`/`rebuild` commands it names.
