---
title: Getting Started
description: How to start using Capsule
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:4a475a8c928f1947caad5b4c062899f6ba8d293b481028183b77b82057a429e9
---

<!-- pre-release-only -->

Capsule is an end-to-end encrypted photo and media library. No release has been published yet, so
today you build from source ([](/development/local-development/)) and use the `capsule` command
line. With the CLI you can already:

- create a local encrypted library and import files into it, including a
  Google Photos export ([](/guides/google-photos-migration/));
- register and sign in to a server, push your library to it, and sync it back down;
- create and revoke share links.

You can run your own server ([](/guides/self-hosting/)). For a public instance, react to
[discussion #81](https://github.com/Capsulsaurus/Capsule/discussions/81).

Every command and option is in the CLI reference ([](/reference/cli/)).

Once a release is out, [](/downloads/) lists the prebuilt command line, server and apps for each
platform.
