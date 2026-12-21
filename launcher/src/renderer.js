const $ = selector => document.querySelector(selector);
const root = $('#main-view');
const modalRoot = $('#modal-root');
const toastRoot = $('#toast-root');
let appState = null;
let activeScreen = 'home';
let settingsCategory = 'Общие';
let playBusy = false;
let gameState = { status: 'idle' };
let modrinthResults = [];
let workspaceType = 'mod';
let startupEntries = [];
let processEntries = [];
let versionsList = [];
let updateState = { status: 'idle' };
let languageOptions = [{ code: 'ru', name: 'Русский' }, { code: 'en', name: 'English' }];
let languagePack = { strings: {} };
let selectedSkin = { exists: false };
let skinLibrary = { items: [], selectedId: null };
let skinTab = 'mine';
let musicTracks = [];
let currentMusicName = 'Ничего не выбрано';
const originalTextNodes = new WeakMap();
const originalAttributes = new WeakMap();

const screenNames = { home: 'Главная', builds: 'Сборки', mods: 'Моды', settings: 'Настройки', profile: 'Профиль', skins: 'Скины', music: 'Музыка', system: 'Система' };
const categories = ['Общие', 'Minecraft', 'Производительность', 'Интерфейс', 'Аккаунт', 'Сборки', 'Обновления', 'Дополнительно'];
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function callApi(method, ...args) {
  const result = await window.su35[method](...args);
  if (!result?.ok) throw new Error(result?.error || 'Операция не выполнена.');
  return result.data;
}

function toast(message, type = 'ok') {
  const item = document.createElement('div');
  item.className = `toast ${type === 'error' ? 'error' : ''}`;
  item.textContent = message;
  toastRoot.append(item);
  setTimeout(() => item.remove(), 3400);
}

function playUiSound() {
  if (!appState?.settings?.sounds) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine'; oscillator.frequency.value = 720;
    gain.gain.setValueAtTime(0.018, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.045);
    oscillator.connect(gain); gain.connect(ctx.destination);
    oscillator.start(); oscillator.stop(ctx.currentTime + 0.05);
    oscillator.onended = () => ctx.close();
  } catch { /* audio is optional */ }
}

function activeBuild() {
  return appState.builds.find(build => build.id === appState.selectedBuildId) || appState.builds[0];
}

function applyLanguage(scope = document.body) {
  const strings = languagePack?.strings || {};
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (!originalTextNodes.has(node)) originalTextNodes.set(node, node.nodeValue);
    const original = originalTextNodes.get(node);
    const trimmed = original.trim();
    if (!trimmed) continue;
    const translated = strings[trimmed];
    node.nodeValue = translated ? original.replace(trimmed, translated) : original;
  }
  scope.querySelectorAll?.('[title], [placeholder], [aria-label]').forEach(element => {
    let saved = originalAttributes.get(element);
    if (!saved) { saved = {}; originalAttributes.set(element, saved); }
    for (const attr of ['title', 'placeholder', 'aria-label']) {
      if (!element.hasAttribute(attr)) continue;
      if (!(attr in saved)) saved[attr] = element.getAttribute(attr);
      const original = saved[attr];
      element.setAttribute(attr, strings[original] || original);
    }
  });
}

async function loadLanguagePack(code) {
  if (code === 'ru') { languagePack = { strings: {} }; return; }
  try {
    const pack = await callApi('getLanguagePack', code);
    languagePack = pack && typeof pack.strings === 'object' ? pack : { strings: {} };
  } catch {
    languagePack = { strings: {} };
    toast('Пакет выбранного языка пока недоступен. Используется русский.', 'error');
  }
}

function updateShell() {
  const nickname = appState?.profile?.nickname || 'Player';
  $('#top-profile-name').textContent = nickname;
  const versionBadge = $('#sidebar-app-version');
  if (versionBadge) versionBadge.textContent = `v${appState?.appVersion || '—'}`;
  $('#avatar-mini').textContent = nickname.slice(0, 1).toUpperCase();
  $('#topbar-section').textContent = screenNames[activeScreen] || 'Главная';
  $('#status-build').textContent = `Сборка: ${activeBuild()?.name || '—'}`;
  document.body.classList.toggle('no-animations', appState?.settings?.animations === false);
  document.body.classList.toggle('compact-mode', Boolean(appState?.settings?.compactMode));
  document.querySelectorAll('.nav-item').forEach(button => button.classList.toggle('active', button.dataset.screen === activeScreen));
}

function nav(screen) {
  if (!screenNames[screen]) return;
  if (activeScreen === screen) return;
  playUiSound();
  root.classList.remove('entering');
  root.classList.add('leaving');
  setTimeout(() => {
    activeScreen = screen;
    updateShell();
    renderScreen();
    root.classList.remove('leaving');
    root.classList.add('entering');
    if (screen === 'system') loadSystemLists();
  }, appState?.settings?.animations === false ? 0 : 120);
}

async function loadSystemLists() {
  const [startupResult, processResult] = await Promise.allSettled([
    callApi('listStartup'),
    callApi('listProcesses')
  ]);
  if (startupResult.status === 'fulfilled') startupEntries = startupResult.value.items || [];
  if (processResult.status === 'fulfilled') processEntries = processResult.value || [];
  if (activeScreen === 'system') renderScreen();
  const errors = [startupResult, processResult].filter(result => result.status === 'rejected');
  if (errors.length) toast(errors.map(result => result.reason?.message || 'Ошибка системного списка').join(' · '), 'error');
}

