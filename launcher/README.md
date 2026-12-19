# SU35 CLIENT

SU35 CLIENT is a Windows desktop companion for managing local Minecraft profiles and `.jar` mods. The desktop installer is an NSIS Setup with a branded app icon, a desktop shortcut, a Start Menu shortcut, and a selectable per-user install location.

## Current status — v0.1.1

Implemented:
- Dark desktop UI with animated screen transitions and one shared hover/press motion system.
- Home, Builds, Mods, Settings, and Profile screens.
- Local profile name and settings persisted outside the install directory.
- Create, copy, rename, select, and delete local build profiles (deletion requires confirmation).
- Each build has its own `mods/` and `config/` folder.
- Scan the selected profile's `mods` directory and enable/disable `.jar` files by renaming them to `.jar.disabled`.
- Open the data root, all build folders, the current build folder, the current mods folder, backups, downloads, and logs from Settings.
- One-time migration of settings from the previous Electron user-data location.
- PLAY handoff to the installed official Minecraft Launcher, or opening the official download page if it is not installed.
- NSIS Setup with a forced desktop shortcut and Start Menu shortcut. Uninstaller removes shortcuts but preserves user data.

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

The NSIS installer is written to `dist/`. It installs per-user by default (under the current Windows user's Local AppData), offers an install-location picker, creates desktop and Start Menu shortcuts, and starts the app when Setup finishes.

## Where files are stored

**Program files (installed by Setup):**
- Default per-user location: `%LOCALAPPDATA%\\Programs\\SU35 CLIENT\\`
- The Setup lets the user choose a different installation location.
- App files and the executable live here. Do not put mods in this folder because an app update or reinstall may replace program files.

**Persistent user data (not removed by uninstall):**
- Root: `%APPDATA%\\SU35 Client\\`
- Settings/profile: `%APPDATA%\\SU35 Client\\settings.json`
- Builds: `%APPDATA%\\SU35 Client\\instances\\<build-id>\\`
- Mods for each build: `%APPDATA%\\SU35 Client\\instances\\<build-id>\\mods\\`
- Per-build config: `%APPDATA%\\SU35 Client\\instances\\<build-id>\\config\\`
- Backups, downloads, and logs: matching `backups\\`, `downloads\\`, and `logs\\` folders under the data root.

In the app, open **Settings → Builds** to open build folders or the selected build's mods folder. Open **Settings → Additional** to open the full data root and the backups/downloads/logs folders. The data root contains a `README.txt` guide as well.

## GitHub Actions

Pushing launcher changes to `main` triggers **Build SU35 CLIENT (Windows)**. The workflow builds a Windows installer and uploads it as an Actions artifact. You can also start it manually from the Actions page.
