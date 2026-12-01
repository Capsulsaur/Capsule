# capsule-server

The Capsule server: one [Kynos](https://github.com/getkono/kynos) REST application over PostgreSQL and a blob directory.
It stores ciphertext and decodes no media.

```bash
mise run serve-memory                      # a throwaway server to point a client at
cargo run -p capsule-server -- --help      # the operator commands
cargo nextest run -p capsule-server        # the tests; the PostgreSQL ones say when they are skipped
mise run test-rust-containers              # the PostgreSQL tier and the backup drill
```

- **Contract.** `openapi.json` is emitted from the router's own types (`mise run openapi-kynos`) and checked in CI. The SDK
  generates its client from it. What every operation shares is in [`contract.md`](src/openapi/contract.md).
- **Ports.** Every store is a port with an in-memory adapter and a PostgreSQL one that pass the same cases. `--memory`
  selects the first and keeps nothing across a restart.
- **Configuration** comes from flags and the environment, and every fault is reported at once. `src/config.rs` is the full
  list.
- **Streams.** Logs go to stderr. `serve` prints one `listening on <url>` line on stdout.

Running one: the [self-hosting guide](../capsule-docs/src/content/docs/guides/self-hosting.md). Capsule is not ready for
real data.
