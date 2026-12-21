const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
app.setName('StickLauncher');
const fs = require('node:fs');
const path = require('node:path');

let mainWindow;
let companionWindow;
const PRODUCT_DIR = 'SU35 Client';
const LEGACY_USER_DATA = app.getPath('userData');
const PRODUCT_DATA_ROOT = path.join(app.getPath('appData'), PRODUCT_DIR);

// Keep the legacy SU35 data folder so existing builds, mods and settings remain available after the StickLauncher rename.
app.setPath('userData', PRODUCT_DATA_ROOT);

function paths() {
  const root = PRODUCT_DATA_ROOT;
  return {
    root,
    instances: path.join(root, 'instances'),
    backups: path.join(root, 'backups'),
    downloads: path.join(root, 'downloads'),
    music: path.join(root, 'music'),
    skins: path.join(root, 'skins'),
    logs: path.join(root, 'logs'),
    config: path.join(root, 'settings.json'),
    legacyConfig: path.join(LEGACY_USER_DATA, 'settings.json')
  };
}

function defaults() {
  return {
    profile: { nickname: 'Player', accountType: 'Локальный профиль' },
    settings: {
      animations: true,
      language: 'ru',
      sounds: false,
      compactMode: false,
      closeToTray: false,
      gameDirectory: path.join(app.getPath('appData'), '.minecraft'),
      memoryMb: 4096,
      fullscreen: false,
      startWithWindows: false,
      autoCloseBeforeLaunch: false,
      autoUpdates: false,
      autoCloseApps: []
    },
    selectedBuildId: 'default',
    builds: [{ id: 'default', name: 'Stickman', version: '1.21.11', loader: 'Fabric', avatarPreset: 'stickman', createdAt: new Date().toISOString() }]
  };
}

function ensureLayout(state) {
  const p = paths();
  for (const directory of [p.root, p.instances, p.backups, p.downloads, p.music, p.skins, p.logs]) {
    fs.mkdirSync(directory, { recursive: true });
  }

  const guidePath = path.join(p.root, 'README.txt');
  if (!fs.existsSync(guidePath)) {
    fs.writeFileSync(guidePath, [
      'StickLauncher — ПАПКА ДАННЫХ (совместимая папка данных)',
      '',
      'settings.json       — настройки и профиль клиента',
      'instances\\<id>\\mods — моды конкретной сборки (.jar)',
      'instances\\<id>\\config — конфигурация конкретной сборки',
      'backups             — резервные копии',
      'downloads           — загруженные файлы',
      'logs                — журналы работы',
      '',
      'Папка программы устанавливается отдельно. Не удаляйте эту папку, если хотите сохранить моды и сборки.'
    ].join('\r\n'), 'utf8');
  }

  for (const build of state.builds) {
    const dir = instancePath(build.id);
    for (const folder of ['mods', 'shaderpacks', 'resourcepacks', 'config']) fs.mkdirSync(path.join(dir, folder), { recursive: true });
  }
}

function instancePath(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) throw new Error('Некорректный идентификатор сборки.');
  return path.join(paths().instances, id);
}

function readState() {
  const p = paths();
  fs.mkdirSync(path.dirname(p.config), { recursive: true });

  // One-time migration from the earlier Electron userData location.
  if (!fs.existsSync(p.config)) {
    const legacyCandidates = [
      p.legacyConfig,
      path.join(app.getPath('appData'), 'su35-client', 'settings.json'),
      path.join(app.getPath('appData'), 'SU35 CLIENT', 'settings.json')
    ].filter(Boolean);
    const legacyConfig = legacyCandidates.find(candidate =>
      path.resolve(candidate).toLowerCase() !== path.resolve(p.config).toLowerCase()
      && fs.existsSync(candidate)
    );
    if (legacyConfig) fs.copyFileSync(legacyConfig, p.config);
  }

  let state = defaults();
  try {
    const saved = JSON.parse(fs.readFileSync(p.config, 'utf8'));
    state = {
      ...state,
      ...saved,
      profile: { ...state.profile, ...(saved.profile || {}) },
      settings: { ...state.settings, ...(saved.settings || {}) },
      builds: Array.isArray(saved.builds) && saved.builds.length ? saved.builds : state.builds
    };
  } catch { /* first launch or invalid config: use defaults */ }
  for (const build of state.builds) { if (build.id === 'default' && build.name === 'Default') build.name = 'Stickman'; if (!build.avatarPreset && !build.avatarFile) build.avatarPreset = 'stickman'; }
  if (!state.builds.some(b => b.id === state.selectedBuildId)) state.selectedBuildId = state.builds[0].id;
  ensureLayout(state);
  fs.writeFileSync(p.config, JSON.stringify(state, null, 2), 'utf8');
  return state;
}

function writeState(state) {
  const p = paths();
  fs.mkdirSync(path.dirname(p.config), { recursive: true });
  fs.writeFileSync(p.config, JSON.stringify(state, null, 2), 'utf8');
  ensureLayout(state);
  return state;
}

function selectedBuild(state) {
  return state.builds.find(b => b.id === state.selectedBuildId) || state.builds[0];
}

function buildAvatarDataUrl(build) {
  if (!build?.avatarFile) return null;
  const ext = path.extname(build.avatarFile).toLowerCase();
  const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[ext];
  const file = path.join(instancePath(build.id), 'avatar' + ext);
  return mime && fs.existsSync(file) ? 'data:' + mime + ';base64,' + fs.readFileSync(file).toString('base64') : null;
}

function assetFolder(kind) {
  const folders = { shader: 'shaderpacks', resourcepack: 'resourcepacks' };
  if (!Object.prototype.hasOwnProperty.call(folders, kind)) throw new Error('Неизвестный тип контента.');
  return folders[kind];
}

function listAssetsFor(id, kind) {
  const folder = assetFolder(kind);
  const dir = path.join(instancePath(id), folder);
  fs.mkdirSync(dir, { recursive: true });
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(zip|jar)$/i.test(entry.name))
    .map(entry => {
      const fullPath = path.join(dir, entry.name);
      const stat = fs.statSync(fullPath);
      return { fileName: entry.name, storedName: entry.name, size: stat.size };
    })
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
}

function listModsFor(id) {
  const dir = path.join(instancePath(id), 'mods');
  fs.mkdirSync(dir, { recursive: true });
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && (entry.name.toLowerCase().endsWith('.jar') || entry.name.toLowerCase().endsWith('.jar.disabled')))
    .map(entry => {
      const disabled = entry.name.toLowerCase().endsWith('.jar.disabled');
      const fileName = disabled ? entry.name.slice(0, -9) : entry.name;
      const fullPath = path.join(dir, entry.name);
      const stat = fs.statSync(fullPath);
      return { fileName, storedName: entry.name, enabled: !disabled, size: stat.size, compatibility: 'Не проверена', reason: 'Автоматическая проверка совместимости пока не подключена.' };
    })
    .sort((a, b) => a.fileName.localeCompare(b.fileName));
}




// Keep the selected build's mod list synchronized with changes made in File Explorer.
let selectedModsWatcher = null;
let selectedModsRefreshTimer = null;
function watchSelectedMods(buildId) {
  if (selectedModsWatcher) { selectedModsWatcher.close(); selectedModsWatcher = null; }
  if (selectedModsRefreshTimer) clearTimeout(selectedModsRefreshTimer);
  const directory = path.join(instancePath(buildId), 'mods');
  fs.mkdirSync(directory, { recursive: true });
  try {
    selectedModsWatcher = fs.watch(directory, { persistent: false }, () => {
      if (selectedModsRefreshTimer) clearTimeout(selectedModsRefreshTimer);
      selectedModsRefreshTimer = setTimeout(() => {
        selectedModsRefreshTimer = null;
        if (!mainWindow || mainWindow.isDestroyed()) return;
        try { mainWindow.webContents.send('mods:changed', { buildId, mods: listModsFor(buildId) }); }
        catch { /* the window may be closing */ }
      }, 650);
    });
    selectedModsWatcher.on('error', () => { selectedModsWatcher?.close(); selectedModsWatcher = null; });
  } catch { /* the next build selection can retry the watcher */ }
}

