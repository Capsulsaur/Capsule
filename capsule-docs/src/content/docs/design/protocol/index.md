---
title: Protocol
description: The contracts between clients and servers, which no single component owns
audit: none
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
