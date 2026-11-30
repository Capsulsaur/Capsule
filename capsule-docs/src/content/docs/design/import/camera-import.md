---
title: Import — Camera Import
description: Tethered and wireless in-camera import over PTP/IP
audit: none
---

- **G1.** The adapter is `capsule-library::import::camera`. Cameras expose storage over **PTP/IP** (ISO 15740), spoken through the in-house `ptpip-rs` crate.
- **G2.** Vendor extensions stay behind that crate: one is chosen from the camera's `DeviceInfo` and runs once after `OpenSession`, Sony first.
- **G3.** A camera no extension claims speaks standard PTP only.

## The Camera Is a Source Adapter

- **A1.** A camera is an import source adapter on the same contract as the filesystem scanner and the third-party importers ([](/design/import/pipeline/#third-party-importers)). It feeds [](/design/import/pipeline/#scan--extract), leaves planning, execution and upload ([](/design/transfer/upload/)) unchanged, and adds no pipeline stage and no server surface.
- **A2.** The adapter first copies every object into a client-local staging root, then hands that root to Scan & Extract exactly as a card reader's files would be, so the scanner's grouping (RAW+JPEG stacks) applies unchanged.
- **A3.** Staged objects keep the camera's file names under one directory per camera folder, and a name invalid on any supported platform is repaired rather than trusted.
- **A4.** Objects still arriving live outside the scanned tree.

## Contract

- **C1.** **Deterministic enumeration** by storage id, then object handle, then capture date, so the planner stays deterministic.
- **C2. Dedup by content, not source.** The planner's content-hash dedup prevents re-import; the adapter keeps no "seen" state.
- **C3. Integrity.** PTP/IP carries no checksum and TCP is transport-grade only. Every object is hashed on receipt, its staged bytes are read back and must re-hash to that digest, and a byte count other than the camera's declared size fails the object.
- **C4.** The staged file that matched is the one the planner hashes and the manifest ([](/design/cryptography/provenance/#asset-manifest)) commits to, so corruption fails at import, before signing.
- **C5.** **Resumable per object**, with partial-object transfer where the camera supports it.
- **C6.** A partial file is continued only for the same object (handle, folder, name, size and capture date), since PTP promises handles only within a session, and only from a prefix that was synced to disk and still hashes to the digest recorded then.
- **C7. Never fetched twice.** An object already staged is not fetched again.
- **C8.** "Already staged" means the identity recorded beside the staged file (folder, name, size and capture date) is this object's, so a different object reusing a staged path (a reformatted card restarts its file counter) is received beside it and never overwrites it.
- **C9. Nothing dropped silently.** An object the camera refuses or whose record cannot be read, and a storage the camera will not list (an empty or unavailable card slot), are reported and the run continues.
- **C10.** A lost connection or a failing local disk ends the run and keeps what was staged for the next one.
- **C11. Read-only.** The adapter never mutates camera storage.
- **C12.** Any future delete-after-import MUST pass the verify-before-destroy gate ([](/design/transfer/durability/#verify-before-destroy)).
- **C13.** **Discovery** via mDNS (`_ptp._tcp`) or manual IP; pairing state is client-local config.

## Pairing and the Session

- **P1. Initiator identity.** A client presents one initiator GUID and name to every camera, created on first use and persisted in client-local config, never in a library. A paired camera remembers the GUID, so it is stable across runs and renaming keeps it.
- **P2.** The GUID is random (UUIDv4), since every camera the client meets sees it.
- **P3.** An unreadable identity file is an error, never silently replaced.
- **P4. Event channel.** The session's event channel is serviced for as long as the session is open, on its own reader beside the command channel.
- **P5.** Every keep-alive probe is answered, so a camera does not drop a client busy in a long transfer, and every event is logged.
- **P6.** A failing event channel ends only its reader, never the import.
- **P7. Staging location.** The staging root lives under the library, one per camera (named from its manufacturer, model and serial number), so an interrupted run resumes only that camera's partial objects.
- **P8.** Staged objects are kept after the import, which lets the next run skip every object it already holds.

## Discovery

- **D1.** A camera that offers PTP/IP on the network advertises it through DNS-SD as `_ptp._tcp` (port 15740 when it follows the standard). A client browses that type for a **bounded window** and offers what answered.
- **D2.** A client never waits on the network open-ended, and an empty window is an answer, not a failure.
- **D3. What is offered.** Each answering service instance once, by its instance name, with its host, one address and its port. An IPv4 address is preferred, then a routable IPv6 one.
- **D4.** An instance withdrawn inside the window, or with only a link-local IPv6 address or none at all, is not offered.
- **D5.** A camera is offered at a plain address, the one a person passes back as the import's address, which carries no interface scope.
- **D6. Deterministic order.** By instance name, then address, so the same network answers the same list.
- **D7. Choosing implicitly.** An import given no address takes the one camera the window found. None, or several, refuses the run and names what answered, so the person picks one by address.
- **D8.** Discovery never guesses between two cameras.
- **D9. Seam.** Browsing sits behind a narrow seam the tests script, so the window, the withdrawal and the choice are proved without the real network.

## The CLI Flow

- **F1.** The CLI is the reference client:
  - **F1.1.** `capsule camera discover` browses `_ptp._tcp` for a window (`--timeout SECONDS`, 3 by default, at most 60) and lists each camera's name, host, address and port. `--json` prints them as one document.
  - **F1.2.** `capsule camera import --address HOST[:PORT] --library PATH` connects (port 15740 by default); without `--address` it takes the one camera discovery finds, as above. It receives into the library's staging root, reports every object and storage the camera would not hand over, then plans and executes the staged tree through the same import path `capsule import` runs. `--json` prints one document holding the camera, the discovery answer it was chosen from (`null` when an address was given), the identity presented, the receive tally with each failure, the import report and the event-channel tally.
  - **F1.3.** `capsule camera identity` shows the identity, creating it on first use, and `--name` renames it.
