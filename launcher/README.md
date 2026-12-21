# StickLauncher

StickLauncher is a Windows desktop Minecraft launcher and profile manager. It keeps each build's mods and configuration separate, searches Modrinth, and includes a small, safety-limited Windows app manager.

## Current status — v0.3.3

Implemented:
- Dark desktop interface with animated navigation.
- Local Minecraft profiles and independent build folders.
- Mojang's live version manifest for releases and snapshots.
- Vanilla and Fabric build selection; Fabric loader metadata is installed automatically at first launch.
- Minecraft launch through `minecraft-launcher-core` using a local/offline profile. This does not provide a Minecraft licence or online-mode authentication.
- Modrinth search filtered by selected Minecraft version and loader, download of compatible release files, per-build .jar enable/disable, and mod removal.
- Separate mod, shaderpack, resourcepack and config folders for every build.
- Windows startup manager and optional graceful closing of selected supported apps before Minecraft starts.
- App settings, profiles, builds, downloads, logs and backups stored outside the install directory.
- Windows installer build through GitHub Actions.

Not yet implemented:
- Microsoft and Ely.by account authentication.
- Forge and NeoForge installation. Current game launch supports Vanilla and Fabric only.
- Full compatibility analysis for arbitrary third-party mod files.

## Requirements

- Windows 10/11 x64
- Node.js 22 or newer for development
- Java runtime for Minecraft

## Run locally

```bash
npm install
npm start
```

## Build the Windows installer

```bash
npm install
npm run dist:win
```

The NSIS installer is written to `dist/StickLauncher-Setup-0.3.3.exe`. It installs per-user by default, offers an install-location picker, creates desktop and Start Menu shortcuts, and starts the app when Setup finishes.

## Existing user data

Existing SU-35 / StickClient user data is preserved. The launcher continues using the existing data directory so previously created builds, mods and settings are not lost during the rename.

## GitHub Actions

Pushing changes under `launcher/` to `main` triggers the Windows installer workflow. The workflow validates JavaScript syntax, builds the installer, and uploads the EXE as a workflow artifact.
