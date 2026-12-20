# SU35 CLIENT Mobile

Native Android companion launcher for SU35 CLIENT.

## What it currently does
- Opens the installed Amethyst Android runtime for Minecraft Java.
- Exports and imports a SU35 touch-control preset through Amethyst's documented control-import activity.
- Provides shortcuts to Modrinth mod, shader and resource-pack catalogs.

## Runtime
Minecraft Java execution is provided by Amethyst (LGPL-3.0), not reimplemented in this companion app. Install Amethyst separately from its official project, sign in with your own Microsoft account there, then return to SU35 Mobile. Amethyst supplies the in-game rendering/input engine and touch surface.

## Build
Requires JDK 17, Android SDK 35 and Gradle 8.9.

```bash
cd mobile/android
gradle :app:assembleDebug
```

APK: `app/build/outputs/apk/debug/app-debug.apk`

## Notes
- The touch preset is written as an Amethyst V3.2 control-layout JSON (schema version 8).
- Import opens Amethyst's `ImportControlActivity`; the user confirms the preset name there.
- The companion app does not bundle Minecraft game files or authentication credentials.
