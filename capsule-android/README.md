# capsule-android

The Android application: a Jetpack Compose app over the shared
`capsule-core-kotlin` library, which links `capsule-core` through the `capsule_sdk` uniffi
bindings.

Gradle wires it as `:android` (`settings.gradle.kts`), and it declares
`implementation(projects.core)` so the shared library is already on its compile path.

## Current state

The list and detail screens are still the Kotlin Multiplatform starter template
(`data/MuseumObject.kt`, `screens/ListViewModel.kt`, `screens/DetailViewModel.kt`), over a
repository that returns no objects. Everything else is Capsule's own:

- `workspace/`: opening a library, the keystore-sealed unlock secret, sign-in and sessions.
- `screens/culling/`, `screens/labels/`, `screens/transfer/`: a port each, with an adapter over
  the `capsule_sdk` uniffi bindings (`Ffi*Port.kt`) and an in-memory or mock one beside it.
- `alerts/`: the alert policy over the bindings, and Android's alarms and notifications.

The client contract this app must satisfy is [Clients](../capsule-docs/src/content/docs/design/clients.md);
the shared-core boundary is the [`capsule-core-ffi` crate docs](../capsule-core-ffi/src/lib.rs).
Work items are tracked as GitHub issues; see the repo-root `ROADMAP.md`.

## Build

`:android` depends on `:core`, whose generated `uniffi/capsule_sdk/capsule_sdk.kt` renders
each `FfiError` variant as a Kotlin `Throwable` subclass. The variants carry their English
text in a field named `detail`, never `message`, because a `message` field would clash with
`Throwable.message` and fail `:core:compileDebugKotlin`.
`.github/workflows/build-android.yml` runs the commands below on every change under
`capsule-android/**`.

Both need the Android SDK (`ANDROID_HOME` or `local.properties`) and a JDK in the supported
range for the pinned Gradle version — see the toolchain caveats in
[`capsule-core-kotlin/README.md`](../capsule-core-kotlin/README.md), which apply to the
whole Gradle build.

```sh
mise run build-kotlin     # repo-wide Kotlin build
mise run check-kotlin     # ktlint + detekt
```
