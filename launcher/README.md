# SU35 CLIENT

SU35 CLIENT is a Windows desktop companion for managing local Minecraft profiles and `.jar` mods. The first release focuses on the dark interface, consistent spring-style interaction states, persistent settings, and safe profile-folder management.

## Current status — v0.1.0

Implemented:
- Dark desktop UI with animated screen transitions and one shared hover/press motion system.
- Home, Builds, Mods, Settings, and Profile screens.
- Local profile name and settings persisted in the Windows user profile.
- Create, copy, rename, select, and delete local build profiles (deletion requires confirmation).
- Scan the selected profile's `mods` directory and enable/disable `.jar` files by renaming them to `.jar.disabled`.
- Choose and open the Minecraft game directory.
- PLAY handoff to the installed official Minecraft Launcher, or opening the official download page if it is not installed.
- Windows NSIS installer workflow with desktop and Start Menu shortcuts.

Not yet implemented:
- Microsoft OAuth login inside SU35.
- Direct authenticated game process launch, Fabric/Forge installation, downloading game assets/libraries, and mod compatibility verification.
- Automatic self-updater and tray mode.

The app deliberately does not collect Microsoft passwords or fabricate a successful game-launch state. Complete Microsoft sign-in and start the selected game installation in the official Minecraft Launcher.

## Requirements
- Windows 10/11 x64
- Node.js 22 or newer for development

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

The NSIS installer is written to `dist/`. It installs per-user by default, offers an install-location picker, and creates desktop/Start Menu shortcuts.

## Local data

- Settings: Electron `userData/settings.json`
- Build folders: `%APPDATA%/SU35 Client/instances/<build-id>/`
- Each build has its own `mods/` and `config/` directories.

## GitHub Actions

Pushing launcher changes to `main` triggers **Build SU35 CLIENT (Windows)**. The workflow builds a Windows installer and uploads it as an Actions artifact. You can also start it manually from the Actions page.
