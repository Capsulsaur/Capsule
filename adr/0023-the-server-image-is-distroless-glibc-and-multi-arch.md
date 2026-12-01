# ADR-0023 — The server image is distroless glibc, multi-arch, non-root and read-only

- **Status:** accepted
- **Date:** 2026-11-20
- **Supersedes:** —
- **Superseded by:** —
- **Contract:** [Self Hosting — Container image](../capsule-docs/src/content/docs/guides/self-hosting.md#container-image)
- **Issues:** #1246, #1214

## Context

Deployments are containerized (Podman or Kubernetes). What the image has to hold follows from the
server:

- The binaries link glibc and `libgcc_s` (Rust's unwinder; panics unwind) and nothing else.
- The server uses the system allocator. The allocator policy keeps it until a measured A/B shows a
  win ([performance — Allocator](../capsule-docs/src/content/docs/development/performance.md#allocator)).
- It never terminates TLS. The TLS it speaks outward (OpenID Connect providers, federated peers,
  PostgreSQL) is rustls with roots compiled in, so it needs no TLS library and no certificate store.
- It looks up no time zone, has no home directory, and writes only under `BLOB_ROOT`.
- One `serve` process owns a blob root, because upload claims are in-process
  ([upload](../capsule-docs/src/content/docs/design/transfer/upload.md)).

## Decision

The server ships as one OCI image on **the smallest distroless glibc image without OpenSSL, on the
newest Debian release distroless builds**, pinned by digest, plus `libgcc_s` copied from a builder of
the same release. This record names no release, version or digest: those live in
`capsule-server/Containerfile`, and moving them does not touch the decision. The image holds
`capsule-server` and `capsule-server-migration` from one build, for `linux/amd64` and `linux/arm64`,
each built natively. It runs as a non-root user with a read-only root filesystem, no capabilities,
and the blob directory as its only writable volume. The server answers unversioned `/livez` and
`/readyz` and has a `healthcheck` subcommand, because the image has no shell or HTTP client. Secrets
are environment variables, with no file form. One replica serves a blob root, updated by
stop-then-start.

Compared:

- **distroless `cc`.** The same image with OpenSSL and libstdc++, which nothing loads and which
  would have to be patched anyway.
- **scratch with glibc copied in.** Drops the base's CA bundle and time-zone data, which are inert,
  and with them the package record: scanners could no longer see the glibc version, and no
  Dependabot update would carry its fixes.
- **scratch with a static musl binary.** The smallest image, but musl's allocator is markedly
  slower than glibc's under a multi-threaded Tokio runtime, so it would force a replacement
  allocator before any measurement, which the allocator policy forbids. It also adds a second Linux
  target to build and test beside the released glibc one.
- **Alpine.** musl as above, plus a shell and a package manager the server never uses.
- **debian-slim.** glibc, but with a shell, apt and a full userland: a larger attack surface and a
  steady stream of scanner findings for packages the server never loads.
- **`_FILE` variants of the secrets.** A second way to set each one, for platforms that can all set
  the variable from a secret store.
- **A native binary only.** Remains supported (the release tarball, under systemd), but leaves every
  operator to assemble the user, read-only filesystem, migration ordering and health checks
  themselves. The image is the reference deployment; the native binary follows the same shape.

## Consequences

- `mise run test-image` fails a binary that loads a library the base does not promise, and an image
  that holds a shell, OpenSSL or libstdc++. CI runs it, and the release runs it on each digest before
  a tag names it.
- arm64 is built on a native runner rather than under QEMU, which is slow enough to dominate a
  release.
- The builder and the base are of one Debian release, so the binary never needs a newer glibc than
  the image holds. Distroless stops updating a release's images some time after Debian's next one;
  Dependabot moves digests within a release and cannot move between them, so that edit is manual.
- A secret is visible to whoever can inspect the container or read the process's environment.
- Debugging in the running container has no shell. Operators attach an ephemeral debug container
  (`kubectl debug`, `podman run --pid=container:…`) instead.
- A rolling update is unsupported until multi-replica uploads are decided.
- The health routes are part of the server's surface, in its OpenAPI document and exempt from
  protocol-version negotiation.
- There is no floating tag above `X.Y`, so an unattended pull never crosses a migration.
