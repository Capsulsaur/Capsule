---
title: Client Floor
description: The OS versions each client supports, the degraded modes, and why no hardware minimum is set before v1 is stable
maturity: tentative
audit: none
---

A client supports an OS version. **No minimum hardware is set.** Once v1 is stable, the lowest hardware on which every v1 function works is measured, and that becomes the floor. Until then no page, store listing or gate states one.

| Question       | Answer                                                                                                                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where it lives | `capsule-swift/Project.swift` and `capsule-android/build.gradle.kts`                                                                                                                                |
| Public surface | The OS floors and the degraded modes                                                                                                                                                                |
| Defers to      | Responsiveness [](/design/clients/#responsiveness), numeric targets [](/development/performance/#scale-targets), model tiers [](/design/ai/#feature-map), server hardware [](/guides/self-hosting/) |
| Validated by   | [](#testing)                                                                                                                                                                                        |

## Supported Floor

_Set_ floors are in the tree.

| Platform    | OS floor                           | Build                                                       |
| ----------- | ---------------------------------- | ----------------------------------------------------------- |
| CLI         | The published archive targets      | x86-64 and arm64, an Intel Mac archive included             |
| macOS       | 26.0 (_set_)                       | Apple silicon only                                          |
| iOS, iPadOS | 26.0 (_set_)                       | Whatever runs that OS                                       |
| Android     | API 26, Android 8.0 (_set_)        | Ships arm64 only; x86-64 stays for emulator tests (Planned) |
| Web         | Current and previous major browser | WebAssembly                                                 |
| tvOS        | 26.0 (no target in the tree)       | Whatever runs that OS                                       |

- **F1.** macOS 26 still runs on four Intel models ([Apple](https://support.apple.com/en-us/122867)). The app does not support them.
- **F2.** Android 8 to 11 has no platform AVIF decoder ([Android Developers](https://developer.android.com/media/platform/supported-formats)), so thumbnails are also made as WebP.
- **F3.** Native Android libraries are tested at 4 KB and 16 KB pages; Google Play requires 16 KB support on 64-bit devices for apps targeting API 35 and later ([Android Developers](https://developer.android.com/guide/practices/page-sizes)).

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

A mode is chosen from what the device reports at that moment, never from its model name.

## Testing

| Layer       | What                                                                                | Where                           |
| ----------- | ----------------------------------------------------------------------------------- | ------------------------------- |
| Unit        | Every trigger selects its mode, from injected memory, space, heat and decoder facts | Core and client suites          |
| Smoke       | A memory-capped process imports and restores the largest fixture                    | CI                              |
| Emulator    | API 26 and current API; 4 KB and 16 KB pages; smallest screen with the largest text | CI, layout and correctness only |
| Measurement | Whatever real device is at hand; every result names the device, OS and build        | Manual, gates nothing           |

- **T1.** No test needs a particular device, and none is owed before v1 is stable.
- **T2.** Emulators never supply a performance number. A device that was not measured is reported as not measured.

## Known Gaps

- The FFI build encodes thumbnails as AVIF alone and WebP is not enabled ([](/design/thumbnails/#thumbnail-and-preview-formats)), so F2 does not hold today.
- `mise-tasks/build-android` still builds `armeabi-v7a` and `x86`, and ships `x86_64`.
- The Android client reads whether the device is low-RAM and only chooses Argon2id parameters from it; no degraded mode follows.

## Open Decisions

- The measured hardware floor, and any device tiers, after v1 is stable.
