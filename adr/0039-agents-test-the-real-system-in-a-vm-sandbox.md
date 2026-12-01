# ADR-0039 — Agents test the real system in a sandbox of virtual machines

- **Status:** accepted
- **Date:** 2026-12-01
- **Supersedes:** —
- **Superseded by:** —
- **Contract:** [Sandbox](../capsule-docs/src/content/docs/development/sandbox.md)
- **Issues:** #1525

## Context

The end-to-end suites run the server in-process or as host processes. They cannot lose power, move a clock by ninety days,
corrupt a disk, shape a network, or put a hostile server between two real clients. The shipped binaries have no fault
hooks and no clock override, and adding them would put test code in the path under test. Agents that drive the system
also read data an adversary may have written.

## Decision

Testing runs in QEMU virtual machines on one Linux host, with no privilege beyond access to KVM, no network egress and
no credentials. Faults are injected from outside the binaries. The tool that controls it prints the one context file an
agent needs, so the file cannot drift from the tool. Drivers, adversaries and the oracle are separate roles.

## Consequences

- A guest is slower to boot than a container, so snapshots carry the cost.
- One machine is enough: 16 GiB of memory, 8 cores and 40 GB of disk is the ceiling.
- Roads not taken: containers share a clock and a kernel with the host; fault hooks in the binaries test a build nobody
  ships; a cloud fleet costs money per iteration and needs credentials inside the environment.