function createCompanionWindow() {
  if (companionWindow && !companionWindow.isDestroyed()) {
    companionWindow.show(); companionWindow.focus(); return companionWindow;
  }
  companionWindow = new BrowserWindow({
    width: 920, height: 680, minWidth: 720, minHeight: 520,
    title: 'StickLauncher Companion', backgroundColor: '#08090b', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  companionWindow.loadFile(path.join(__dirname, 'companion.html'));
  companionWindow.on('closed', () => { companionWindow = null; });
  return companionWindow;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 650,
    backgroundColor: '#08090b',
    title: 'StickLauncher',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  mainWindow.setFullScreen(Boolean(readState().settings.fullscreen));
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  readState();
  createWindow();
  watchSelectedMods(readState().selectedBuildId);
  if (app.isPackaged && autoUpdater) {
    setTimeout(() => {
      if (readState().settings.autoUpdates) autoUpdater.checkForUpdates().catch(error => sendUpdateState({ status: 'error', message: error.message }));
    }, 7000);
  }
  if (app.isPackaged && autoUpdater) setInterval(() => {
    if (readState().settings.autoUpdates) autoUpdater.checkForUpdates().catch(error => sendUpdateState({ status: 'error', message: error.message }));
  }, 4 * 60 * 60 * 1000);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

function handle(channel, fn) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try { return { ok: true, data: await fn(...args) }; }
    catch (error) { return { ok: false, error: error?.message || 'Неизвестная ошибка.' }; }
  });
}

handle('state:get', () => {
  const state = readState();
  const p = paths();
  const currentBuild = instancePath(state.selectedBuildId);
  return {
    ...state,
    builds: state.builds.map(build => ({ ...build, avatarDataUrl: buildAvatarDataUrl(build) })),
    appVersion: app.getVersion(),
    settings: { ...state.settings, startWithWindows: Boolean(app.getLoginItemSettings().openAtLogin) },
    ownAutostart: Boolean(app.getLoginItemSettings().openAtLogin),
    mods: listModsFor(state.selectedBuildId),
    shaderpacks: listAssetsFor(state.selectedBuildId, 'shader'),
    resourcepacks: listAssetsFor(state.selectedBuildId, 'resourcepack'),
    instanceRoot: p.instances,
    storagePaths: {
      root: p.root,
      instances: p.instances,
      currentBuild,
      currentMods: path.join(currentBuild, 'mods'),
      currentShaderpacks: path.join(currentBuild, 'shaderpacks'),
      currentResourcepacks: path.join(currentBuild, 'resourcepacks'),
      backups: p.backups,
      downloads: p.downloads,
      music: p.music,
      logs: p.logs
    }
  };
});

handle('state:update-settings', (patch) => {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Некорректные настройки.');
  const state = readState();
  const allowed = ['animations', 'language', 'sounds', 'compactMode', 'closeToTray', 'memoryMb', 'fullscreen', 'autoCloseBeforeLaunch', 'autoUpdates'];
  if ('language' in patch && !/^[a-z]{2,3}(-[A-Z]{2})?$/.test(String(patch.language))) throw new Error('Некорректный код языка.');
  for (const key of allowed) if (key in patch) state.settings[key] = patch[key];
  if (typeof patch.gameDirectory === 'string') state.settings.gameDirectory = path.resolve(patch.gameDirectory);
  if (patch.fullscreen !== undefined && mainWindow) mainWindow.setFullScreen(Boolean(patch.fullscreen));
  return writeState(state);
});

handle('profile:update', (profile) => {
  if (!profile || typeof profile.nickname !== 'string') throw new Error('Укажи никнейм.');
  const nickname = profile.nickname.trim().slice(0, 16);
  if (!nickname) throw new Error('Никнейм не может быть пустым.');
  const state = readState();
  state.profile.nickname = nickname;
  // StickLauncher 0.1.0 does not collect Microsoft credentials; the profile remains clearly local.
  state.profile.accountType = 'Локальный профиль';
  return writeState(state).profile;
});

handle('build:select', (id) => {
  const state = readState();
  if (!state.builds.some(b => b.id === id)) throw new Error('Сборка не найдена.');
  state.selectedBuildId = id;
  writeState(state);
  watchSelectedMods(id);
  return { build: selectedBuild(state), mods: listModsFor(id) };
});

handle('build:create', async (name) => {
  const clean = String(name || '').trim().slice(0, 32);
  if (!clean) throw new Error('Введи название сборки.');
  const state = readState();
  const id = `build_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  let initialVersion = '1.21.11';
  try {
    const manifest = cachedVersions.data ? { versions: cachedVersions.data } : await fetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
    const latestRelease = manifest.versions.find(version => version.id === manifest.latest?.release)
      || manifest.versions.find(version => version.type === 'release');
    if (latestRelease?.id) initialVersion = latestRelease.id;
  } catch { /* use the known-compatible default when Mojang is unreachable */ }
  const build = { id, name: clean, version: initialVersion, loader: 'Fabric', avatarPreset: 'stickman', createdAt: new Date().toISOString() };
  state.builds.push(build);
  state.selectedBuildId = id;
  writeState(state);
  watchSelectedMods(id);
  return build;
});

handle('build:duplicate', (id) => {
  const state = readState();
  const source = state.builds.find(b => b.id === id);
  if (!source) throw new Error('Исходная сборка не найдена.');
  const copy = { ...source, id: `build_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, name: `${source.name} copy`, createdAt: new Date().toISOString() };
  fs.cpSync(instancePath(source.id), instancePath(copy.id), { recursive: true, errorOnExist: true });
  state.builds.push(copy);
  state.selectedBuildId = copy.id;
  writeState(state);
  watchSelectedMods(copy.id);
  return copy;
});

handle('build:rename', ({ id, name }) => {
  const clean = String(name || '').trim().slice(0, 32);
  if (!clean) throw new Error('Введи новое название.');
  const state = readState();
  const build = state.builds.find(b => b.id === id);
  if (!build) throw new Error('Сборка не найдена.');
  build.name = clean;
  writeState(state);
  return build;
});

handle('build:avatar-preset', ({ id, preset }) => {
  const allowed = ['stickman', 'diamond', 'forest', 'nether', 'ocean', 'redstone'];
  if (!allowed.includes(preset)) throw new Error('Неизвестная аватарка.');
  const state = readState();
  const build = state.builds.find(item => item.id === id);
  if (!build) throw new Error('Сборка не найдена.');
  if (build.avatarFile) { const old = path.join(instancePath(id), 'avatar' + path.extname(build.avatarFile).toLowerCase()); if (fs.existsSync(old)) fs.unlinkSync(old); }
  build.avatarFile = null; build.avatarPreset = preset; writeState(state); return build;
});