function pageHead(kicker, title, subtitle, action = '') {
  return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1 class="page-title">${title}</h1><p class="page-subtitle">${subtitle}</p></div>${action}</div>`;
}

function switchHtml(key, checked, label) {
  return `<button class="switch interactive ${checked ? 'on' : ''}" role="switch" aria-checked="${checked}" aria-label="${escapeHtml(label)}" data-action="toggle-setting" data-key="${key}"></button>`;
}

function infoTile(label, value, foot) {
  return `<div class="panel info-tile"><div class="tile-label">${label}</div><div class="tile-value">${escapeHtml(value)}</div><div class="tile-foot">${foot}</div></div>`;
}

function renderHome() {
  const build = activeBuild();
  const gameActive = gameState.status === 'starting' || gameState.status === 'running';
  const playLabel = gameState.status === 'running' ? 'ВЫ УЖЕ В ИГРЕ' : gameState.status === 'starting' ? 'ЗАПУСК...' : 'PLAY';
  const playStatus = gameState.status === 'running' ? 'Minecraft уже запущен · второй запуск заблокирован' : gameState.status === 'starting' ? 'Minecraft загружается...' : `Готов к запуску · ${build.version} · ${build.loader}`;
  const mods = appState.mods || [];
  const enabledMods = mods.filter(mod => mod.enabled).length;
  return `<div class="home-layout">
    <div class="home-top"><div><div class="eyebrow">ПАНЕЛЬ УПРАВЛЕНИЯ</div><h1 class="page-title">С возвращением, ${escapeHtml(appState.profile.nickname)}.</h1></div><div class="build-tag">АКТИВНАЯ СБОРКА · ${escapeHtml(build.name)}</div></div>
    <section class="hero-card"><img class="hero-photo" src="https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=1800&q=85" alt="" fetchpriority="high"><div class="hero-shade"></div><div class="hero-content"><div class="hero-kicker">YOUR GAME. YOUR RULES.</div><div class="hero-title">StickLauncher</div><div class="hero-sub">MINECRAFT CLIENT</div><button class="play-btn interactive" data-action="play" ${gameActive ? 'disabled' : ''}><span class="play-triangle">▶</span><span id="play-label">${playLabel}</span></button><div class="play-status" id="play-status">${escapeHtml(playStatus)}</div><div class="hero-foot"><span><i class="status-dot"></i><b>КЛИЕНТ ГОТОВ</b></span><span>StickLauncher <b>v${escapeHtml(appState.appVersion || '—')}</b></span><span>MINECRAFT <b>${escapeHtml(build.version)}</b></span><span>ЗАГРУЗЧИК <b>${escapeHtml(build.loader)}</b></span></div></div></section>
    <div class="home-info-grid">${infoTile('ВЫБРАННАЯ СБОРКА', build.name, `${escapeHtml(build.version)} · ${escapeHtml(build.loader)}`)}${infoTile('УСТАНОВЛЕННЫЕ МОДЫ', `${mods.length}`, `${enabledMods} активно`)}${infoTile('АККАУНТ', appState.profile.accountType, 'Авторизация через официальный лаунчер')}</div><section class="photo-strip"><article class="photo-tile"><img src="https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=900&q=80" alt="" loading="lazy"><span>ИССЛЕДУЙ МИРЫ</span></article><article class="photo-tile"><img src="https://images.unsplash.com/photo-1519681393784-d120267933ba?auto=format&fit=crop&w=900&q=80" alt="" loading="lazy"><span>СОЗДАЙ СВОЮ СБОРКУ</span></article><article class="photo-tile"><img src="https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=900&q=80" alt="" loading="lazy"><span>ВРЕМЯ ИГРАТЬ</span></article></section>
  </div>`;
}

function buildAvatarMarkup(build) {
  if (build.avatarDataUrl) return '<img class="build-avatar-image" src="' + escapeHtml(build.avatarDataUrl) + '" alt="Аватарка сборки">';
  const symbols = { stickman: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="15" r="7" fill="none" stroke="currentColor" stroke-width="4"/><path d="M32 23v19m0-12-13 11m13-11 13 11m-13 1-10 15m10-15 10 15" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="m21 6 4-4 7 4 7-4 4 4" fill="none" stroke="#f1c27d" stroke-width="3" stroke-linecap="round"/></svg>', diamond: '◆', forest: '♣', nether: '✦', ocean: '≈', redstone: '⌁' };
  return '<span class="build-avatar-preset">' + (symbols[build.avatarPreset || 'stickman'] || symbols.stickman) + '</span>';
}

function renderBuilds() {
  const cards = appState.builds.map(build => {
    const selected = build.id === appState.selectedBuildId;
    return `<article class="panel build-card interactive ${selected ? 'selected' : ''}" data-action="select-build" data-id="${escapeHtml(build.id)}">
      <div class="build-cover"><img src="https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=900&q=75" alt="" loading="lazy"><div class="build-cover-shade"></div><div class="build-avatar">${buildAvatarMarkup(build)}</div>${selected ? '<span class="selected-pill">ВЫБРАНА</span>' : '<span class="muted" style="font-size:9px">СБОРКА</span>'}</div>
      <div class="build-name">${escapeHtml(build.name)}</div><div class="build-meta">Minecraft ${escapeHtml(build.version)} · ${escapeHtml(build.loader)}</div>
      <div class="build-stats"><span>Папка: ${escapeHtml(build.id)}</span><span>Отдельные моды и настройки</span></div>
      <div class="build-actions">
        <button class="primary-btn interactive" data-action="open-build-workspace" data-id="${escapeHtml(build.id)}">Открыть сборку</button>
        <button class="outline-btn interactive" data-action="rename-build" data-id="${escapeHtml(build.id)}">Переименовать</button>
        <button class="outline-btn interactive" data-action="copy-build" data-id="${escapeHtml(build.id)}">Копировать</button>
        <button class="outline-btn interactive" data-action="build-settings" data-id="${escapeHtml(build.id)}">Настройки</button>
        <button class="outline-btn interactive" data-action="choose-build-avatar" data-id="${escapeHtml(build.id)}">Загрузить аватарку</button>
        <div class="build-avatar-presets">
          <button class="avatar-preset-button interactive ${(build.avatarPreset || 'stickman') === 'stickman' && !build.avatarDataUrl ? 'active' : ''}" data-action="set-build-avatar" data-id="${escapeHtml(build.id)}" data-preset="stickman" title="Stickman">S</button>
          <button class="avatar-preset-button interactive ${build.avatarPreset === 'diamond' && !build.avatarDataUrl ? 'active' : ''}" data-action="set-build-avatar" data-id="${escapeHtml(build.id)}" data-preset="diamond" title="Алмаз">◆</button>
          <button class="avatar-preset-button interactive ${build.avatarPreset === 'forest' && !build.avatarDataUrl ? 'active' : ''}" data-action="set-build-avatar" data-id="${escapeHtml(build.id)}" data-preset="forest" title="Лес">♣</button>
          <button class="avatar-preset-button interactive ${build.avatarPreset === 'nether' && !build.avatarDataUrl ? 'active' : ''}" data-action="set-build-avatar" data-id="${escapeHtml(build.id)}" data-preset="nether" title="Незер">✦</button>
          <button class="avatar-preset-button interactive ${build.avatarPreset === 'ocean' && !build.avatarDataUrl ? 'active' : ''}" data-action="set-build-avatar" data-id="${escapeHtml(build.id)}" data-preset="ocean" title="Океан">≈</button>
          <button class="avatar-preset-button interactive ${build.avatarPreset === 'redstone' && !build.avatarDataUrl ? 'active' : ''}" data-action="set-build-avatar" data-id="${escapeHtml(build.id)}" data-preset="redstone" title="Редстоун">⌁</button>
        </div>
        ${appState.builds.length > 1 ? `<button class="danger-btn interactive" data-action="delete-build" data-id="${escapeHtml(build.id)}">Удалить</button>` : ''}
      </div>
    </article>`;
  }).join('');
  return `${pageHead('БИБЛИОТЕКА ПРОФИЛЕЙ', 'Твои сборки', 'Открой сборку, чтобы управлять её модами и параметрами независимо.', '<button class="primary-btn interactive" data-action="create-build">＋ Создать сборку</button>')}<div class="grid-two">${cards}</div>`;
}

function renderMods() {
  const type = ['mod', 'shader', 'resourcepack'].includes(workspaceType) ? workspaceType : 'mod';
  const build = activeBuild();
  const isMod = type === 'mod';
  const title = isMod ? 'Моды' : type === 'shader' ? 'Шейдеры' : 'Ресурс-паки';
  const description = isMod
    ? 'Устанавливай моды Modrinth, включай, отключай и удаляй их.'
    : type === 'shader'
      ? 'Находи шейдеры Modrinth и устанавливай их прямо в выбранную сборку.'
      : 'Находи ресурс-паки Modrinth и устанавливай их прямо в выбранную сборку.';
  const folderName = isMod ? 'mods' : type === 'shader' ? 'shaderpacks' : 'resourcepacks';
  const installed = isMod ? (appState.mods || []) : type === 'shader' ? (appState.shaderpacks || []) : (appState.resourcepacks || []);
  const enabled = isMod ? installed.filter(item => item.enabled).length : installed.length;
  const tabs = [
    ['mod', '▦', 'Моды'],
    ['shader', '✧', 'Шейдеры'],
    ['resourcepack', '▧', 'Ресурс-паки']
  ].map(([key, icon, label]) => `<button class="asset-tab interactive ${type === key ? 'active' : ''}" data-action="switch-build-assets" data-type="${key}"><span>${icon}</span>${label}</button>`).join('');
  const list = installed.length ? installed.map((item, index) => {
    if (isMod) return `<div class="panel mod-row">
      <div class="mod-icon mod-file-mark">JAR</div><div class="mod-info"><b>${escapeHtml(item.fileName)}</b><small>${(item.size / 1024).toFixed(0)} KB · ${item.enabled ? 'Активен' : 'Отключён'}</small></div>
      <span class="compat">${escapeHtml(item.compatibility)}</span>
      <button class="outline-btn interactive" data-action="mod-info" data-index="${index}">Инфо</button>
      <button class="outline-btn interactive" data-action="delete-mod" data-name="${escapeHtml(item.storedName)}">Удалить</button>
      <button class="switch interactive ${item.enabled ? 'on' : ''}" role="switch" aria-checked="${item.enabled}" aria-label="${item.enabled ? 'Отключить' : 'Включить'} мод" data-action="toggle-mod" data-name="${escapeHtml(item.storedName)}"></button>
    </div>`;
    const mark = type === 'shader' ? 'SHD' : 'RP';
    return `<div class="panel mod-row">
      <div class="mod-icon mod-file-mark">${mark}</div><div class="mod-info"><b>${escapeHtml(item.fileName)}</b><small>${(item.size / 1024).toFixed(0)} KB · Установлен в ${folderName}</small></div>
      <button class="outline-btn interactive" data-action="delete-asset" data-type="${type}" data-name="${escapeHtml(item.storedName)}">Удалить</button>
    </div>`;
  }).join('') : `<div class="panel empty-state"><h3>Пока ничего не установлено</h3><p>${isMod ? 'Найди мод в каталоге Modrinth ниже.' : type === 'shader' ? 'Найди шейдер в каталоге ниже — он попадёт в shaderpacks.' : 'Найди ресурс-пак в каталоге ниже — он попадёт в resourcepacks.'}</p><button class="outline-btn interactive" data-action="${isMod ? 'open-mods-folder' : 'open-assets-folder'}" data-type="${type}">Открыть папку</button></div>`;
  const hits = modrinthResults.length ? modrinthResults.map(project => `<article class="panel discover-card">
    <div class="discover-art">${project.icon ? `<img class="discover-icon" src="${escapeHtml(project.icon)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove();this.parentElement.classList.add('no-image')">` : ''}<span>${escapeHtml(String(project.title || 'MC').slice(0,2).toUpperCase())}</span></div>
    <div class="discover-copy"><b>${escapeHtml(project.title)}</b><p>${escapeHtml(project.description || 'Modrinth project')}</p><small>${Number(project.downloads).toLocaleString('ru-RU')} загрузок · ${escapeHtml(project.author)}</small></div>
    <button class="primary-btn interactive" data-action="install-modrinth" data-project-id="${escapeHtml(project.id)}" data-type="${type}">Установить</button>
  </article>`).join('') : `<div class="panel empty-state discover-empty"><h3>Каталог Modrinth — ${title.toLowerCase()}</h3><p>Показываем проекты для Minecraft ${escapeHtml(build.version)}${isMod ? ' и загрузчика ' + escapeHtml(build.loader) : ''}.</p></div>`;
  return `${pageHead('УПРАВЛЕНИЕ СБОРКОЙ', title, description)}
    <div class="asset-workspace">
      <div class="asset-switcher">${tabs}</div>
      <div class="panel mod-summary"><div><b>${installed.length} ${isMod ? 'модов' : type === 'shader' ? 'шейдеров' : 'ресурс-паков'}</b><small>${isMod ? enabled + ' активно · ' + (installed.length - enabled) + ' отключено' : 'Установлено в отдельную папку этой сборки'}</small></div><span class="build-tag">${escapeHtml(build.name)} · ${escapeHtml(build.version)}</span><button class="outline-btn interactive" data-action="open-assets-folder" data-type="${type}">Папка</button></div>
      <div class="mod-list">${list}</div>
      <section class="discover-section"><div class="discover-head"><div><div class="eyebrow">MODRINTH</div><h2>Каталог ${title.toLowerCase()}</h2><p>Поиск и установка в выбранную сборку. Подходящие версии Minecraft учитываются автоматически.</p></div><div class="modrinth-mark">MODRINTH</div></div>
        <div class="discover-search"><input class="text-input" id="modrinth-query" placeholder="${isMod ? 'Например, Sodium, AppleSkin, Xaero...' : type === 'shader' ? 'Например, Complementary, BSL...' : 'Например, Faithful, Fresh Animations...'}" value=""><button class="primary-btn interactive" data-action="search-modrinth" data-type="${type}">Найти ${title.toLowerCase()}</button></div>
        <div id="modrinth-results" class="discover-list">${hits}</div>
      </section>
      <div class="asset-switcher asset-switcher-bottom">${tabs}</div>
    </div>`;
}

function settingRow(title, description, control) {
  return `<div class="setting-row"><div class="setting-copy"><b>${title}</b><small>${description}</small></div><div class="setting-control">${control}</div></div>`;
}

function renderSettingsContent() {
  const s = appState.settings;
  let body = '';
  if (settingsCategory === 'Общие') {
    const languageOptionsHtml = languageOptions.map(item => `<option value="${escapeHtml(item.code)}" ${s.language === item.code ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('');
    body += settingRow('Язык интерфейса', 'Языковые пакеты обновляются из репозитория StickLauncher; новые пакеты появляются автоматически.', `<select class="select-control" data-action="language-select">${languageOptionsHtml}</select>`);
    body += settingRow('Запуск анимаций', 'Плавные переходы экранов, наведение и пружинящий отклик.', switchHtml('animations', s.animations, 'Анимации'));
    body += settingRow('Звуки интерфейса', 'Тихий системный сигнал при нажатии на элементы.', switchHtml('sounds', s.sounds, 'Звуки интерфейса'));
    body += settingRow('Компактный режим', 'Уменьшает внутренние отступы интерфейса.', switchHtml('compactMode', s.compactMode, 'Компактный режим'));
  } else if (settingsCategory === 'Minecraft') {
    body += settingRow('Папка Minecraft', 'Путь к установленной игре. StickLauncher не изменяет файлы официального лаунчера.', `<button class="outline-btn interactive" data-action="choose-game-directory">Выбрать папку</button>`);
    body += `<div class="folder-box panel"><span>▣</span><div class="folder-path">${escapeHtml(s.gameDirectory)}</div><button class="outline-btn interactive" data-action="open-game-folder">Открыть</button></div>`;
    const versionOptions = versionsList.map(version => `<option value="${escapeHtml(version.id)}" ${activeBuild().version === version.id ? 'selected' : ''}>${escapeHtml(version.id)} · ${version.type === 'release' ? 'Release' : version.type}</option>`).join('');
    body += settingRow('Версия Minecraft', 'Полный список актуальных релизов Mojang. Новые версии появляются автоматически.', `<select class="select-control" data-action="build-version">${versionOptions || `<option value="${escapeHtml(activeBuild().version)}">${escapeHtml(activeBuild().version)}</option>`}</select>`);
    body += settingRow('Загрузчик', 'Fabric устанавливается автоматически при первом запуске сборки.', `<select class="select-control" data-action="build-loader"><option ${activeBuild().loader==='Fabric'?'selected':''}>Fabric</option><option ${activeBuild().loader==='Vanilla'?'selected':''}>Vanilla</option></select>`);
  } else if (settingsCategory === 'Производительность') {
    body += settingRow('Память Java', 'Этот лимит используется при запуске Minecraft из StickLauncher.', `<select class="select-control" data-action="memory-select"><option value="2048" ${s.memoryMb===2048?'selected':''}>2 GB</option><option value="4096" ${s.memoryMb===4096?'selected':''}>4 GB</option><option value="6144" ${s.memoryMb===6144?'selected':''}>6 GB</option><option value="8192" ${s.memoryMb===8192?'selected':''}>8 GB</option><option value="12288" ${s.memoryMb===12288?'selected':''}>12 GB</option></select>`);
    body += `<div class="warning-box">Настройка применяется к запущенной из StickLauncher игре. Убедись, что на компьютере достаточно свободной оперативной памяти.</div>`;
  } else if (settingsCategory === 'Интерфейс') {
    body += settingRow('Полноэкранный режим', 'Переключает окно StickLauncher между оконным и полноэкранным режимом.', switchHtml('fullscreen', s.fullscreen, 'Полноэкранный режим'));
    body += settingRow('Компактный режим', 'Сделает карточки и панели плотнее.', switchHtml('compactMode', s.compactMode, 'Компактный режим'));
  } else if (settingsCategory === 'Аккаунт') {
    body += settingRow('Текущий профиль', 'Локальный никнейм интерфейса. Это не Microsoft-авторизация.', `<button class="outline-btn interactive" data-screen="profile">Открыть профиль</button>`);
    body += `<div class="warning-box">Microsoft OAuth подключается после регистрации приложения StickLauncher и выдачи ему Client ID. Пароль Microsoft не вводится в приложении. Ely.by требует защищённой серверной части для хранения Client Secret.</div>`;
  } else if (settingsCategory === 'Сборки') {
    body += settingRow('Все сборки', 'Папка со всеми профилями StickLauncher.', `<button class="outline-btn interactive" data-action="open-instances-folder">Открыть папку</button>`);
    body += settingRow('Текущая сборка', 'Корневая папка активного профиля: моды и конфигурации.', `<button class="outline-btn interactive" data-action="open-current-build-folder">Открыть папку</button>`);
    body += settingRow('Моды текущей сборки', 'Сюда помещай файлы .jar для выбранного профиля.', `<button class="outline-btn interactive" data-action="open-current-mods-folder">Открыть папку модов</button>`);
    body += settingRow('Количество сборок', 'Создавай независимые профили для разных конфигураций.', `<span class="build-tag">${appState.builds.length}</span>`);
  } else if (settingsCategory === 'Обновления') {
    body += settingRow('Версия клиента', 'Установленная версия StickLauncher.', `<span class="build-tag">v${escapeHtml(appState.appVersion || '—')}</span>`);
    body += settingRow('Автоматически проверять релизы', 'Если включено, StickLauncher проверит GitHub Releases при запуске и сообщит, когда выйдет новая версия. Скачивание начнётся только после твоего подтверждения.', switchHtml('autoUpdates', Boolean(s.autoUpdates), 'Автообновление'));
    const updateLabel = updateState.status === 'available' ? 'Найден релиз v' + updateState.version : updateState.status === 'downloading' ? 'Загрузка ' + updateState.percent + '%' : updateState.status === 'downloaded' ? 'Готово к установке' : updateState.status === 'current' ? 'Установлена последняя версия' : updateState.status === 'checking' ? 'Проверка...' : 'Проверить сейчас';
    body += settingRow('Проверка обновлений', 'Проверяются опубликованные стабильные релизы StickLauncher, а не каждый коммит разработчика.', `<button class="outline-btn interactive" data-action="check-updates">${escapeHtml(updateLabel)}</button>`);
    if (updateState.status === 'available') body += settingRow('Новая версия доступна', 'Скачать установочный пакет? Приложение обновится после отдельного подтверждения.', `<button class="primary-btn interactive" data-action="download-update">Скачать v${escapeHtml(updateState.version)}</button>`);
    if (updateState.status === 'downloaded') body += settingRow('Установить обновление', 'StickLauncher перезапустится и установит уже скачанную версию.', `<button class="primary-btn interactive" data-action="install-update">Перезапустить и обновить</button>`);
    if (updateState.status === 'downloading') body += settingRow('Загрузка обновления', 'Не закрывай приложение, пока пакет загружается.', `<span class="build-tag">${updateState.percent || 0}%</span>`);
  } else {
    body += settingRow('Главная папка StickLauncher', 'Здесь хранятся настройки, сборки, моды, загрузки, резервные копии и логи.', `<button class="primary-btn interactive" data-action="open-data-folder">Открыть папку данных</button>`);
    body += `<div class="storage-path panel"><div class="tile-label">ПУТЬ К ДАННЫМ</div><code>${escapeHtml(appState.storagePaths?.root || '')}</code></div>`;
    body += settingRow('Резервные копии', 'Папка для резервных копий сборок и конфигураций.', `<button class="outline-btn interactive" data-action="open-backups-folder">Открыть</button>`);
    body += settingRow('Загрузки', 'Файлы, которые клиент будет скачивать в будущем.', `<button class="outline-btn interactive" data-action="open-downloads-folder">Открыть</button>`);
    body += settingRow('Логи', 'Журналы работы приложения.', `<button class="outline-btn interactive" data-action="open-logs-folder">Открыть</button>`);
    body += settingRow('Сброс настроек', 'Вернуть параметры интерфейса к значениям по умолчанию.', `<button class="danger-btn interactive" data-action="reset-settings">Сбросить</button>`);
    body += `<div class="warning-box">Папка данных находится отдельно от папки установки. Удаление StickLauncher не удаляет моды, сборки и настройки.</div>`;
  }
  return `<div class="settings-content panel"><h2 class="settings-section-title">${settingsCategory}</h2><p class="settings-section-sub">Параметры StickLauncher</p>${body}</div>`;
}

