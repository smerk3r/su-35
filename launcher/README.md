# StickClient

StickClient is a Windows desktop Minecraft launcher and profile manager. It keeps each build's mods and configuration separate, searches Modrinth, and includes a small, safety-limited Windows app manager.

## Current status — v0.3.2

Implemented:
- Dark desktop interface with animated navigation and a custom StickClient icon.
- Local Minecraft profiles and independent build folders.
- Mojang's live version manifest for releases and snapshots; new Minecraft versions appear without a launcher code update. New build profiles default to the latest stable release.
- Fabric and Vanilla build selection. Fabric loader metadata is installed automatically at first launch.
- Minecraft launch through `minecraft-launcher-core` using a local/offline profile. This is for single-player and servers that explicitly allow offline accounts; it does not provide a Minecraft licence or online-mode authentication.
- Modrinth search filtered by the selected Minecraft version and loader, download of compatible release files, per-build .jar enable/disable, and mod removal.
- Separate mod and config folders for every build.
- Windows startup manager: enable/disable/remove entries in the current user's Run registry key; the list loads automatically when System opens. Machine-wide entries are shown read-only so a per-user app does not attempt privileged system changes.
- Optional StickClient autostart with Windows.
- Windows app manager for a limited allow-list of ordinary desktop apps (common browsers, NVIDIA desktop UI, Discord, Steam, Spotify, Telegram, Teams, Zoom). It requests a normal window close and does not force-kill Windows services, driver processes, or arbitrary programs.
- Optional graceful closing of selected supported apps before Minecraft starts.
- Quick exit button and a confirmed "Close StickClient" action.
- App settings, profiles, builds, downloads, logs, backups and mods stored outside the install directory.
- GitHub Actions Windows installer build.

Not implemented:
- Microsoft account authentication and Ely.by authentication. The account cards are setup information only; no false logged-in state is shown. A real Microsoft OAuth integration requires a registered public-client application ID and its authorized OAuth configuration.
- Forge and NeoForge installation. Current game launch supports Vanilla and Fabric.
- Full compatibility analysis for arbitrary third-party mod files.
- GitHub Releases publish the installer and electron-builder update metadata. Installed copies check for updates automatically and install downloaded updates after restart.

## Requirements

- Windows 10/11 x64
- Node.js 22 or newer for development
- Java runtime for Minecraft. If the required runtime is absent, the game launcher may report a Java/runtime error.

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

The NSIS installer is written to `dist/`. It installs per-user by default, offers an install-location picker, creates desktop and Start Menu shortcuts, and starts the app when Setup finishes.

## Where files are stored

**Program files:**
- Default: `%LOCALAPPDATA%\Programs\StickClient\`
- The installer allows a different installation location.

**Persistent user data (not removed by uninstall):** The legacy `SU35 Client` folder is intentionally retained so existing builds, mods and settings are not lost by the rename.
- Root: `%APPDATA%\StickClient Client\`
- Settings/profile: `settings.json`
- Builds: `instances\<build-id>\`
- Mods: `instances\<build-id>\mods\`
- Config: `instances\<build-id>\config\`
- Backups, downloads and logs: `backups\`, `downloads\`, `logs\`

## System page

Open **Система** in the sidebar:
- **Автозапуск StickClient** toggles the current user's startup entry.
- **Программы в автозапуске** can enable, disable or remove current-user entries. Machine-wide entries are read-only.
- **Браузеры и приложения** lists only supported desktop programs. **Закрыть** requests a normal close; it never uses force termination. The switch chooses which programs StickClient should ask to close before starting Minecraft.
- **Закрывать перед запуском Minecraft** enables or disables that optional step.
- The top-right **×** button and the exit control on the System page close StickClient after confirmation.

Closing an app may display that app's own save/confirmation prompt. StickClient does not bypass those prompts.

## GitHub Actions

Pushing changes under `launcher/` to `main` triggers **Build StickClient (Windows)**. The workflow validates JavaScript syntax, builds the installer, and uploads the EXE as a workflow artifact.