handle('build:avatar-file', async (id) => {
  const state = readState();
  const build = state.builds.find(item => item.id === id);
  if (!build) throw new Error('Сборка не найдена.');
  const result = await dialog.showOpenDialog(mainWindow, { title: 'Выбери аватарку сборки', properties: ['openFile'], filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
  if (result.canceled || !result.filePaths[0]) return null;
  const source = result.filePaths[0];
  if (fs.statSync(source).size > 5 * 1024 * 1024) throw new Error('Изображение должно быть не больше 5 МБ.');
  const ext = path.extname(source).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) throw new Error('Поддерживаются PNG, JPG и WEBP.');
  const dir = instancePath(id); fs.mkdirSync(dir, { recursive: true });
  for (const e of ['.png', '.jpg', '.jpeg', '.webp']) { const old = path.join(dir, 'avatar' + e); if (fs.existsSync(old)) fs.unlinkSync(old); }
  fs.copyFileSync(source, path.join(dir, 'avatar' + ext));
  build.avatarFile = 'avatar' + ext; build.avatarPreset = null; writeState(state);
  return { ...build, avatarDataUrl: buildAvatarDataUrl(build) };
});

handle('build:delete', (id) => {
  const state = readState();
  if (state.builds.length <= 1) throw new Error('Нельзя удалить последнюю сборку.');
  if (!state.builds.some(b => b.id === id)) throw new Error('Сборка не найдена.');
  fs.rmSync(instancePath(id), { recursive: true, force: true });
  state.builds = state.builds.filter(b => b.id !== id);
  if (state.selectedBuildId === id) state.selectedBuildId = state.builds[0].id;
  writeState(state);
  watchSelectedMods(state.selectedBuildId);
  return { builds: state.builds, selectedBuildId: state.selectedBuildId };
});

handle('build:update', ({ id, version, loader }) => {
  const state = readState();
  const build = state.builds.find(b => b.id === id);
  if (!build) throw new Error('Сборка не найдена.');
  if (typeof version === 'string') build.version = version.slice(0, 20);
  if (['Fabric', 'Forge', 'Vanilla'].includes(loader)) build.loader = loader;
  writeState(state);
  return build;
});

handle('mods:list', (id) => listModsFor(id));
handle('mods:toggle', ({ id, storedName }) => {
  const dir = path.join(instancePath(id), 'mods');
  const source = path.join(dir, storedName);
  if (storedName.includes('\\') || storedName.includes('/') || !source.startsWith(dir + path.sep) || !fs.existsSync(source)) throw new Error('Файл мода не найден.');
  const targetName = storedName.endsWith('.jar.disabled') ? storedName.slice(0, -9) : `${storedName}.disabled`;
  fs.renameSync(source, path.join(dir, targetName));
  return listModsFor(id);
});
handle('mods:open-folder', (id) => {
  const dir = path.join(instancePath(id), 'mods');
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});
handle('game:choose-directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { title: 'Выбери папку Minecraft', properties: ['openDirectory', 'createDirectory'] });
  if (result.canceled || !result.filePaths[0]) return null;
  const state = readState();
  state.settings.gameDirectory = result.filePaths[0];
  writeState(state);
  return result.filePaths[0];
});
handle('game:open-directory', async () => {
  const state = readState();
  const dir = state.settings.gameDirectory;
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});
handle('app:open-folder', async (folder) => {
  const p = paths();
  const allowed = {
    instances: p.instances,
    data: p.root,
    currentBuild: instancePath(readState().selectedBuildId),
    currentMods: path.join(instancePath(readState().selectedBuildId), 'mods'),
    currentShaderpacks: path.join(instancePath(readState().selectedBuildId), 'shaderpacks'),
    currentResourcepacks: path.join(instancePath(readState().selectedBuildId), 'resourcepacks'),
    backups: p.backups,
    downloads: p.downloads,
    logs: p.logs
  };
  const dir = allowed[folder];
  if (!dir) throw new Error('Папка не разрешена.');
  fs.mkdirSync(dir, { recursive: true });
  const error = await shell.openPath(dir);
  if (error) throw new Error(error);
  return dir;
});
handle('app:open-external', (url) => {
  const parsed = new URL(String(url));
  const minecraftUrl = ['https://www.minecraft.net/download', 'https://www.minecraft.net/'].includes(parsed.href);
  const allowedHosts = ['tlauncher.org','www.tlauncher.org','music.youtube.com','youtube.com','www.youtube.com','open.spotify.com','minecraftskins.com','www.minecraftskins.com','planetminecraft.com','www.planetminecraft.com','namemc.com','www.namemc.com','google.com','www.google.com'];
  const trustedExternal = parsed.protocol === 'https:' && allowedHosts.includes(parsed.hostname);
  if (!minecraftUrl && !trustedExternal) throw new Error('Этот адрес не разрешён.');
  return shell.openExternal(parsed.href);
});
handle('game:launch-official', async () => {
  const candidates = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Minecraft Launcher', 'MinecraftLauncher.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Minecraft Launcher', 'MinecraftLauncher.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Minecraft Launcher', 'MinecraftLauncher.exe')
  ].filter(Boolean);
  const found = candidates.find(candidate => fs.existsSync(candidate));
  if (found) {
    const error = await shell.openPath(found);
    if (error) throw new Error(error);
    return { opened: true, message: 'Официальный Minecraft Launcher открыт. Заверши вход в Microsoft и запускай нужную установку там.' };
  }
  await shell.openExternal('https://www.minecraft.net/download');
  return { opened: false, message: 'Официальный лаунчер не найден. Открыта страница загрузки Minecraft Launcher.' };
});

// ── StickLauncher 0.2.1 services ─────────────────────────────────────────────
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const crypto = require('node:crypto');
const execFileAsync = promisify(execFile);
const runningGames = new Map();
let gameLaunchInProgress = false;
let cachedVersions = { at: 0, data: null };
let updaterAvailable = false;
let updaterDownloaded = false;
let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.on('checking-for-update', () => sendUpdateState({ status: 'checking' }));
  autoUpdater.on('update-available', info => { updaterAvailable = true; sendUpdateState({ status: 'available', version: info.version }); });
  autoUpdater.on('update-not-available', info => { updaterAvailable = false; sendUpdateState({ status: 'current', version: info.version }); });
  autoUpdater.on('download-progress', progress => sendUpdateState({ status: 'downloading', percent: Math.round(progress.percent) }));
  autoUpdater.on('update-downloaded', info => { updaterDownloaded = true; sendUpdateState({ status: 'downloaded', version: info.version }); });
  autoUpdater.on('error', error => sendUpdateState({ status: 'error', message: error.message }));
} catch (error) {
  console.warn('Updater unavailable:', error.message);
}

function sendUpdateState(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('updates:state', payload);
}

function sendGameState(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('game:state', payload);
}

function finishGame(pid, reason = 'exit') {
  const game = runningGames.get(pid);
  if (!game) return;
  runningGames.delete(pid);
  sendGameState({ status: 'stopped', build: game.build, reason });
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'StickLauncher/0.2.5 (https://github.com/smerk3r/su-35)' },
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('Сервис ответил HTTP ' + response.status + ': ' + new URL(url).hostname);
  return response.json();
}

function safeModFilename(name) {
  const cleaned = path.basename(String(name || '')).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim();
  if (!cleaned || !cleaned.toLowerCase().endsWith('.jar')) throw new Error('Modrinth вернул некорректное имя .jar-файла.');
  return cleaned.slice(0, 180);
}

handle('catalog:versions', async ({ includeSnapshots = false } = {}) => {
  if (cachedVersions.data && Date.now() - cachedVersions.at < 10 * 60 * 1000) {
    return cachedVersions.data.filter(v => includeSnapshots || v.type === 'release');
  }
  const manifest = await fetchJson('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json');
  if (!Array.isArray(manifest.versions)) throw new Error('Манифест Minecraft имеет неизвестный формат.');
  cachedVersions = {
    at: Date.now(),
    data: manifest.versions.map(v => ({ id: v.id, type: v.type, releaseTime: v.releaseTime, url: v.url }))
  };
  return cachedVersions.data.filter(v => includeSnapshots || v.type === 'release');
});