function renderSettings() {
  const menu = categories.map(category => `<button class="settings-tab interactive ${category === settingsCategory ? 'active' : ''}" data-action="settings-category" data-category="${category}">${category}</button>`).join('');
  return `${pageHead('КОНФИГУРАЦИЯ КЛИЕНТА', 'Настройки', 'Настрой внешний вид и поведение клиента. Изменения сохраняются автоматически.')}<div class="settings-layout"><div class="panel settings-menu">${menu}</div>${renderSettingsContent()}</div>`;
}

function renderProfile() {
  const nickname = appState.profile.nickname;
  const isLocal = String(appState.profile.accountType || '').toLowerCase().includes('лок');
  return `${pageHead('ЛИЧНОЕ ПРОСТРАНСТВО', 'Профиль игрока', 'Выбери тип профиля. Локальный профиль запускает одиночную игру и сервера, разрешающие offline-аккаунты.')}
    <section class="panel profile-panel"><div class="avatar-large">${escapeHtml(nickname.slice(0,1).toUpperCase())}</div><div><div class="profile-heading">${escapeHtml(nickname)}</div><div class="profile-type">${escapeHtml(appState.profile.accountType)} · ${escapeHtml(activeBuild().name)}</div>
      <div class="profile-field"><label class="field-label" for="nickname-input">ИГРОВОЙ НИКНЕЙМ</label><input id="nickname-input" class="text-input" maxlength="16" value="${escapeHtml(nickname)}" placeholder="Player"><button class="primary-btn interactive" style="margin-top:10px" data-action="save-profile">Сохранить профиль</button></div>
    </div></section>
    <div class="account-grid">
      <article class="panel account-option ${isLocal ? 'chosen' : ''}"><div class="account-option-top"><b>Локальный профиль</b><span class="selected-pill">${isLocal ? 'ВЫБРАН' : 'ДОСТУПЕН'}</span></div><p>Без передачи пароля. Подходит для одиночной игры и серверов с поддержкой offline-входа.</p><button class="primary-btn interactive" data-action="choose-local-profile">${isLocal ? 'Выбран' : 'Выбрать локальный'}</button></article>
      <article class="panel account-option"><div class="account-option-top"><b>Microsoft</b><span class="build-tag">ТРЕБУЕТ НАСТРОЙКИ</span></div><p>Официальная авторизация Microsoft. Нужен зарегистрированный StickLauncher ID; лаунчер никогда не попросит пароль в своём окне.</p><button class="outline-btn interactive" data-action="account-setup" data-provider="Microsoft">Настроить вход</button></article>
      <article class="panel account-option"><div class="account-option-top"><b>Ely.by</b><span class="build-tag">ТРЕБУЕТ СЕРВЕР</span></div><p>Вход через Ely.by OAuth. Для безопасного обмена кода нужен Client ID и серверная часть с секретом приложения.</p><button class="outline-btn interactive" data-action="account-setup" data-provider="Ely.by">Настроить вход</button></article>
    </div>
    <div class="warning-box">Локальный аккаунт не является лицензией Minecraft и не даст доступ к серверам, где обязательна проверка лицензии. Для Microsoft / Ely.by пока не показывается ложный статус входа.</div>`;
}

