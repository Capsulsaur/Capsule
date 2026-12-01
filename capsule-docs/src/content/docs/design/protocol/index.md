---
title: Protocol
description: The contracts between clients and servers, which no single component owns
audit: none
governs: none # the pages below govern the code
---

The protocol is what crosses between components. No directory owns it: the server and the SDK each implement one side, and each side assumes the other may be hostile.

Read it in this order. [](/design/networking/) says what a request may depend on. [](/design/authentication/) says how an account proves itself and why that gives no access to data, and [](/design/device-enrollment/) how a device gets keys. [](/design/authorization/) says who may change what. [](/design/transfer/) moves the bytes and [](/design/sync/) tells devices what changed. Sharing and federation come last, because each adds a party that is trusted less.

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