handle('modrinth:search', async ({ query = '', version, loader = 'Fabric', offset = 0, type = 'mod' } = {}) => {
  const projectType = ['mod', 'shader', 'resourcepack'].includes(type) ? type : 'mod';
  const params = new URLSearchParams();
  if (String(query).trim()) params.set('query', String(query).trim().slice(0, 100));
  params.set('limit', '30');
  params.set('offset', String(Math.max(0, Math.min(300, Number(offset) || 0))));
  params.set('index', 'relevance');
  const facets = [['project_type:' + projectType]];
  if (version) facets.push(['versions:' + String(version).slice(0, 20)]);
  if (projectType === 'mod' && ['Fabric', 'Forge', 'NeoForge', 'Quilt'].includes(loader)) facets.push(['categories:' + loader.toLowerCase()]);
  params.set('facets', JSON.stringify(facets));
  const result = await fetchJson('https://api.modrinth.com/v2/search?' + params.toString());
  return {
    totalHits: result.total_hits || 0,
    hits: (result.hits || []).map(project => ({
      id: project.project_id, slug: project.slug, title: project.title,
      description: project.description, icon: project.icon_url || null,
      downloads: project.downloads || 0, author: project.author || '',
      categories: project.categories || [],
      url: 'https://modrinth.com/' + projectType + '/' + encodeURIComponent(project.slug)
    }))
  };
});

