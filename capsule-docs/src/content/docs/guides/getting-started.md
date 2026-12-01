---
title: Getting Started
description: Where Capsule stands, and how to try it safely
audit: none
---

<!-- pre-release-only -->

:::caution[Not ready for your photos]
Capsule is closed for internal testing for the coming months. Nothing is released, stored formats may change
incompatibly until they are frozen, and recovery is not complete. Do not import anything you would mind losing, and do not run a server for
other people. This page changes when the testing ends.
:::

You can look around with throwaway data. Build from source ([](/development/local-development/)), then:

```sh
# An offline tour: seals, restores and verifies one generated image in a temporary directory.
cargo run -p capsule-cli -- demo

# A local library of copies. The first command that opens it sets its passphrase.
cargo run -p capsule-cli -- library init /tmp/capsule-try --name Try
cargo run -p capsule-cli -- import ./copies-of-photos --library /tmp/capsule-try
cargo run -p capsule-cli -- library list --library /tmp/capsule-try
```

A library keeps your originals and their metadata **in plaintext on your own disk**, so that it stays readable without
Capsule ([](/design/filesystem/client/)). Encryption protects what leaves the device. Use your operating system's disk
encryption for the rest.

Next: the everyday commands ([](/guides/user-guide/)), every option ([](/reference/cli/)), or the design and what it
does not defend ([](/design/threat-model/)).
