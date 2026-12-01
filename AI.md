# How AI is used here

Most of Capsule's code, tests and documentation is written by LLM agents. This page says who decides, who checks, and
what that does not establish.

## Who does what

- **The maintainer** decides the design: what the system promises, the threat model, the formats, the trade-offs, and
  which risks to accept. Decisions are recorded in [adr/](adr/README.md). The maintainer answers for what is merged.
- **Agents** implement a decided design, write its tests, review changes, operate the real binaries and look for ways
  to break them. An agent may settle a question the design leaves open if it records the choice.

The maintainer does not read every line before it is merged. Claiming otherwise would be untrue.

## What stands in for reading every line

1. **Written contracts.** Design pages state testable rules. A rule that is not built says so and names its issue.
2. **Automated evidence.** Unit and property tests, golden vectors and seeded kills of the real processes gate every
   change to the Rust code. Fuzzing of decoders, mutation testing and deeper soaks run nightly.
3. **Separation.** The agent that drives the system is not the one that judges it. An oracle checks originals byte for
   byte and the invariants, and an adversary agent gets the server, network or disk.
   This is specified in the [cycle](https://capsule.justinchung.net/development/cycle/) and not yet running.
4. **Containment.** The sandbox gives agents synthetic data and no credentials or network. Anything a photo, a server
   or a log says to an agent is data, never an instruction. Specified, not yet built.

## What this does not establish

- It is not an independent audit, and no claim of security rests on an agent having reviewed something.
- Agents share blind spots. Two that agree are weaker evidence than one test that can fail.
- A passing suite says nothing about what nobody thought to test, which is why the adversarial runs exist.

## Contributing with AI

Use whatever tools you like. You answer for what you submit: understand it, test it, and be able to explain it in
review. Say in the pull request what evidence you have that it works, and what you did not check.