handle('modrinth:install', async ({ projectId, buildId, type = 'mod' } = {}) => {
  const projectType = ['mod', 'shader', 'resourcepack'].includes(type) ? type : 'mod';
  if (!/^[A-Za-z0-9]{8,64}$/.test(String(projectId || ''))) throw new Error('Некорректный ID проекта Modrinth.');
  const state = readState();
  const build = state.builds.find(item => item.id === buildId);
  if (!build) throw new Error('Сборка не найдена.');
  const versionsUrl = new URL('https://api.modrinth.com/v2/project/' + encodeURIComponent(projectId) + '/version');
  versionsUrl.searchParams.set('game_versions', JSON.stringify([build.version]));
  if (projectType === 'mod') versionsUrl.searchParams.set('loaders', JSON.stringify([String(build.loader || 'Fabric').toLowerCase()]));
  const versions = await fetchJson(versionsUrl.toString());
  const release = (versions || []).find(item => item.version_type === 'release') || versions?.[0];
  if (!release || !Array.isArray(release.files) || !release.files.length) throw new Error('Для Minecraft ' + build.version + ' нет подходящей версии этого проекта.');
  const file = release.files.find(item => item.primary) || release.files[0];
  const fileUrl = new URL(file.url);
  if (fileUrl.protocol !== 'https:' || !['cdn.modrinth.com', 'cdn-raw.modrinth.com'].includes(fileUrl.hostname)) throw new Error('Неожиданный адрес скачивания Modrinth.');
  const extension = projectType === 'mod' ? '.jar' : '.zip';
  const filename = path.basename(String(file.filename || 'download' + extension)).replace(/[<>:"/\\|?*]/g, '_').replace(/[\x00-\x1F]/g, '_').trim().slice(0, 180);
  if (!filename.toLowerCase().endsWith(extension)) throw new Error('Modrinth вернул файл неподдерживаемого формата. Ожидался ' + extension + '.');
  const folder = projectType === 'mod' ? 'mods' : assetFolder(projectType);
  const dir = path.join(instancePath(build.id), folder);
  fs.mkdirSync(dir, { recursive: true });
  const destination = path.join(dir, filename);
  if (fs.existsSync(destination)) throw new Error('Этот файл уже установлен.');
  const response = await fetch(fileUrl, { signal: AbortSignal.timeout(120000), headers: { 'User-Agent': 'StickLauncher/0.2.9' } });
  if (!response.ok) throw new Error('Не удалось скачать файл: HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 500 * 1024 * 1024) throw new Error('Размер файла недопустим.');
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('Скачанный файл не похож на корректный ZIP/JAR-архив.');
  fs.writeFileSync(destination, bytes, { flag: 'wx' });
  return { filename, size: bytes.length, project: release.name || release.version_number, installed: projectType === 'mod' ? listModsFor(build.id) : listAssetsFor(build.id, projectType) };
});

handle('assets:delete', ({ id, kind, storedName } = {}) => {
  const folder = assetFolder(kind);
  const dir = path.resolve(instancePath(id), folder);
  if (typeof storedName !== 'string' || storedName.includes('/') || storedName.includes('\\')) throw new Error('Некорректное имя файла.');
  const file = path.resolve(dir, storedName);
  if (!file.startsWith(dir + path.sep) || !fs.existsSync(file)) throw new Error('Файл не найден.');
  fs.unlinkSync(file);
  return listAssetsFor(id, kind);
});

handle('assets:open-folder', async ({ id, kind } = {}) => {
  const dir = kind === 'mod' ? path.join(instancePath(id), 'mods') : path.join(instancePath(id), assetFolder(kind));
  fs.mkdirSync(dir, { recursive: true });
  const error = await shell.openPath(dir);
  if (error) throw new Error(error);
  return dir;
});

handle('mods:delete', ({ id, storedName } = {}) => {
  const dir = path.resolve(instancePath(id), 'mods');
  if (typeof storedName !== 'string' || /[\\\\/]/.test(storedName)) throw new Error('Некорректное имя файла.');
  const file = path.resolve(dir, storedName);
  if (!file.startsWith(dir + path.sep) || !fs.existsSync(file)) throw new Error('Файл мода не найден.');
  fs.unlinkSync(file);
  return listModsFor(id);
});

async function findJavaExecutable() {
  const candidates = [];
  if (process.env.JAVA_HOME) {
    candidates.push(path.join(process.env.JAVA_HOME, 'bin', 'javaw.exe'));
    candidates.push(path.join(process.env.JAVA_HOME, 'bin', 'java.exe'));
  }
  const roots = [
    path.join(app.getPath('appData'), '.minecraft', 'runtime'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs'),
    process.env.ProgramFiles || 'C:\\Program Files',
    process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
  ].filter(Boolean);
  for (const root of roots.slice(0, 1)) {
    if (!fs.existsSync(root)) continue;
    const walk = (dir, depth) => {
      if (depth > 5) return;
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isFile() && /^javaw?\.exe$/i.test(entry.name)) candidates.push(full);
        else if (entry.isDirectory()) walk(full, depth + 1);
      }
    };
    walk(root, 0);
  }
  for (const root of roots.slice(1)) {
    for (const relative of [
      'Eclipse Adoptium', 'Microsoft', 'Java', 'BellSoft', 'Zulu'
    ]) {
      const dir = path.join(root, relative);
      if (!fs.existsSync(dir)) continue;
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch {}
      for (const entry of entries) if (entry.isDirectory()) {
        candidates.push(path.join(dir, entry.name, 'bin', 'javaw.exe'));
        candidates.push(path.join(dir, entry.name, 'bin', 'java.exe'));
      }
    }
  }
  for (const candidate of candidates) if (fs.existsSync(candidate)) return candidate;
  if (process.platform === 'win32') {
    try {
      const { stdout } = await execFileAsync('where.exe', ['java.exe'], { windowsHide: true, timeout: 5000 });
      const found = stdout.split(/\r?\n/).map(line => line.trim()).find(line => line && fs.existsSync(line));
      if (found) return found;
    } catch {}
  }
  return 'java';
}

handle('game:launch-build', async (buildId) => {
  if (gameLaunchInProgress || runningGames.size) throw new Error('Minecraft уже запускается или работает. Повторный запуск заблокирован.');
  gameLaunchInProgress = true;
  sendGameState({ status: 'starting', build: readState().builds.find(item => item.id === buildId)?.name || 'Minecraft' });
  try {
  if (process.platform !== 'win32') throw new Error('Запуск Minecraft из StickLauncher в этой сборке доступен для Windows.');
  const state = readState();
  const build = state.builds.find(item => item.id === buildId);
  if (!build) throw new Error('Сборка не найдена.');
  const nickname = String(state.profile.nickname || '').trim();
  if (!/^[A-Za-z0-9_]{1,16}$/.test(nickname)) throw new Error('Для локального профиля используй ник из латинских букв, цифр и подчёркивания (до 16 символов).');
  if (!['Fabric', 'Vanilla'].includes(build.loader)) throw new Error('Сейчас поддерживаются Vanilla и Fabric. Для этой сборки выбери один из них.');
  const { Client, Authenticator } = require('minecraft-launcher-core');
  const gameRoot = instancePath(build.id);
  fs.mkdirSync(gameRoot, { recursive: true });
  let customVersion;
  if (build.loader === 'Fabric') {
    const loaderList = await fetchJson('https://meta.fabricmc.net/v2/versions/loader/' + encodeURIComponent(build.version));
    const selected = (loaderList || []).find(item => item.loader?.stable) || loaderList?.[0];
    if (!selected?.loader?.version) throw new Error('Fabric пока не выпустил загрузчик для Minecraft ' + build.version + '.');
    const profileUrl = 'https://meta.fabricmc.net/v2/versions/loader/' + encodeURIComponent(build.version) + '/' + encodeURIComponent(selected.loader.version) + '/profile/json';
    const profile = await fetchJson(profileUrl);
    const id = String(profile.id || ('fabric-loader-' + selected.loader.version + '-' + build.version)).replace(/[^A-Za-z0-9._-]/g, '-');
    const versionDir = path.join(gameRoot, 'versions', id);
    fs.mkdirSync(versionDir, { recursive: true });
    fs.writeFileSync(path.join(versionDir, id + '.json'), JSON.stringify({ ...profile, id }, null, 2), 'utf8');
    customVersion = id;
  }
  const launcher = new Client();
  const launchDiagnostics = [];
  launcher.on('debug', line => {
    const message = String(line);
    launchDiagnostics.push(message);
    if (launchDiagnostics.length > 80) launchDiagnostics.shift();
    try { fs.appendFileSync(path.join(paths().logs, 'minecraft-launcher.log'), message + '\n'); } catch {}
  });
  launcher.on('data', line => {
    try { fs.appendFileSync(path.join(paths().logs, 'minecraft-game.log'), String(line) + '\n'); } catch {}
  });
  const autoCloseResult = await closeSelectedAppsBeforeLaunch(state);
  const maxMemory = Math.max(2048, Math.min(16384, Number(state.settings.memoryMb) || 4096));
  const options = {
    authorization: Authenticator.getAuth(nickname),
    javaPath: await findJavaExecutable(),
    root: gameRoot,
    version: { number: build.version, type: cachedVersions.data?.find(version => version.id === build.version)?.type || 'release', ...(customVersion ? { custom: customVersion } : {}) },
    memory: { min: '1024M', max: maxMemory + 'M' },
    overrides: { detached: true }
  };
  const child = await launcher.launch(options);
  if (!child || !child.pid) {
    const details = launchDiagnostics.slice(-14).join('\n');
    const javaHint = launchDiagnostics.some(line => /java.*not found|couldn't start minecraft|java.*не найден/i.test(line))
      ? 'Похоже, StickLauncher не нашёл подходящую Java. Для Minecraft 1.20.5 и новее нужна Java 21.'
      : 'Проверь журнал запуска: открой Настройки → Папка логов → minecraft-launcher.log.';
    throw new Error('Minecraft не смог запуститься. ' + javaHint + (details ? '\n\nДиагностика:\n' + details : ' Подробности записаны в minecraft-launcher.log.'));
  }
  gameLaunchInProgress = false;
  runningGames.set(child.pid, { pid: child.pid, build: build.name, startedAt: Date.now() });
  sendGameState({ status: 'running', pid: child.pid, build: build.name });
  createCompanionWindow();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  child.once('close', () => finishGame(child.pid, 'exit'));
  child.once('error', () => finishGame(child.pid, 'error'));
  const closedText = autoCloseResult.closed.length
    ? ' Закрыты приложения: ' + autoCloseResult.closed.join(', ') + '.'
    : '';
  const pendingText = autoCloseResult.requested.length && !autoCloseResult.closed.length
    ? ' Не все выбранные приложения закрылись автоматически — проверь, нет ли у них диалогов с несохранёнными данными.'
    : '';
  return { pid: child.pid, message: 'Minecraft запускается. Первая установка может занять несколько минут.' + closedText + pendingText };
  } catch (error) {
    gameLaunchInProgress = false;
    sendGameState({ status: 'idle', message: error?.message || 'Не удалось запустить Minecraft.' });
    throw error;
  }
});
function startupId(key, name) {
  return crypto.createHash('sha256').update(key + '|' + name).digest('hex').slice(0, 20);
}
const STARTUP_KEYS = [
  { key: 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', scope: 'Пользователь' },
  { key: 'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', scope: 'Все пользователи' },
  { key: 'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run', scope: '32-bit приложения' }
];

async function queryStartup() {
  const state = readState();
  const enabled = [];
  if (process.platform === 'win32') {
    for (const entry of STARTUP_KEYS) {
      try {
        const { stdout } = await execFileAsync('reg.exe', ['query', entry.key], { windowsHide: true, maxBuffer: 1024 * 1024 });
        for (const line of stdout.split(/\r?\n/)) {
          const match = line.match(/^\s{4}(.+?)\s+REG_(SZ|EXPAND_SZ)\s+(.*)$/i);
          if (!match) continue;
          enabled.push({
            id: startupId(entry.key, match[1].trim()),
            name: match[1].trim(),
            command: match[3].trim(),
            key: entry.key,
            scope: entry.scope,
            enabled: true,
            editable: entry.key === STARTUP_KEYS[0].key
          });
        }
      } catch { /* a missing or inaccessible key is normal */ }
    }
  }
  const disabled = Array.isArray(state.disabledStartup)
    ? state.disabledStartup.map(item => ({
        ...item,
        enabled: false,
        editable: item.key === STARTUP_KEYS[0].key
      }))
    : [];
  return { items: [...enabled, ...disabled], ownAutostart: Boolean(app.getLoginItemSettings().openAtLogin) };
}

handle('system:startup-list', queryStartup);
handle('system:startup-own', (enabled) => {
  if (process.platform !== 'win32') throw new Error('Автозапуск доступен только в Windows.');
  app.setLoginItemSettings({ openAtLogin: Boolean(enabled), path: process.execPath, args: ['--autostart'] });
  const actual = Boolean(app.getLoginItemSettings().openAtLogin);
  if (actual !== Boolean(enabled)) throw new Error('Windows не подтвердила изменение автозапуска StickLauncher.');
  const state = readState();
  state.settings.startWithWindows = actual;
  writeState(state);
  return queryStartup();
});
handle('system:startup-action', async ({ id, action } = {}) => {
  if (process.platform !== 'win32') throw new Error('Управление автозапуском доступно только в Windows.');
  const current = await queryStartup();
  const item = current.items.find(entry => entry.id === id);
  if (!item) throw new Error('Запись автозапуска не найдена. Обнови список.');
  if (item.name.toLowerCase() === 'su35 client') throw new Error('Собственный автозапуск StickLauncher переключается отдельным переключателем.');
  if (!item.editable || item.key !== STARTUP_KEYS[0].key) {
    throw new Error('Эта запись принадлежит всем пользователям Windows. Для изменения нужны права администратора; StickLauncher не будет менять её без них.');
  }
  const state = readState();
  if (!Array.isArray(state.disabledStartup)) state.disabledStartup = [];
  if (action === 'disable' && item.enabled) {
    state.disabledStartup.push({ id: item.id, name: item.name, command: item.command, key: item.key, scope: item.scope });
    const { stderr } = await execFileAsync('reg.exe', ['delete', item.key, '/v', item.name, '/f'], { windowsHide: true });
    if (stderr && stderr.trim()) throw new Error(stderr.trim());
    writeState(state);
    return queryStartup();
  }
  if (action === 'enable' && !item.enabled) {
    const saved = state.disabledStartup.find(entry => entry.id === id);
    if (!saved) throw new Error('Не найдена сохранённая команда автозапуска.');
    await execFileAsync('reg.exe', ['add', saved.key, '/v', saved.name, '/t', 'REG_SZ', '/d', saved.command, '/f'], { windowsHide: true });
    state.disabledStartup = state.disabledStartup.filter(entry => entry.id !== id);
    writeState(state);
    return queryStartup();
  }
  if (action === 'remove') {
    if (item.enabled) await execFileAsync('reg.exe', ['delete', item.key, '/v', item.name, '/f'], { windowsHide: true });
    state.disabledStartup = state.disabledStartup.filter(entry => entry.id !== id);
    writeState(state);
    return queryStartup();
  }
  throw new Error('Неизвестное действие автозапуска.');
});

const SAFE_PROCESS_APPS = Object.freeze({
  'chrome.exe': 'Google Chrome',
  'msedge.exe': 'Microsoft Edge',
  'firefox.exe': 'Mozilla Firefox',
  'opera.exe': 'Opera',
  'opera_gx.exe': 'Opera GX',
  'brave.exe': 'Brave',
  'vivaldi.exe': 'Vivaldi',
  'nvidia app.exe': 'NVIDIA App',
  'nvidia overlay.exe': 'NVIDIA Overlay',
  'nvidia share.exe': 'NVIDIA Share',
  'nvidia geforce experience.exe': 'NVIDIA GeForce Experience',
  'discord.exe': 'Discord',
  'steam.exe': 'Steam',
  'spotify.exe': 'Spotify',
  'telegram.exe': 'Telegram',
  'whatsapp.exe': 'WhatsApp',
  'teams.exe': 'Microsoft Teams',
  'ms-teams.exe': 'Microsoft Teams',
  'zoom.exe': 'Zoom'
});

async function listRunningProcesses() {
  if (process.platform !== 'win32') throw new Error('Список приложений доступен только в Windows.');
  const script = "$ErrorActionPreference='SilentlyContinue'; Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ProcessId -ne " + process.pid + " } | Select-Object ProcessId,Name,ExecutablePath,WorkingSetSize | ConvertTo-Json -Compress";
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout } = await execFileAsync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
    windowsHide: true,
    maxBuffer: 8 * 1024 * 1024,
    timeout: 20000
  });
  let rows = [];
  try {
    const parsed = JSON.parse(stdout.trim() || '[]');
    rows = Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    throw new Error('Windows вернула неизвестный формат списка приложений.');
  }

  const state = readState();
  const closeSet = new Set((state.settings.autoCloseApps || []).map(name => String(name).toLowerCase()));
  const grouped = new Map();

  for (const row of rows) {
    if (!row || Number(row.ProcessId) <= 0) continue;
    const exeName = path.basename(String(row.ExecutablePath || row.Name || '')).toLowerCase();
    if (!Object.hasOwn(SAFE_PROCESS_APPS, exeName)) continue;

    let item = grouped.get(exeName);
    if (!item) {
      item = {
        exeName,
        name: SAFE_PROCESS_APPS[exeName],
        path: String(row.ExecutablePath || ''),
        pids: [],
        memory: 0,
        isRunning: true,
        autoClose: closeSet.has(exeName)
      };
      grouped.set(exeName, item);
    }
    item.pids.push(Number(row.ProcessId));
    item.memory += Number(row.WorkingSetSize || 0);
  }

  // Keep saved auto-close choices visible even while the app is not running,
  // so the user can turn them off later.
  for (const exeName of closeSet) {
    if (!Object.hasOwn(SAFE_PROCESS_APPS, exeName) || grouped.has(exeName)) continue;
    grouped.set(exeName, {
      exeName,
      name: SAFE_PROCESS_APPS[exeName],
      path: '',
      pids: [],
      memory: 0,
      isRunning: false,
      autoClose: true
    });
  }

  return [...grouped.values()].sort((a, b) => Number(b.isRunning) - Number(a.isRunning) || b.memory - a.memory);
}

async function closeApplicationGracefully(exeName) {
  const cleanName = String(exeName || '').toLowerCase();
  if (!Object.hasOwn(SAFE_PROCESS_APPS, cleanName)) throw new Error('Это приложение нельзя завершить из StickLauncher.');

  const items = await listRunningProcesses();
  const item = items.find(entry => entry.exeName === cleanName && entry.isRunning);
  if (!item || !item.pids.length) return { closed: false, reason: 'not-running' };

  const ids = item.pids.filter(pid => Number.isSafeInteger(pid) && pid > 0);
  if (!ids.length) return { closed: false, reason: 'not-running' };
  const idList = ids.join(',');
  const script = "$ErrorActionPreference='SilentlyContinue'; $ids=@(" + idList + "); $targets=@(Get-Process -Id $ids -ErrorAction SilentlyContinue); $windows=@($targets | Where-Object { $_.MainWindowHandle -ne 0 }); if ($windows.Count -eq 0) { 'NO_WINDOW' } else { foreach ($p in $windows) { [void]$p.CloseMainWindow() }; Start-Sleep -Seconds 3; $left=@(Get-Process -Id $ids -ErrorAction SilentlyContinue); if ($left.Count -eq 0) { 'CLOSED' } else { 'STILL_RUNNING' } }";
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout } = await execFileAsync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], {
    windowsHide: true,
    timeout: 12000
  });
  if (stdout.includes('CLOSED')) return { closed: true, reason: 'closed' };
  if (stdout.includes('NO_WINDOW')) return { closed: false, reason: 'no-window' };
  return { closed: false, reason: 'still-running' };
}

