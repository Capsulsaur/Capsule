---
title: Client Floor
description: The weakest device each client supports, what each device tier must run well, the degraded modes and how both are tested
maturity: tentative
audit: none
---

The floor is the weakest device on which every v1 function works. Below it nothing is promised.

| Question       | Answer                                                                                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where it lives | OS floors: `capsule-swift/Project.swift` and `capsule-android/build.gradle.kts`. Device floors: this page                                                                                           |
| Public surface | The tiers and the degraded modes                                                                                                                                                                    |
| Defers to      | Responsiveness [](/design/clients/#responsiveness), numeric targets [](/development/performance/#scale-targets), model tiers [](/design/ai/#feature-map), server hardware [](/guides/self-hosting/) |
| Validated by   | [](#testing)                                                                                                                                                                                        |

## Supported Floor

OS floors marked _set_ are in the tree. Everything else is proposed.

| Platform | OS                                 | Bench device                                         | RAM               | CPU and GPU              | Storage                     | Screen            |
| -------- | ---------------------------------- | ---------------------------------------------------- | ----------------- | ------------------------ | --------------------------- | ----------------- |
| CLI      | The published archive targets      | 2-core x86-64 and arm64 hosts                        | 2 GB              | 64-bit, no GPU           | Library size plus 4 GB free | 80×24 terminal    |
| macOS    | 26.0 (_set_)                       | MacBook Air (M1, 2020)                               | 8 GB              | Apple silicon            | 128 GB device, 8 GB free    | 227 ppi           |
| iOS      | 26.0 (_set_)                       | iPhone 11, and iPhone SE (2nd generation) for layout | As bench device   | A13 Bionic               | 64 GB device, 4 GB free     | 326 ppi, 1792×828 |
| iPadOS   | 26.0 (_set_)                       | iPad (8th generation)                                | As bench device   | As bench device          | 4 GB free                   | As bench device   |
| Android  | API 26, Android 8.0 (_set_)        | A 3 GB, API 26, arm64 phone with an HD screen        | 3 GB, not low-RAM | arm64-v8a, OpenGL ES 3.0 | 4 GB free                   | 720 px, `xhdpi`   |
| Web      | Current and previous major browser | The iOS and Android bench devices                    | As bench device   | WebAssembly              | None kept                   | 360 CSS px wide   |
| tvOS     | 26.0 (no target in the tree)       | Apple TV 4K (2nd generation)                         | As bench device   | As bench device          | 2 GB free                   | 1920×1080         |

| Reasoning                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| iOS 26 runs on iPhone 11 and later and on iPhone SE (2nd generation) ([Apple](https://support.apple.com/guide/iphone/iphone-models-compatible-with-ios-26-iphe3fa5df43/26/ios/26)). iPhone 11 is an A13 with 64 GB and 1792×828 at 326 ppi ([Apple](https://support.apple.com/en-us/111865)).             |
| iPadOS 26 runs on iPad (8th generation) and later ([Apple](https://support.apple.com/guide/ipad/ipad-models-compatible-with-ipados-26-ipad213a25b2/26/ipados/26)).                                                                                                                                        |
| macOS 26 still runs on four Intel models ([Apple](https://support.apple.com/en-us/122867)). The M1 MacBook Air has 8 GB, 128 GB and 227 ppi ([Apple](https://support.apple.com/en-us/111883)). Apple silicon alone is proposed because the app has no Intel bench.                                        |
| Apple publishes no iPhone or iPad RAM figure, so the bench records what the device reports.                                                                                                                                                                                                               |
| Android allows 64-bit handhelds from 816 MB of memory, and a device below 1 GB is low-RAM ([Android 16 CDD](https://source.android.com/docs/compatibility/16/android-16-cdd)). 3 GB is proposed as the least that holds the peak target of [](/development/performance/#scale-targets) beside the system. |
| Devices of 2 to under 4 GB are strongly recommended to run a 32-bit userspace only (same CDD), so an arm64-only floor drops some of them. The build still makes `armeabi-v7a` and `x86` libraries.                                                                                                        |
| Google Play requires 16 KB page support on 64-bit devices for apps targeting API 35 and later ([Android Developers](https://developer.android.com/guide/practices/page-sizes)). Native libraries are tested at both page sizes.                                                                           |

## Tiers

A tier is measured, never inferred from a model name.

| Tier     | Test                                                                                                                                                                   | Bench                              |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Floor    | The table above                                                                                                                                                        | One device per row                 |
| Standard | 6 GB phone or tablet, 8 GB Mac with at least 100 GB free                                                                                                               | The parity phone, and the M1 bench |
| High     | 8 GB phone or tablet, 16 GB Mac; Android media performance class 33 or later ([Android Developers](https://developer.android.com/topic/performance/performance-class)) | One per platform                   |

| Function                              | Floor                                     | Standard                          | High                |
| ------------------------------------- | ----------------------------------------- | --------------------------------- | ------------------- |
| Import, seal, upload, verify, restore | Full, one asset at a time                 | Full, parallel                    | Full, parallel      |
| Originals of any size                 | Full: streaming, bounded memory           | Full                              | Full                |
| Timeline, 100,000 assets              | Meets [](/design/clients/#responsiveness) | Meets it                          | Meets it            |
| Timeline, 1,000,000 assets            | Works; smoothness to measure              | Meets scale targets               | Meets scale targets |
| Lexical search                        | Full; latency to measure                  | Meets [](/design/search/#budgets) | Meets it            |
| Culling                               | Full, next and previous asset prefetched  | Full                              | Full                |
| Inspection                            | Full, one tool at a time                  | Full                              | Full                |
| Compare                               | 2 panes, preview rung                     | 2 panes, original                 | 4 panes, original   |
| RAW open                              | Embedded preview first                    | Meets scale targets               | Meets scale targets |
| Core-tier models                      | Off until asked; work while charging      | Opt-in                            | Opt-in              |
| Large-tier models                     | Not offered                               | Not offered                       | Opt-in              |

## Degraded Modes

A degraded mode lowers speed or rendering. It never drops a check, skips custody or changes stored bytes.

| Trigger                          | Mode                                                                                                        | Shown as                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Memory warning or trim           | Drop decoded frames, then thumbnails; one decode at a time                                                  | Nothing                                         |
| Pixel budget exceeded            | Show the best smaller rung                                                                                  | "Too large to show at full size on this device" |
| No decoder for a rung            | Next rung of [](/design/transfer/download/#render-ladder)                                                   | The rung's name                                 |
| Low space                        | Stop before the next asset; offer verified release ([](/design/transfer/durability/#verify-before-destroy)) | Bytes needed and free                           |
| Thermal or low power             | Plan rules of [](/design/networking/#path-snapshot)                                                         | The hold reason                                 |
| Low-RAM Android                  | No inspection, no compare, no models, two-column grid                                                       | A device notice in Settings                     |
| Weak GPU or reduced transparency | Opaque surfaces, no blur                                                                                    | Nothing                                         |
| Below the OS floor               | Not installable                                                                                             | Store or installer text                         |

## Testing

| Layer     | What                                                                                           | Where                           |
| --------- | ---------------------------------------------------------------------------------------------- | ------------------------------- |
| Unit      | Every trigger selects its mode, from injected memory, space, heat and decoder facts            | Core and client suites          |
| Smoke     | A memory-capped process imports and restores the largest fixture                               | CI                              |
| Emulator  | API 26 and current API; 4 KB and 16 KB pages; smallest screen with the largest text            | CI, layout and correctness only |
| Bench     | The harness of [](/design/clients/#responsiveness) on each Floor row, with a recorded baseline | Self-hosted runners             |
| Endurance | Import 10,000 assets on a Floor device: no kill, no loss, peak memory and heat recorded        | Manual, per release             |

Emulators never supply a performance number. A device without a baseline is reported as not measured.

## Known Gaps

- No Floor device has a baseline.
- Android decodes AVIF from Android 12 ([Android Developers](https://developer.android.com/media/platform/supported-formats)), the FFI build encodes thumbnails as AVIF alone, and WebP is not enabled ([](/design/thumbnails/#thumbnail-and-preview-formats)). API 26 to 30 therefore has no platform decoder for a Capsule thumbnail.
- Low-RAM and media-performance-class facts are not read by the Android client.

## Open Decisions

- Keep API 26 and enable WebP, bundle an AV1 decoder, or raise the Android floor to API 31.
- Ship the macOS app for Apple silicon only, while the CLI keeps its Intel archive.
- Drop 32-bit and x86 Android libraries.
- Whether the parity phone is Floor or Standard.