function renderSkins() {
  const tabs = '<div class="skin-tabs"><button class="skin-tab interactive ' + (skinTab === 'mine' ? 'active' : '') + '" data-action="skin-tab-mine">Мои скины</button><button class="skin-tab interactive ' + (skinTab === 'internet' ? 'active' : '') + '" data-action="skin-tab-internet">Из интернета</button></div>';
  if (skinTab === 'internet') {
    return pageHead('ПЕРСОНАЛИЗАЦИЯ', 'Скины игрока', 'Ищи новые образы в каталогах сообщества и добавляй скачанные PNG в свою коллекцию.')
      + tabs
      + '<div class="panel skin-provider-panel skin-internet-panel"><div class="eyebrow">КАТАЛОГИ СООБЩЕСТВА</div><h2>Найти новый скин</h2><p>Открой каталог, скачай PNG-файл и добавь его в раздел «Мои скины».</p>'
      + '<div class="skin-search-row"><input class="text-input" id="skin-query" maxlength="80" placeholder="Например: blue hoodie, astronaut..."><button class="primary-btn interactive" data-action="skin-search">Найти</button></div>'
      + '<div class="skin-sites"><button class="skin-site-card interactive" data-action="skin-site" data-site="namemc"><b>NameMC</b><small>Популярные скины игроков и каталог</small><span>Открыть каталог ↗</span></button><button class="skin-site-card interactive" data-action="skin-site" data-site="planet"><b>Planet Minecraft</b><small>Работы сообщества и подборки</small><span>Открыть каталог ↗</span></button></div>'
      + '<div class="skin-provider-note"><b>Официальный вход через TLauncher</b><p>StickLauncher не запрашивает и не хранит пароль. Нажми «Войти через TLauncher» — откроется установленное приложение TLauncher, где ты авторизуешься напрямую у разработчика. После входа запускай Minecraft с версией, отмеченной значком TL.</p>'
      + '<div class="skin-provider-actions"><button class="primary-btn interactive" data-action="skin-tlauncher-login">Войти через TLauncher</button><button class="outline-btn interactive" data-action="skin-tlauncher-register">Создать аккаунт TLauncher</button><button class="outline-btn interactive" data-action="skin-tlauncher-import">Импортировать публичный скин по нику</button><button class="outline-btn interactive" data-action="skin-tlauncher-guide">Инструкция TLauncher</button></div><small class="skin-provider-hint">Авторизация выполняется только в официальном приложении TLauncher. StickLauncher не получает токен или подтверждение входа: публичный скин по нику — отдельная функция и не является проверкой аккаунта.</small></div></div>';
  }
  const preview = selectedSkin?.exists
    ? '<div class="skin-preview-wrap"><img class="skin-preview-image" src="' + selectedSkin.dataUrl + '" alt="Предпросмотр выбранного скина"><div class="skin-dimensions">' + selectedSkin.width + ' × ' + selectedSkin.height + ' · PNG</div></div>'
    : '<div class="skin-empty-preview"><div class="skin-empty-avatar">35</div><b>Скин ещё не выбран</b><small>Добавь PNG-файл в свою библиотеку.</small></div>';
  const items = (skinLibrary.items || []).map(item => '<article class="skin-library-item ' + (item.selected ? 'selected' : '') + '"><div class="skin-mini-pixel">35</div><div class="skin-library-info"><b>' + escapeHtml(item.name) + '</b><small>' + item.width + ' × ' + item.height + (item.selected ? ' · Выбран' : '') + '</small></div><div class="skin-library-actions"><button class="outline-btn interactive" data-action="skin-select" data-id="' + escapeHtml(item.id) + '">' + (item.selected ? 'Выбран' : 'Выбрать') + '</button><button class="danger-btn interactive" data-action="skin-delete" data-id="' + escapeHtml(item.id) + '" title="Удалить скин">×</button></div></article>').join('');
  return pageHead('ПЕРСОНАЛИЗАЦИЯ', 'Скины игрока', 'Твоя личная коллекция скинов, сохранённая на компьютере.')
    + tabs
    + '<div class="skins-layout"><section class="panel skin-current-panel"><div class="skin-panel-heading"><div><div class="eyebrow">МОИ СКИНЫ</div><h2>Твоя коллекция</h2><p>PNG-файлы хранятся локально и доступны после перезапуска StickLauncher.</p></div><span class="build-tag">' + (skinLibrary.items?.length || 0) + ' файлов</span></div>'
    + preview + '<div class="skin-actions"><button class="primary-btn interactive" data-action="skin-upload">＋ Добавить скин</button></div>'
    + '<div class="skin-library-list">' + (items || '<div class="skin-library-empty">Пока пусто. Добавь свой PNG-скин.</div>') + '</div></section></div>';
}