async function closeSelectedAppsBeforeLaunch(state) {
  const requestedNames = [...new Set((state.settings.autoCloseApps || []).map(name => String(name).toLowerCase()))]
    .filter(name => Object.hasOwn(SAFE_PROCESS_APPS, name));
  if (!state.settings.autoCloseBeforeLaunch || requestedNames.length === 0) return { requested: [], closed: [] };

  const requested = [];
  const closed = [];
  for (const exeName of requestedNames) {
    requested.push(SAFE_PROCESS_APPS[exeName]);
    try {
      const result = await closeApplicationGracefully(exeName);
      if (result.closed) closed.push(SAFE_PROCESS_APPS[exeName]);
    } catch { /* Continue launching; never force-close an application automatically. */ }
  }
  return { requested, closed };
}

handle('system:process-list', listRunningProcesses);
handle('system:process-autoclose', async ({ exeName, enabled } = {}) => {
  const cleanName = String(exeName || '').toLowerCase();
  if (!Object.hasOwn(SAFE_PROCESS_APPS, cleanName)) throw new Error('Это приложение не входит в список поддерживаемых.');
  const running = await listRunningProcesses();
  const isRunning = running.some(item => item.exeName === cleanName && item.isRunning);
  if (enabled && !isRunning) throw new Error('Сначала запусти это приложение, затем включи его автоматическое закрытие.');
  const state = readState();
  const selected = new Set((state.settings.autoCloseApps || []).map(name => String(name).toLowerCase()));
  if (enabled) selected.add(cleanName); else selected.delete(cleanName);
  state.settings.autoCloseApps = [...selected];
  writeState(state);
  return listRunningProcesses();
});
handle('system:process-stop', async (exeName) => {
  const result = await closeApplicationGracefully(exeName);
  if (result.closed) return { stopped: true, message: SAFE_PROCESS_APPS[String(exeName).toLowerCase()] + ' закрыто.' };
  if (result.reason === 'not-running') throw new Error('Приложение уже закрыто. Обнови список.');
  if (result.reason === 'no-window') throw new Error('У приложения нет обычного окна. Закрой его через собственное меню в системном трее.');
  throw new Error('Приложение не закрылось штатно. Возможно, у него есть несохранённые данные или диалог подтверждения.');
});

