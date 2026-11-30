---
title: Clients
description: What every client does, and what each platform changes
audit: none
---

The CLI is the reference client. The apps share its logic through the SDK and differ only where a platform forces it.

<!-- map:start -->

## Client Standards

**Modules:** `capsule-cli/cache`, `capsule-cli/camera_discovery`, `capsule-cli/camera_import`, `capsule-cli/camera_pairing`, `capsule-cli/cli`, `capsule-cli/client_build_wiring_tests`, `capsule-cli/cull`, `capsule-cli/db`, `capsule-cli/demo`, `capsule-cli/docs`, `capsule-cli/edit`, `capsule-cli/escrow_tests`, `capsule-cli/federation`, `capsule-cli/federation_report_tests`, `capsule-cli/i18n`, `capsule-cli/import_report`, `capsule-cli/import_run`, `capsule-cli/library_info_tests`, `capsule-cli/oidc`, `capsule-cli/oidc_login_tests`, `capsule-cli/peer`, `capsule-cli/peering_state`, `capsule-cli/reannounce`, `capsule-cli/remote`, `capsule-cli/repair`, `capsule-cli/restore`, `capsule-cli/server_info_tests`, `capsule-cli/session`, `capsule-cli/share`, `capsule-cli/show`, `capsule-cli/status`, `capsule-cli/stdin_secret_tests`, `capsule-cli/syncstore`, `capsule-cli/tui`, `capsule-cli/utils`, `capsule-cli/verify`

| Page                                      | Owns                                        |
| ----------------------------------------- | ------------------------------------------- |
| [](/design/clients/)                      | Client validation duties; Sandboxed decoder |
| [](/design/apps/shared/ui-inventory/)     | UI elements                                 |
| [](/design/apps/shared/inspection-tools/) | Image inspection tools                      |
| [](/design/apps/shared/client-floor/)     | Client OS floors                            |
| [](/development/visual-language/)         | Brand and docs-site presentation            |

## Platforms

| Page                                           | Owns                |
| ---------------------------------------------- | ------------------- |
| [](/design/platform-integrations/)             | OS integrations     |
| [](/design/apps/platform/background-transfer/) | Background transfer |
| [](/design/apps/platform/push-relay/)          | Push relay          |

<!-- map:end -->