function renderMusic() {
  const tracks = musicTracks.map(track => '<div class="music-track-row"><div class="music-track-art">♫</div><div class="music-track-info"><b>' + escapeHtml(track.name) + '</b><small>' + (track.size / 1024 / 1024).toFixed(1) + ' MB · На этом устройстве</small></div><button class="primary-btn interactive" data-action="music-play" data-id="' + escapeHtml(track.id) + '">▶</button><button class="danger-btn interactive" data-action="music-delete" data-id="' + escapeHtml(track.id) + '">×</button></div>').join('');
  return pageHead('STICKCLIENT AUDIO', 'Музыка', 'Спокойный фон для игры, своя аудиотека и быстрый поиск музыки в интернете.')
    + '<div class="music-layout"><section class="panel music-player-panel"><div class="music-hero-art"><img src="assets/headphones.svg" alt=""><div><div class="eyebrow">STICKCLIENT PLAYER</div><h2>Твоя музыка</h2><p id="music-current-name">' + escapeHtml(currentMusicName) + '</p></div></div>'
    + '<audio id="music-audio" class="music-audio" controls preload="none"></audio>'
    + '<div class="music-actions"><button class="primary-btn interactive" data-action="music-import">＋ Добавить аудиофайл</button><span class="music-supported">MP3 · WAV · OGG · M4A · FLAC</span></div>'
    + '<div class="music-local-note">Встроенный плеер воспроизводит добавленные тобой аудиофайлы. Музыка из онлайн-сервисов открывается на их официальных страницах.</div></section>'
    + '<section class="panel music-search-panel"><div class="eyebrow">ПОИСК В ИНТЕРНЕТЕ</div><h2>Найти музыку</h2><p>Ищи новые песни и плейлисты без обновления StickLauncher.</p>'
    + '<input class="text-input music-search-input" id="music-query" maxlength="100" placeholder="Название песни, исполнитель или альбом">'
    + '<div class="music-search-buttons"><button class="primary-btn interactive" data-action="music-search-youtube">YouTube Music ↗</button><button class="outline-btn interactive" data-action="music-search-spotify">Spotify ↗</button></div>'
    + '<button class="music-quick-search interactive" data-action="music-search-c418"><span>♫</span><div><b>Спокойная музыка Minecraft</b><small>Найти C418 и атмосферные саундтреки</small></div><span>↗</span></button>'
    + '</section><section class="panel music-library-panel"><div class="music-library-heading"><div><div class="eyebrow">ТВОЯ БИБЛИОТЕКА</div><h2>Мои треки</h2></div><span class="build-tag">' + musicTracks.length + '</span></div>'
    + (tracks || '<div class="music-library-empty">Здесь пока пусто. Добавь музыку с компьютера.</div>') + '</section></div>';
}

function renderSystem() {
  const startup = startupEntries.length ? startupEntries.map(item => {
    const controls = item.editable
      ? `<div class="system-row-actions">${item.enabled
          ? `<button class="outline-btn interactive" data-action="startup-disable" data-id="${escapeHtml(item.id)}">Отключить</button>`
          : `<button class="outline-btn interactive" data-action="startup-enable" data-id="${escapeHtml(item.id)}">Включить</button>`}
        <button class="danger-btn interactive" data-action="startup-remove" data-id="${escapeHtml(item.id)}">Удалить</button></div>`
      : '<span class="build-tag">ТОЛЬКО ПРОСМОТР</span>';
    return `<div class="panel system-row"><div class="system-row-copy"><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.scope || (item.enabled ? 'Автозапуск' : 'Отключено'))} · ${escapeHtml(item.command || '')}</small></div><span class="build-tag">${item.enabled ? 'ВКЛЮЧЕНО' : 'ОТКЛЮЧЕНО'}</span>${controls}</div>`;
  }).join('') : '<div class="panel empty-state"><h3>Записей пока нет</h3><p>Нажми «Обновить список», чтобы прочитать автозапуск Windows.</p></div>';

  const processes = processEntries.length ? processEntries.map(item => {
    const count = item.pids?.length || 0;
    const summary = item.isRunning
      ? `${count} процесс(ов) · ${(item.memory / 1024 / 1024).toFixed(0)} MB · ${escapeHtml(item.path)}`
      : 'Сейчас не запущено · сохранено для автозакрытия';
    const closeToggle = `<button class="switch interactive process-auto-close ${item.autoClose ? 'on' : ''}" role="switch" aria-checked="${Boolean(item.autoClose)}" aria-label="Автозакрытие ${escapeHtml(item.name)}" data-action="toggle-process-autoclose" data-exe="${escapeHtml(item.exeName)}"></button>`;
    const stopButton = item.isRunning
      ? `<button class="danger-btn interactive" data-action="stop-process" data-exe="${escapeHtml(item.exeName)}" data-name="${escapeHtml(item.name)}">Закрыть</button>`
      : '';
    return `<div class="panel system-row"><div class="process-mark">${escapeHtml(item.name.slice(0,2).toUpperCase())}</div><div class="system-row-copy"><b>${escapeHtml(item.name)}</b><small>${summary}</small></div><div class="process-row-actions">${closeToggle}${stopButton}</div></div>`;
  }).join('') : '<div class="panel empty-state"><h3>Поддерживаемые приложения не найдены</h3><p>StickLauncher показывает только браузеры, приложения NVIDIA и несколько обычных программ. Системные службы и процессы драйверов скрыты.</p></div>';

  return `${pageHead('ИНСТРУМЕНТЫ WINDOWS', 'Система', 'Управляй автозапуском и пользовательскими приложениями. StickLauncher закрывает выбранные программы обычным способом, не завершает драйверы и службы Windows.')}
    <div class="panel system-feature"><div><h2>Автозапуск StickLauncher</h2><p>Разрешить StickLauncher запускаться вместе с Windows.</p></div>${switchHtml('startWithWindows', Boolean(appState.settings.startWithWindows), 'Автозапуск StickLauncher')}</div>
    <div class="panel system-feature"><div><h2>Закрывать перед запуском Minecraft</h2><p>Закрывать только приложения, отмеченные переключателем ниже. Приложения запрашивают сохранение данных самостоятельно.</p></div>${switchHtml('autoCloseBeforeLaunch', Boolean(appState.settings.autoCloseBeforeLaunch), 'Закрывать выбранные приложения')}</div>
    <div class="system-section-head"><div><h2>Программы в автозапуске</h2><p>Для пользовательских записей можно включать, отключать и удалять. Записи всех пользователей Windows показаны только для просмотра.</p></div><button class="outline-btn interactive" data-action="refresh-startup">Обновить список</button></div>
    <div class="system-list">${startup}</div>
    <div class="system-section-head"><div><h2>Браузеры и приложения</h2><p>Переключатель справа добавляет приложение в список автозакрытия перед игрой. Кнопка «Закрыть» отправляет обычный запрос закрытия; принудительное завершение не используется.</p></div><button class="outline-btn interactive" data-action="refresh-processes">Обновить список</button></div>
    <div class="system-list">${processes}</div>
    <div class="panel system-exit"><div><b>Закрыть StickLauncher</b><small>Настройки сохраняются автоматически. Игра, если она уже запущена, продолжит работать.</small></div><button class="danger-btn interactive" data-action="quit-app">Закрыть приложение</button></div>`;
}

