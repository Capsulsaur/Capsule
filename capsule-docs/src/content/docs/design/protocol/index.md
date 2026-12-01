---
title: Protocol
description: The contracts between clients and servers, which no single component owns
audit:
  commit: 5194a541fff70a6e70a614f23b2770cddba31f5f
  date: 2026-12-01
  digest: sha256:308524407deafa4c64678e5a53f673c6a14da4f7b7d5a5b48f862cbd5868dbee
---

The protocol is what crosses between components. No directory owns it: the server and the SDK each implement one side.

<!-- map:start -->

## API & Networking

| Page                            | Owns                                             |
| ------------------------------- | ------------------------------------------------ |
| [](/design/api-surfaces/)       | API surface to transport map                     |
| [](/design/networking/)         | Connection and retry classes; Transport security |
| [](/development/api-practices/) | Overview                                         |

## Identity

| Page                                              | Owns                                |
| ------------------------------------------------- | ----------------------------------- |
| [](/design/authentication/)                       | Tokens; Identity binding; Auth flow |
| [](/design/device-enrollment/)                    | Device enrollment                   |
| [](/design/protocol/identity/sponsored-accounts/) | Sponsored account provisioning      |

## Transfer & Sync

| Page                                         | Owns                                      |
| -------------------------------------------- | ----------------------------------------- |
| [](/design/transfer/)                        | Transfer failure model                    |
| [](/design/transfer/upload/)                 | Upload protocol                           |
| [](/design/transfer/download/)               | Download; Transfer scheduler              |
| [](/design/transfer/durability/)             | Storage durability; Verify-before-destroy |
| [](/design/protocol/transfer/image-latency/) | Image latency budget                      |
| [](/design/sync/)                            | Sync feed; Auto-sync                      |

## Sharing

| Page                     | Owns                      |
| ------------------------ | ------------------------- |
| [](/design/share-links/) | Share links               |
| [](/design/web-upload/)  | Upload links; Guest drops |

## Federation

| Page                    | Owns                                |
| ----------------------- | ----------------------------------- |
| [](/design/federation/) | Federation trust; Capability tokens |

<!-- map:end -->