handle('updates:check', async () => {
  if (!app.isPackaged) return { status: 'development', message: 'Проверка обновлений доступна в установленной версии.' };
  if (!autoUpdater) throw new Error('Модуль обновления не загрузился.');
  const result = await autoUpdater.checkForUpdates();
  return { status: result?.updateInfo ? 'checking' : 'checking', version: app.getVersion() };
});
handle('updates:download', async () => {
  if (!updaterAvailable || !autoUpdater) throw new Error('Сначала проверь наличие новой версии.');
  await autoUpdater.downloadUpdate();
  return { status: 'downloading' };
});
handle('updates:install', () => {
  if (!updaterDownloaded || !autoUpdater) throw new Error('Обновление ещё не скачано.');
  autoUpdater.quitAndInstall();
  return { status: 'installing' };
});
handle('app:quit', () => {
  app.quit();
  return { closed: true };
});



function safeSkinId(value) {
  const id = String(value || '');
  if (!/^skin_[a-f0-9-]{36}_[a-zA-Z0-9а-яА-Я_-]{1,40}\.png$/i.test(id)) throw new Error('Некорректный идентификатор скина.');
  return id;
}
function readPngSkin(file) {
  const data = fs.readFileSync(file);
  if (data.length < 24 || data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Файл скина не является корректным PNG.');
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20);
  if (!((width === 64 && (height === 32 || height === 64)) || (width === 128 && (height === 64 || height === 128)))) {
    throw new Error('Поддерживаются размеры 64×32, 64×64, 128×64 и 128×128.');
  }
  return { data, width, height };
}
function skinSelectionPath() { return path.join(paths().skins, 'selection.json'); }
function readSkinSelection() {
  try { return JSON.parse(fs.readFileSync(skinSelectionPath(), 'utf8')).id || null; } catch { return null; }
}
function writeSkinSelection(id) {
  fs.writeFileSync(skinSelectionPath(), JSON.stringify({ id }, null, 2), 'utf8');
}
function listSkinLibrary() {
  const dir = paths().skins;
  fs.mkdirSync(dir, { recursive: true });
  const selectedId = readSkinSelection();
  const items = fs.readdirSync(dir).filter(name => /^skin_[a-f0-9-]{36}_[a-zA-Z0-9а-яА-Я_-]{1,40}\.png$/i.test(name)).map(name => {
    try {
      const file = path.join(dir, name);
      const { width, height } = readPngSkin(file);
      return { id: name, name: name.replace(/^skin_[a-f0-9-]+_?/i, '').replace(/\.png$/i, '') || 'Мой скин', width, height, selected: name === selectedId };
    } catch { return null; }
  }).filter(Boolean);
  return { items, selectedId };
}
function getSelectedSkin() {
  const dir = paths().skins;
  let id = readSkinSelection();
  if (!id && fs.existsSync(path.join(dir, 'selected.png'))) {
    const legacy = path.join(dir, 'selected.png');
    try {
      readPngSkin(legacy);
      id = 'skin_' + crypto.randomUUID() + '_imported.png';
      fs.copyFileSync(legacy, path.join(dir, id));
      writeSkinSelection(id);
    } catch {}
  }
  if (!id) return { exists: false };
  const safeId = safeSkinId(id);
  const file = path.join(dir, safeId);
  if (!fs.existsSync(file)) return { exists: false };
  const { data, width, height } = readPngSkin(file);
  return { exists: true, id: safeId, name: safeId.replace(/^skin_[a-f0-9-]+_?/i, '').replace(/\.png$/i, ''), width, height, dataUrl: 'data:image/png;base64,' + data.toString('base64') };
}
handle('skin:get', getSelectedSkin);
handle('skin:list', listSkinLibrary);
handle('skin:choose', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Добавить скин в библиотеку StickLauncher',
    properties: ['openFile'],
    filters: [{ name: 'Minecraft skin (PNG)', extensions: ['png'] }]
  });
  if (result.canceled || !result.filePaths[0]) return { library: listSkinLibrary(), selected: getSelectedSkin() };
  const source = result.filePaths[0], stat = fs.statSync(source);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) throw new Error('PNG должен быть меньше 2 МБ.');
  const { width, height } = readPngSkin(source);
  const original = path.basename(source, path.extname(source)).replace(/[^a-zA-Z0-9а-яА-Я_-]/g, '_').slice(0, 40) || 'skin';
  const id = 'skin_' + crypto.randomUUID() + '_' + original + '.png';
  fs.copyFileSync(source, path.join(paths().skins, id));
  writeSkinSelection(id);
  return { library: listSkinLibrary(), selected: getSelectedSkin(), added: id };
});
handle('skin:select', (id) => {
  const safeId = safeSkinId(id);
  const file = path.join(paths().skins, safeId);
  if (!fs.existsSync(file)) throw new Error('Скин не найден в библиотеке.');
  readPngSkin(file);
  writeSkinSelection(safeId);
  return { library: listSkinLibrary(), selected: getSelectedSkin() };
});
handle('skin:delete', (id) => {
  const safeId = safeSkinId(id), file = path.join(paths().skins, safeId);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  if (readSkinSelection() === safeId) writeSkinSelection(null);
  return { library: listSkinLibrary(), selected: getSelectedSkin() };
});
handle('skin:clear', () => { writeSkinSelection(null); return { exists: false }; });