function renderScreen() {
  if (!appState) return;
  updateShell();
  const views = { home: renderHome, builds: renderBuilds, mods: renderMods, settings: renderSettings, profile: renderProfile, skins: renderSkins, music: renderMusic, system: renderSystem };
  root.innerHTML = (views[activeScreen] || renderHome)();
  applyLanguage(document.body);
  root.querySelectorAll('.interactive').forEach(el => { if (!el.hasAttribute('tabindex') && el.tagName !== 'BUTTON') el.tabIndex = 0; });
}

function modal({ title, message, input = false, value = '', placeholder = '', danger = false, confirmText = 'Подтвердить' }) {
  return new Promise(resolve => {
    modalRoot.innerHTML = `<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(message)}</p>${input ? `<input class="text-input" id="modal-input" maxlength="32" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}">` : ''}<div class="modal-actions"><button class="outline-btn interactive" data-modal="cancel">Отмена</button><button class="${danger ? 'danger-btn' : 'primary-btn'} interactive" data-modal="confirm">${escapeHtml(confirmText)}</button></div></div></div>`;
    const inputEl = $('#modal-input');
    if (inputEl) { inputEl.focus(); inputEl.select(); }
    const finish = result => { modalRoot.innerHTML = ''; resolve(result); };
    modalRoot.querySelector('[data-modal="cancel"]').addEventListener('click', () => finish(null));
    modalRoot.querySelector('[data-modal="confirm"]').addEventListener('click', () => finish(input ? inputEl.value : true));
    modalRoot.querySelector('.modal-backdrop').addEventListener('click', event => { if (event.target.classList.contains('modal-backdrop')) finish(null); });
  });
}

function trashDialogShell(content, extraClass = '') {
  modalRoot.innerHTML = `<div class="modal-backdrop trash-backdrop"><section class="trash-dialog ${extraClass}" role="dialog" aria-modal="true" aria-live="polite">${content}</section></div>`;
}

async function playTrashAnimation(fileName, kind) {
  const safeName = escapeHtml(fileName);
  trashDialogShell(`
    <div class="trash-eyebrow">STICKCLIENT FILE MANAGER</div>
    <h3>Перемещаем в корзину</h3>
    <p class="trash-subtitle">${safeName}</p>
    <div class="trash-stage">
      <div class="trash-file"><span class="trash-file-icon">${kind === 'Мод' ? 'JAR' : kind === 'Шейдер' ? 'SHD' : 'ZIP'}</span><b>${safeName}</b></div>
      <div class="trash-bin"><span class="trash-bin-lid"></span><span class="trash-bin-body">♲</span><small>КОРЗИНА</small></div>
      <span class="trash-fake-cursor" aria-hidden="true"><svg viewBox="0 0 24 30"><path d="M3 2 L3 23 L8.5 17.5 L12.5 27 L16 25.5 L12 16.5 L20 16 Z" fill="#fff" stroke="#15191e" stroke-width="1.5" stroke-linejoin="round"/></svg></span>
    </div>
    <div class="trash-progress"><span></span></div>
    <div class="trash-status">Подготавливаем файл к удалению…</div>
  `, 'is-moving');
  await wait(appState?.settings?.animations === false ? 80 : 1550);
}

function showTrashComplete(message) {
  trashDialogShell(`<div class="trash-result-icon">✓</div><h3>${escapeHtml(message)}</h3><p class="trash-subtitle">Файл удалён из выбранной сборки.</p>`, 'is-complete');
}

function showTrashError(message) {
  trashDialogShell(`<div class="trash-result-icon is-error">!</div><h3>Не удалось удалить файл</h3><p class="trash-subtitle">${escapeHtml(message || 'Попробуй ещё раз.')}</p>`, 'is-error');
}

async function refreshState() {
  appState = await callApi('getState');
  renderScreen();
}

function updatePlayControls() {
  const button = root.querySelector('[data-action="play"]');
  const label = $('#play-label');
  const status = $('#play-status');
  const active = gameState.status === 'starting' || gameState.status === 'running';
  if (button) button.disabled = active || playBusy;
  if (label) label.textContent = gameState.status === 'running' ? 'ВЫ УЖЕ В ИГРЕ' : gameState.status === 'starting' ? 'ЗАПУСК...' : 'PLAY';
  if (status) status.textContent = gameState.status === 'running'
    ? 'Minecraft уже запущен · второй запуск заблокирован'
    : gameState.status === 'starting' ? 'Minecraft загружается...' : 'Готов к запуску';
}

async function doPlay() {
  if (playBusy || gameState.status === 'starting' || gameState.status === 'running') return;
  playBusy = true;
  gameState = { status: 'starting' };
  updatePlayControls();
  const status = $('#play-status');
  try {
    if (status) status.textContent = 'Проверка Java и подготовка файлов игры...';
    const result = await callApi('launchBuild', activeBuild().id);
    toast(result.message);
  } catch (error) {
    gameState = { status: 'idle' };
    if (status) status.textContent = error.message;
    toast(error.message, 'error');
  } finally {
    playBusy = false;
    updatePlayControls();
  }
}

