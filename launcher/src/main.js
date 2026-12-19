const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

let mainWindow;
const PRODUCT_DIR = 'SU35 Client';
const LEGACY_USER_DATA = app.getPath('userData');
const PRODUCT_DATA_ROOT = path.join(app.getPath('appData'), PRODUCT_DIR);

// Keep all persistent SU35 data together and outside the install directory.
app.setPath('userData', PRODUCT_DATA_ROOT);

function paths() {
  const root = PRODUCT_DATA_ROOT;
  return {
    root,
    instances: path.join(root, 'instances'),
    backups: path.join(root, 'backups'),
    downloads: path.join(root, 'downloads'),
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
      sounds: false,
      compactMode: false,
      closeToTray: false,
      gameDirectory: path.join(app.getPath('appData'), '.minecraft'),
      memoryMb: 4096,
      fullscreen: false
    },
    selectedBuildId: 'default',
    builds: [{ id: 'default', name: 'Default', version: '1.21.11', loader: 'Fabric', createdAt: new Date().toISOString() }]
  };
}

function ensureLayout(state) {
  const p = paths();
  for (const directory of [p.root, p.instances, p.backups, p.downloads, p.logs]) {
    fs.mkdirSync(directory, { recursive: true });
  }

  const guidePath = path.join(p.root, 'README.txt');
  if (!fs.existsSync(guidePath)) {
    fs.writeFileSync(guidePath, [
      'SU35 CLIENT — ПАПКА ДАННЫХ',
      '',
      'settings.json       — настройки и профиль клиента',
      'instances\\<id>\\mods — моды конкретной сборки (.jar)',
      'instances\\<id>\\config — конфигурация конкретной сборки',
      'backups             — резервные копии',
      'downloads           — загруженные файлы',
      'logs                — журналы работы',
      '',
      'Папка программы устанавливается отдельно. Не удаляйте эту папку, если хотите сохранить моды и сборки.'
    ].join('\\r\\n'), 'utf8');
  }

  for (const build of state.builds) {
    const dir = instancePath(build.id);
    fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'config'), { recursive: true });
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

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 650,
    backgroundColor: '#08090b',
    title: 'SU35 CLIENT',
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
    mods: listModsFor(state.selectedBuildId),
    instanceRoot: p.instances,
    storagePaths: {
      root: p.root,
      instances: p.instances,
      currentBuild,
      currentMods: path.join(currentBuild, 'mods'),
      backups: p.backups,
      downloads: p.downloads,
      logs: p.logs
    }
  };
});

handle('state:update-settings', (patch) => {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Некорректные настройки.');
  const state = readState();
  const allowed = ['animations', 'sounds', 'compactMode', 'closeToTray', 'memoryMb', 'fullscreen'];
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
  // SU35 0.1.0 does not collect Microsoft credentials; the profile remains clearly local.
  state.profile.accountType = 'Локальный профиль';
  return writeState(state).profile;
});

handle('build:select', (id) => {
  const state = readState();
  if (!state.builds.some(b => b.id === id)) throw new Error('Сборка не найдена.');
  state.selectedBuildId = id;
  writeState(state);
  return { build: selectedBuild(state), mods: listModsFor(id) };
});

handle('build:create', (name) => {
  const clean = String(name || '').trim().slice(0, 32);
  if (!clean) throw new Error('Введи название сборки.');
  const state = readState();
  const id = `build_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const build = { id, name: clean, version: '1.21.11', loader: 'Fabric', createdAt: new Date().toISOString() };
  state.builds.push(build);
  state.selectedBuildId = id;
  writeState(state);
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

handle('build:delete', (id) => {
  const state = readState();
  if (state.builds.length <= 1) throw new Error('Нельзя удалить последнюю сборку.');
  if (!state.builds.some(b => b.id === id)) throw new Error('Сборка не найдена.');
  fs.rmSync(instancePath(id), { recursive: true, force: true });
  state.builds = state.builds.filter(b => b.id !== id);
  if (state.selectedBuildId === id) state.selectedBuildId = state.builds[0].id;
  writeState(state);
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
  if (!['https://www.minecraft.net/download', 'https://www.minecraft.net/'].includes(url)) throw new Error('Этот адрес не разрешён.');
  return shell.openExternal(url);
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