handle('skin:tlauncher-import', async (nickname) => {
  const clean = String(nickname || '').trim();
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(clean)) throw new Error('Введи корректный никнейм TLauncher (3–16 символов: латиница, цифры и _).');
  const profileUrl = 'https://auth.tlauncher.org/skin/profile/texture/login/' + encodeURIComponent(clean);
  let skinUrl = '';
  try {
    const profileResponse = await fetch(profileUrl, { headers: { 'User-Agent': 'StickLauncher/0.2.5' }, signal: AbortSignal.timeout(15000) });
    if (profileResponse.ok) {
      const profile = await profileResponse.json();
      skinUrl = profile?.SKIN?.url || profile?.skin?.url || '';
    }
  } catch { /* use public texture URL fallback */ }
  if (!skinUrl) skinUrl = 'https://auth.tlauncher.org/skin/fileservice/skins/skin_' + encodeURIComponent(clean) + '.png';
  const parsed = new URL(skinUrl);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'auth.tlauncher.org') throw new Error('TLauncher вернул неподдерживаемый адрес текстуры.');
  const response = await fetch(parsed.href, { headers: { 'User-Agent': 'StickLauncher/0.2.5' }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('Скин не найден. Проверь никнейм и убедись, что скин уже установлен в профиле TLauncher.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > 2 * 1024 * 1024) throw new Error('Файл скина слишком большой.');
  const tempFile = path.join(paths().skins, '.tlauncher-import-' + crypto.randomUUID() + '.png');
  fs.writeFileSync(tempFile, bytes);
  let dimensions;
  try { dimensions = readPngSkin(tempFile); } catch (error) { fs.rmSync(tempFile, { force: true }); throw error; }
  const id = 'skin_' + crypto.randomUUID() + '_' + clean + '.png';
  fs.renameSync(tempFile, path.join(paths().skins, id));
  writeSkinSelection(id);
  return { library: listSkinLibrary(), selected: getSelectedSkin(), nickname: clean, width: dimensions.width, height: dimensions.height };
});


const AUDIO_EXTENSIONS = new Set(['.mp3','.wav','.ogg','.m4a','.flac']);
function listMusic() {
  const dir = paths().music;
  fs.mkdirSync(dir, { recursive: true });
  return fs.readdirSync(dir).filter(name => /^track_[a-f0-9-]{36}_[a-zA-Z0-9а-яА-Я _-]{1,48}\.(mp3|wav|ogg|m4a|flac)$/i.test(name)).map(name => {
    const file = path.join(dir, name), stat = fs.statSync(file);
    return { id: name, name: name.replace(/^track_[a-f0-9-]+_?/i, '').replace(/\.[^.]+$/, ''), size: stat.size };
  }).sort((a,b) => a.name.localeCompare(b.name));
}
handle('music:list', listMusic);
handle('music:choose', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Добавить свою музыку',
    properties: ['openFile'],
    filters: [{ name: 'Audio', extensions: ['mp3','wav','ogg','m4a','flac'] }]
  });
  if (result.canceled || !result.filePaths[0]) return listMusic();
  const source = result.filePaths[0], stat = fs.statSync(source), ext = path.extname(source).toLowerCase();
  if (!AUDIO_EXTENSIONS.has(ext) || stat.size > 30 * 1024 * 1024) throw new Error('Поддерживаются MP3, WAV, OGG, M4A и FLAC до 30 МБ.');
  const base = path.basename(source, ext).replace(/[^a-zA-Z0-9а-яА-Я _-]/g, '_').slice(0, 48) || 'track';
  const id = 'track_' + crypto.randomUUID() + '_' + base + ext;
  fs.copyFileSync(source, path.join(paths().music, id));
  return listMusic();
});
handle('music:read', (id) => {
  const name = String(id || '');
  if (!/^track_[a-f0-9-]{8,80}_[a-zA-Z0-9а-яА-Я _-]{1,48}\.(mp3|wav|ogg|m4a|flac)$/i.test(name)) throw new Error('Некорректный идентификатор аудио.');
  const file = path.join(paths().music, name);
  if (!fs.existsSync(file)) throw new Error('Трек не найден.');
  const ext = path.extname(file).toLowerCase();
  const mime = ({'.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4','.flac':'audio/flac'})[ext];
  const data = fs.readFileSync(file);
  if (data.length > 30 * 1024 * 1024) throw new Error('Файл слишком большой.');
  return { name: path.basename(file, ext), dataUrl: 'data:' + mime + ';base64,' + data.toString('base64') };
});
handle('music:delete', (id) => {
  const name = String(id || '');
  if (!/^track_[a-f0-9-]{8,80}_[a-zA-Z0-9а-яА-Я _-]{1,48}\.(mp3|wav|ogg|m4a|flac)$/i.test(name)) throw new Error('Некорректный идентификатор аудио.');
  const file = path.join(paths().music, name);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  return listMusic();
});
handle('i18n:list', async () => {
  const manifest = await fetchJson('https://raw.githubusercontent.com/smerk3r/su-35/main/launcher/lang/manifest.json');
  if (!Array.isArray(manifest.languages)) throw new Error('Манифест языков имеет неверный формат.');
  return manifest.languages.filter(item => /^[a-z]{2,3}(-[A-Z]{2})?$/.test(item.code) && typeof item.name === 'string');
});
handle('i18n:pack', async (code) => {
  const clean = String(code || '');
  if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(clean)) throw new Error('Некорректный код языка.');
  return fetchJson('https://raw.githubusercontent.com/smerk3r/su-35/main/launcher/lang/' + clean + '.json');
});


handle('skin:launch-tlauncher', async () => {
  if (process.platform !== 'win32') {
    await shell.openExternal('https://tlauncher.org/');
    return { opened: false, message: 'Открыл официальный сайт TLauncher.' };
  }
  const candidates = [
    path.join(app.getPath('appData'), '.tlauncher', 'TLauncher.exe'),
    path.join(app.getPath('appData'), 'TLauncher', 'TLauncher.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'TLauncher', 'TLauncher.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'TLauncher', 'TLauncher.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'TLauncher', 'TLauncher.exe')
  ];
  const executable = candidates.find(file => file && fs.existsSync(file));
  if (!executable) {
    await shell.openExternal('https://tlauncher.org/');
    return { opened: false, message: 'TLauncher не найден. Открыл официальный сайт.' };
  }
  const error = await shell.openPath(executable);
  if (error) throw new Error(error);
  return { opened: true, message: 'TLauncher открыт. Войди в свой аккаунт и запускай версию с отметкой TL.' };
});

handle('companion:open', () => { createCompanionWindow(); return { opened: true }; });
handle('companion:data', () => {
  const state = readState(), build = selectedBuild(state);
  const root = build ? instancePath(build.id) : paths().root;
  const screenshotsDir = path.join(root, 'screenshots');
  fs.mkdirSync(screenshotsDir, { recursive: true });
  const screenshots = fs.readdirSync(screenshotsDir, { withFileTypes: true })
    .filter(entry => entry.isFile() && /\.(png|jpe?g)$/i.test(entry.name))
    .map(entry => { const full = path.join(screenshotsDir, entry.name), stat = fs.statSync(full); return { name: entry.name, path: full, size: stat.size, modifiedAt: stat.mtime.toISOString() }; })
    .sort((a,b) => b.modifiedAt.localeCompare(a.modifiedAt)).slice(0, 60);
  const logs = ['minecraft-game.log','minecraft-launcher.log'].map(name => {
    const file = path.join(paths().logs, name); let content = '';
    try { const stat = fs.statSync(file), fd = fs.openSync(file,'r'), length = Math.min(stat.size,160000), buffer = Buffer.alloc(length); fs.readSync(fd,buffer,0,length,Math.max(0,stat.size-length)); fs.closeSync(fd); content = buffer.toString('utf8'); } catch {}
    return { name, content };
  });
  return { build: build ? { name:build.name, version:build.version, loader:build.loader } : null, running:[...runningGames.values()], screenshots, screenshotsDir, logsDir:paths().logs, logs };
});
handle('companion:open-folder', async folder => {
  const state = readState(), build = selectedBuild(state);
  const allowed = { screenshots:path.join(instancePath(build.id),'screenshots'), logs:paths().logs, instance:instancePath(build.id) };
  const target = allowed[folder]; if (!target) throw new Error('Неизвестная папка Companion.');
  fs.mkdirSync(target,{recursive:true}); const error = await shell.openPath(target); if (error) throw new Error(error); return true;
});