async function handleAction(action, target) {
  const id = target.dataset.id;
  switch (action) {
    case 'open-companion': { await callApi('openCompanion'); toast('StickLauncher Companion открыт.'); return; }
    case 'play': return doPlay();
    case 'skin-tab-mine': skinTab = 'mine'; renderScreen(); return;
    case 'skin-tab-internet': skinTab = 'internet'; renderScreen(); return;
    case 'skin-upload': { const result = await callApi('chooseSkin'); skinLibrary = result.library || await callApi('listSkins'); selectedSkin = result.selected || await callApi('getSkin'); renderScreen(); if (selectedSkin?.exists) toast('Скин добавлен в «Мои скины» и выбран.'); return; }
    case 'skin-select': { const result = await callApi('selectSkin', id); skinLibrary = result.library; selectedSkin = result.selected; renderScreen(); toast('Скин выбран.'); return; }
    case 'skin-delete': { const yes = await modal({ title: 'Удалить скин?', message: 'Файл будет удалён из локальной библиотеки StickLauncher.', danger: true, confirmText: 'Удалить' }); if (!yes) return; const result = await callApi('deleteSkin', id); skinLibrary = result.library; selectedSkin = result.selected; renderScreen(); toast('Скин удалён.'); return; }
    case 'skin-clear': { const result = await callApi('clearSkin'); selectedSkin = result; skinLibrary = await callApi('listSkins'); renderScreen(); toast('Скин снят. Файл остался в библиотеке.'); return; }
    case 'skin-site': { const sites = { namemc: 'https://namemc.com/minecraft-skins', planet: 'https://www.planetminecraft.com/skins/' }; await callApi('openExternal', sites[target.dataset.site] || sites.namemc); return; }
    case 'skin-search': { const query = $('#skin-query')?.value.trim(); if (!query) return toast('Введи, какой скин ищешь.', 'error'); await callApi('openExternal', 'https://www.google.com/search?q=' + encodeURIComponent('Minecraft skin ' + query + ' site:namemc.com OR site:planetminecraft.com')); return; }
    case 'skin-tlauncher-login': {
      const result = await callApi('launchTLauncher');
      toast(result.message || 'Официальный TLauncher открыт. Войди там в свой аккаунт.');
      return;
    }
    case 'skin-tlauncher-register': {
      await callApi('openExternal', 'https://tlauncher.org/en/reg/');
      const result = await callApi('launchTLauncher');
      toast(result.message || 'Страница регистрации и TLauncher открыты.');
      return;
    }
    case 'skin-tlauncher-import': {
      const nickname = await modal({ title: 'Импорт публичного скина', message: 'Введи игровой никнейм, у которого уже установлен публичный скин TLauncher. Это не проверяет вход и не связывает аккаунт с StickLauncher.', input: true, placeholder: 'Никнейм TLauncher', confirmText: 'Импортировать скин' });
      if (nickname === null) return;
      const result = await callApi('importTLauncherSkin', nickname);
      skinLibrary = result.library; selectedSkin = result.selected; skinTab = 'mine'; renderScreen();
      toast('Публичный скин импортирован в библиотеку StickLauncher.');
      return;
    }
    case 'skin-tlauncher-profile': { const result = await callApi('launchTLauncher'); toast(result.message || 'TLauncher открыт.'); return; }
    case 'skin-tlauncher-guide': await callApi('openExternal', 'https://tlauncher.org/en/install-skins.html'); return;
    case 'music-import': musicTracks = await callApi('chooseMusic'); renderScreen(); toast('Музыкальная библиотека обновлена.'); return;
    case 'music-play': { const track = await callApi('readMusic', id); const player = $('#music-audio'); if (!player) return; player.src = track.dataUrl; currentMusicName = track.name; const title = $('#music-current-name'); if (title) title.textContent = currentMusicName; await player.play(); return; }
    case 'music-delete': { const yes = await modal({ title: 'Удалить трек?', message: 'Аудиофайл будет удалён из библиотеки StickLauncher.', danger: true, confirmText: 'Удалить' }); if (!yes) return; musicTracks = await callApi('deleteMusic', id); renderScreen(); toast('Трек удалён.'); return; }
    case 'music-search-youtube': case 'music-search-spotify': case 'music-search-c418': { const query = action === 'music-search-c418' ? 'C418 Minecraft calm soundtrack' : ($('#music-query')?.value.trim() || 'Minecraft calm music'); const url = action === 'music-search-spotify' ? 'https://open.spotify.com/search/' + encodeURIComponent(query) : 'https://music.youtube.com/search?q=' + encodeURIComponent(query); await callApi('openExternal', url); return; }
    case 'open-build-workspace': {
      if (id && id !== appState.selectedBuildId) await callApi('selectBuild', id);
      await refreshState();
      workspaceType = 'mod'; modrinthResults = []; activeScreen = 'mods'; renderScreen();
      toast('Открыта сборка ' + activeBuild().name + '.'); return;
    }
    case 'run-build': {
      if (id && id !== appState.selectedBuildId) { await callApi('selectBuild', id); await refreshState(); }
      if (activeScreen !== 'home') { activeScreen = 'home'; renderScreen(); }
      return doPlay();
    }
    case 'select-build': {
      if (id !== appState.selectedBuildId) { await callApi('selectBuild', id); await refreshState(); toast('Сборка выбрана.'); }
      return;
    }
    case 'create-build': {
      const name = await modal({ title: 'Новая сборка', message: 'Укажи название нового профиля Minecraft.', input: true, placeholder: 'Например, Survival 1.21' });
      if (name === null) return;
      await callApi('createBuild', name); await refreshState(); toast('Сборка создана.'); return;
    }
    case 'copy-build': await callApi('duplicateBuild', id); await refreshState(); toast('Копия сборки создана.'); return;
    case 'choose-build-avatar': { const result = await callApi('chooseBuildAvatar', id); if (result) { await refreshState(); toast('Аватарка сборки обновлена.'); } return; }
    case 'set-build-avatar': { await callApi('setBuildAvatarPreset', { id, preset: target.dataset.preset }); await refreshState(); toast('Аватарка сборки изменена.'); return; }
    case 'rename-build': {
      const build = appState.builds.find(item => item.id === id);
      const name = await modal({ title: 'Переименовать сборку', message: 'Новое название будет сохранено локально.', input: true, value: build?.name || '', placeholder: 'Название сборки' });
      if (name === null) return;
      await callApi('renameBuild', { id, name }); await refreshState(); toast('Название обновлено.'); return;
    }
    case 'delete-build': {
      const build = appState.builds.find(item => item.id === id);
      const confirmed = await modal({ title: 'Удалить сборку?', message: `Сборка «${build?.name}» и её локальная папка с модами будут удалены. Это действие нельзя отменить.`, danger: true, confirmText: 'Удалить' });
      if (!confirmed) return;
      await callApi('deleteBuild', id); await refreshState(); toast('Сборка удалена.'); return;
    }
    case 'build-settings': {
      await callApi('selectBuild', id); await refreshState(); settingsCategory = 'Minecraft'; if (activeScreen === 'settings') renderScreen(); else nav('settings'); return;
    }
    case 'switch-build-assets': workspaceType = target.dataset.type; modrinthResults = []; renderScreen(); return;
    case 'open-mods-folder': await callApi('openModsFolder', appState.selectedBuildId); return toast('Папка модов открыта.');
    case 'open-assets-folder': {
      const type = target.dataset.type;
      await callApi('openAssetFolder', { id: appState.selectedBuildId, kind: type });
      toast('Папка ' + (type === 'shader' ? 'шейдеров' : 'ресурс-паков') + ' открыта.'); return;
    }
    case 'delete-asset': {
      const type = target.dataset.type;
      const list = type === 'shader' ? (appState.shaderpacks || []) : (appState.resourcepacks || []);
      const item = list.find(entry => entry.storedName === target.dataset.name);
      const label = type === 'shader' ? 'Шейдер' : 'Ресурс-пак';
      const yes = await modal({ title: 'Отправить в корзину?', message: 'После анимации файл будет удалён из выбранной сборки.', danger: true, confirmText: 'В корзину' });
      if (!yes) return;
      await playTrashAnimation(item?.fileName || target.dataset.name, label);
      try {
        const result = await callApi('deleteAsset', { id: appState.selectedBuildId, kind: type, storedName: target.dataset.name });
        if (type === 'shader') appState.shaderpacks = result; else appState.resourcepacks = result;
        showTrashComplete(label + ' удалён');
        await wait(650);
        modalRoot.innerHTML = '';
        renderScreen(); toast('Файл удалён.'); return;
      } catch (error) {
        showTrashError(error.message);
        await wait(1400);
        modalRoot.innerHTML = '';
        throw error;
      }
    }
    case 'toggle-mod': {
      appState.mods = await callApi('toggleMod', { id: appState.selectedBuildId, storedName: target.dataset.name });
      renderScreen(); return toast('Состояние мода изменено.');
    }
    case 'delete-mod': {
      const item = (appState.mods || []).find(entry => entry.storedName === target.dataset.name);
      const yes = await modal({ title: 'Отправить мод в корзину?', message: 'После анимации файл будет удалён из папки выбранной сборки.', danger: true, confirmText: 'В корзину' });
      if (!yes) return;
      await playTrashAnimation(item?.fileName || target.dataset.name, 'Мод');
      try {
        appState.mods = await callApi('deleteMod', { id: appState.selectedBuildId, storedName: target.dataset.name });
        showTrashComplete('Мод удалён');
        await wait(650);
        modalRoot.innerHTML = '';
        renderScreen(); toast('Мод удалён.'); return;
      } catch (error) {
        showTrashError(error.message);
        await wait(1400);
        modalRoot.innerHTML = '';
        throw error;
      }
    }
    case 'search-modrinth': {
      const type = target.dataset.type || workspaceType;
      const query = $('#modrinth-query')?.value || '';
      const results = await callApi('searchModrinth', { query, type, version: activeBuild().version, loader: activeBuild().loader });
      workspaceType = type; modrinthResults = results.hits || []; renderScreen();
      toast(results.totalHits ? 'Найдено проектов: ' + results.totalHits : 'Ничего не найдено.'); return;
    }
    case 'install-modrinth': {
      target.disabled = true; target.textContent = 'Загрузка...';
      const type = target.dataset.type || workspaceType;
      const result = await callApi('installModrinth', { projectId: target.dataset.projectId, buildId: appState.selectedBuildId, type });
      await refreshState();
      toast((type === 'mod' ? 'Мод установлен: ' : type === 'shader' ? 'Шейдер установлен: ' : 'Ресурс-пак установлен: ') + result.filename); return;
    }
    case 'choose-local-profile': {
      await callApi('updateProfile', { nickname: $('#nickname-input')?.value || appState.profile.nickname });
      await refreshState(); toast('Выбран локальный профиль.'); return;
    }
    case 'account-setup': {
      const provider = target.dataset.provider;
      const message = provider === 'Microsoft'
        ? 'Для Microsoft OAuth требуется зарегистрировать StickLauncher в Microsoft Entra, включить public client flow и задать Client ID. После этого можно подключить безопасный PKCE-вход. Пароль Microsoft нельзя вводить в StickLauncher.'
        : 'Для Ely.by нужно зарегистрировать приложение, задать Redirect URI и настроить серверный обмен OAuth-кода на токен. Client Secret нельзя хранить в настольном EXE.';
      await modal({ title: provider + ' — настройка', message, confirmText: 'Понятно' }); return;
    }
    case 'refresh-startup': startupEntries = (await callApi('listStartup')).items || []; renderScreen(); toast('Список автозапуска обновлён.'); return;
    case 'refresh-processes': processEntries = await callApi('listProcesses'); renderScreen(); toast('Список приложений обновлён.'); return;
    case 'toggle-process-autoclose': {
      processEntries = await callApi('setProcessAutoClose', { exeName: target.dataset.exe, enabled: target.getAttribute('aria-checked') !== 'true' });
      renderScreen();
      toast(target.getAttribute('aria-checked') === 'true' ? 'Автозакрытие отключено.' : 'Приложение будет закрываться перед запуском игры.');
      return;
    }
    case 'startup-disable': case 'startup-enable': case 'startup-remove': {
      const actionName = action === 'startup-disable' ? 'disable' : action === 'startup-enable' ? 'enable' : 'remove';
      if (actionName === 'remove') {
        const yes = await modal({ title: 'Удалить запись автозапуска?', message: 'Запись будет удалена из автозапуска Windows. Восстановить её через StickLauncher уже нельзя.', danger: true, confirmText: 'Удалить' });
        if (!yes) return;
      }
      startupEntries = (await callApi('startupAction', { id: target.dataset.id, action: actionName })).items || [];
      renderScreen(); toast(actionName === 'remove' ? 'Запись удалена.' : actionName === 'enable' ? 'Автозапуск включён.' : 'Автозапуск отключён.'); return;
    }
    case 'stop-process': {
      const yes = await modal({ title: 'Завершить приложение?', message: 'Закрыть ' + (target.dataset.name || 'процесс') + '? Несохранённые данные могут потеряться.', danger: true, confirmText: 'Завершить' });
      if (!yes) return;
      const result = await callApi('stopProcess', target.dataset.exe);
      processEntries = await callApi('listProcesses'); renderScreen(); toast(result.message || 'Приложение закрыто.'); return;
    }
    case 'quit-app': {
      const yes = await modal({ title: 'Закрыть StickLauncher?', message: 'Окно лаунчера будет закрыто.', danger: true, confirmText: 'Закрыть' });
      if (yes) await callApi('quitApp'); return;
    }
    case 'install-update': await callApi('installUpdate'); return;
    case 'mod-info': {
      const mod = appState.mods[Number(target.dataset.index)];
      if (!mod) return;
      await modal({ title: mod.fileName, message: `Размер: ${(mod.size / 1024).toFixed(1)} KB.\nСостояние: ${mod.enabled ? 'активен' : 'отключён'}.\nСовместимость: ${mod.compatibility}. ${mod.reason}`, confirmText: 'Закрыть' }); return;
    }
    case 'choose-game-directory': {
      const chosen = await callApi('chooseGameDirectory');
      if (chosen) { await refreshState(); toast('Папка Minecraft сохранена.'); }
      return;
    }
    case 'open-game-folder': await callApi('openGameDirectory'); return;
    case 'open-instances-folder':
      await callApi('openFolder', 'instances'); return toast('Папка всех сборок открыта.');
    case 'open-current-build-folder':
      await callApi('openFolder', 'currentBuild'); return toast('Папка текущей сборки открыта.');
    case 'open-current-mods-folder':
      await callApi('openFolder', 'currentMods'); return toast('Папка модов текущей сборки открыта.');
    case 'open-backups-folder':
      await callApi('openFolder', 'backups'); return toast('Папка резервных копий открыта.');
    case 'open-downloads-folder':
      await callApi('openFolder', 'downloads'); return toast('Папка загрузок открыта.');
    case 'open-logs-folder':
      await callApi('openFolder', 'logs'); return toast('Папка логов открыта.');
    case 'open-data-folder':
      await callApi('openFolder', 'data'); return toast('Главная папка данных StickLauncher открыта.');
    case 'save-profile': {
      const nickname = $('#nickname-input')?.value || '';
      await callApi('updateProfile', { nickname }); await refreshState(); toast('Профиль сохранён.'); return;
    }
    case 'settings-category': settingsCategory = target.dataset.category; renderScreen(); return;
    case 'toggle-setting': {
      const key = target.dataset.key;
      const next = !Boolean(appState.settings[key]);
      if (key === 'startWithWindows') {
        const result = await callApi('setOwnAutostart', next);
        appState.settings.startWithWindows = next; startupEntries = result.items || []; renderScreen();
      } else {
        await callApi('updateSettings', { [key]: next }); await refreshState();
        if (key === 'autoUpdates' && next) { await callApi('checkUpdates'); toast('Автопроверка релизов включена.'); }
      }
      playUiSound(); return;
    }
    case 'check-updates': {
      const result = await callApi('checkUpdates');
      if (result.status === 'development') return toast(result.message, 'error');
      toast('Проверка GitHub Releases запущена.'); return;
    }
    case 'download-update': { const yes = await modal({ title: 'Скачать обновление?', message: 'StickLauncher ' + (updateState.version || '') + ' будет загружен. Установка начнётся только после твоего отдельного подтверждения.', confirmText: 'Скачать' }); if (!yes) return; await callApi('downloadUpdate'); toast('Загрузка обновления началась.'); return; }
    case 'reset-settings': {
      const yes = await modal({ title: 'Сбросить настройки?', message: 'Будут возвращены параметры интерфейса по умолчанию. Сборки и моды не удаляются.', danger: true, confirmText: 'Сбросить' });
      if (!yes) return;
      await callApi('updateSettings', { animations: true, sounds: false, compactMode: false, fullscreen: false, memoryMb: 4096 });
      await refreshState(); toast('Настройки сброшены.'); return;
    }
    default: return;
  }
}

document.addEventListener('click', async event => {
  const screenButton = event.target.closest('[data-screen]');
  const actionButton = event.target.closest('[data-action]');
  try {
    if (screenButton) { nav(screenButton.dataset.screen); return; }
    if (actionButton) { playUiSound(); await handleAction(actionButton.dataset.action, actionButton); }
  } catch (error) { toast(error.message, 'error'); }
});
root.addEventListener('change', async event => {
  try {
    if (event.target.matches('[data-action="language-select"]')) {
      const code = event.target.value;
      await callApi('updateSettings', { language: code });
      await loadLanguagePack(code);
      await refreshState();
      toast('Язык интерфейса сохранён.');
    }
    if (event.target.matches('[data-action="memory-select"]')) {
      await callApi('updateSettings', { memoryMb: Number(event.target.value) }); await refreshState(); toast('Параметр сохранён.');
    }
    if (event.target.matches('[data-action="build-version"]')) {
      await callApi('updateBuild', { id: appState.selectedBuildId, version: event.target.value }); await refreshState(); toast('Версия профиля сохранена.');
    }
    if (event.target.matches('[data-action="build-loader"]')) {
      await callApi('updateBuild', { id: appState.selectedBuildId, loader: event.target.value }); await refreshState(); toast('Загрузчик профиля сохранён.');
    }
  } catch (error) { toast(error.message, 'error'); }
});

document.addEventListener('keydown', async event => {
  if (event.key === 'Enter' && event.target?.id === 'modrinth-query') {
    const button = root.querySelector('[data-action="search-modrinth"]');
    if (button) button.click();
  }
});
(async function init() {
  try {
    await refreshState();
    if (window.su35.onGameState) window.su35.onGameState(payload => {
      gameState = payload || { status: 'idle' };
      updatePlayControls();
      if (payload?.status === 'stopped') {
        const messages = ['С возвращением! Мир Minecraft подождёт до следующего раза 😁', 'Приключение завершено! Хорошая игра.', 'Minecraft закрыт. Готов к новой игре?'];
        toast(messages[Math.floor(Math.random() * messages.length)]);
      }
      if (payload?.status === 'idle' && payload.message) toast(payload.message, 'error');
    });
    if (window.su35.onModsChanged) window.su35.onModsChanged(payload => {
      if (!payload || payload.buildId !== appState?.selectedBuildId) return;
      appState.mods = Array.isArray(payload.mods) ? payload.mods : [];
      renderScreen();
    });
    try {
      languageOptions = await callApi('listLanguages');
      if (!languageOptions.some(item => item.code === appState.settings.language)) languageOptions.unshift({ code: appState.settings.language || 'ru', name: appState.settings.language || 'Custom' });
    } catch { /* use built-in language list when offline */ }
    await loadLanguagePack(appState.settings.language || 'ru');
    selectedSkin = await callApi('getSkin').catch(() => ({ exists: false }));
    skinLibrary = await callApi('listSkins').catch(() => ({ items: [], selectedId: null }));
    musicTracks = await callApi('listMusic').catch(() => []);
    renderScreen();
    try { versionsList = await callApi('listVersions', { includeSnapshots: true }); } catch (error) { toast('Не удалось загрузить версии Minecraft: ' + error.message, 'error'); }
    if (window.su35.onUpdateState) window.su35.onUpdateState(payload => {
      updateState = payload || { status: 'idle' };
      if (activeScreen === 'settings') renderScreen();
      if (payload?.status === 'available') { toast('Новый релиз StickLauncher ' + payload.version + ' доступен. Открой Настройки → Обновления.'); if (activeScreen === 'settings') renderScreen(); }
      if (payload?.status === 'downloaded') toast('Обновление готово к установке.');
    });
  } catch (error) {
    root.innerHTML = `<div class="empty-state"><h3>Не удалось загрузить StickLauncher</h3><p>${escapeHtml(error.message)}</p></div>`;
  }
})();
