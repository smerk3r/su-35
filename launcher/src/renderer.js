const $ = selector => document.querySelector(selector);
const root = $('#main-view');
const modalRoot = $('#modal-root');
const toastRoot = $('#toast-root');
let appState = null;
let activeScreen = 'home';
let settingsCategory = 'Общие';
let playBusy = false;

const screenNames = { home: 'Главная', builds: 'Сборки', mods: 'Моды', settings: 'Настройки', profile: 'Профиль' };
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

function updateShell() {
  const nickname = appState?.profile?.nickname || 'Player';
  $('#top-profile-name').textContent = nickname;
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
  }, appState?.settings?.animations === false ? 0 : 120);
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
  const mods = appState.mods || [];
  const enabledMods = mods.filter(mod => mod.enabled).length;
  return `<div class="home-layout">
    <div class="home-top"><div><div class="eyebrow">ПАНЕЛЬ УПРАВЛЕНИЯ</div><h1 class="page-title">С возвращением, ${escapeHtml(appState.profile.nickname)}.</h1></div><div class="build-tag">АКТИВНАЯ СБОРКА · ${escapeHtml(build.name)}</div></div>
    <section class="hero-card"><div class="hero-content"><div class="hero-kicker">YOUR GAME. YOUR RULES.</div><div class="hero-title">СУ<span>–</span>35</div><div class="hero-sub">MINECRAFT CLIENT</div><button class="play-btn interactive" data-action="play"><span class="play-triangle">▶</span><span id="play-label">PLAY</span></button><div class="play-status" id="play-status">Готов к запуску · ${escapeHtml(build.version)} · ${escapeHtml(build.loader)}</div><div class="hero-foot"><span><i class="status-dot"></i><b>КЛИЕНТ ГОТОВ</b></span><span>ВЕРСИЯ <b>${escapeHtml(build.version)}</b></span><span>ЗАГРУЗЧИК <b>${escapeHtml(build.loader)}</b></span></div></div></section>
    <div class="home-info-grid">${infoTile('ВЫБРАННАЯ СБОРКА', build.name, `${escapeHtml(build.version)} · ${escapeHtml(build.loader)}`)}${infoTile('УСТАНОВЛЕННЫЕ МОДЫ', `${mods.length}`, `${enabledMods} активно`)}${infoTile('АККАУНТ', appState.profile.accountType, 'Авторизация через официальный лаунчер')}</div>
  </div>`;
}

function renderBuilds() {
  const cards = appState.builds.map(build => {
    const selected = build.id === appState.selectedBuildId;
    return `<article class="panel build-card interactive ${selected ? 'selected' : ''}" data-action="select-build" data-id="${escapeHtml(build.id)}">
      <div class="build-card-top"><div class="build-symbol">▤</div>${selected ? '<span class="selected-pill">ВЫБРАНА</span>' : '<span class="muted" style="font-size:9px">ЛОКАЛЬНАЯ СБОРКА</span>'}</div>
      <div class="build-name">${escapeHtml(build.name)}</div><div class="build-meta">Minecraft ${escapeHtml(build.version)} · ${escapeHtml(build.loader)}</div>
      <div class="build-stats"><span>▧ Папка: ${escapeHtml(build.id)}</span><span>⌁ Отдельные моды</span></div>
      <div class="build-actions"><button class="primary-btn interactive" data-action="run-build" data-id="${escapeHtml(build.id)}">Запустить</button><button class="outline-btn interactive" data-action="rename-build" data-id="${escapeHtml(build.id)}">Переименовать</button><button class="outline-btn interactive" data-action="copy-build" data-id="${escapeHtml(build.id)}">Копировать</button><button class="outline-btn interactive" data-action="build-settings" data-id="${escapeHtml(build.id)}">Настроить</button>${appState.builds.length > 1 ? `<button class="danger-btn interactive" data-action="delete-build" data-id="${escapeHtml(build.id)}">Удалить</button>` : ''}</div>
    </article>`;
  }).join('');
  return `${pageHead('БИБЛИОТЕКА ПРОФИЛЕЙ', 'Твои сборки', 'Создавай отдельные игровые профили, копируй настройки и управляй модами независимо.', '<button class="primary-btn interactive" data-action="create-build">＋ Создать сборку</button>')}<div class="grid-two">${cards}</div>`;
}

function renderMods() {
  const mods = appState.mods || [];
  const enabled = mods.filter(mod => mod.enabled).length;
  const list = mods.length ? mods.map((mod, index) => `<div class="panel mod-row">
    <div class="mod-icon">◇</div><div class="mod-info"><b>${escapeHtml(mod.fileName)}</b><small>${(mod.size / 1024).toFixed(0)} KB · ${mod.enabled ? 'Активен' : 'Отключён'}</small></div>
    <span class="compat" title="${escapeHtml(mod.reason)}">${escapeHtml(mod.compatibility)}</span>
    <button class="outline-btn interactive" data-action="mod-info" data-index="${index}">Инфо</button>
    <button class="switch interactive ${mod.enabled ? 'on' : ''}" role="switch" aria-checked="${mod.enabled}" aria-label="${mod.enabled ? 'Отключить' : 'Включить'} мод" data-action="toggle-mod" data-name="${escapeHtml(mod.storedName)}"></button>
  </div>`).join('') : `<div class="panel empty-state"><h3>Здесь пока пусто</h3><p>Добавь .jar-файлы в папку модов выбранной сборки.</p><button class="outline-btn interactive" data-action="open-mods-folder">Открыть папку модов</button></div>`;
  return `${pageHead('УПРАВЛЕНИЕ КОНТЕНТОМ', 'Моды', 'Включай и отключай установленные .jar-файлы. Совместимость не подтверждается без проверки метаданных.', '<button class="outline-btn interactive" data-action="open-mods-folder">Открыть папку модов ↗</button>')}<div class="panel" style="padding:14px 17px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center"><div><b style="font-size:12px">${mods.length} модов</b><div class="muted" style="font-size:10px;margin-top:5px">${enabled} активно · ${mods.length - enabled} отключено</div></div><span class="build-tag">${escapeHtml(activeBuild().name)}</span></div><div class="mod-list">${list}</div>`;
}

function settingRow(title, description, control) {
  return `<div class="setting-row"><div class="setting-copy"><b>${title}</b><small>${description}</small></div><div class="setting-control">${control}</div></div>`;
}

function renderSettingsContent() {
  const s = appState.settings;
  let body = '';
  if (settingsCategory === 'Общие') {
    body += settingRow('Запуск анимаций', 'Плавные переходы экранов, наведение и пружинящий отклик.', switchHtml('animations', s.animations, 'Анимации'));
    body += settingRow('Звуки интерфейса', 'Тихий системный сигнал при нажатии на элементы.', switchHtml('sounds', s.sounds, 'Звуки интерфейса'));
    body += settingRow('Компактный режим', 'Уменьшает внутренние отступы интерфейса.', switchHtml('compactMode', s.compactMode, 'Компактный режим'));
  } else if (settingsCategory === 'Minecraft') {
    body += settingRow('Папка Minecraft', 'Путь к установленной игре. SU35 не изменяет файлы официального лаунчера.', `<button class="outline-btn interactive" data-action="choose-game-directory">Выбрать папку</button>`);
    body += `<div class="folder-box panel"><span>▣</span><div class="folder-path">${escapeHtml(s.gameDirectory)}</div><button class="outline-btn interactive" data-action="open-game-folder">Открыть</button></div>`;
    body += settingRow('Версия Minecraft', 'Выбери версию для этой сборки. Игра должна быть установлена официальным способом.', `<select class="select-control" data-action="build-version"><option ${activeBuild().version==='1.21.11'?'selected':''}>1.21.11</option><option ${activeBuild().version==='1.21.10'?'selected':''}>1.21.10</option><option ${activeBuild().version==='1.21.8'?'selected':''}>1.21.8</option><option ${activeBuild().version==='1.20.1'?'selected':''}>1.20.1</option></select>`);
    body += settingRow('Загрузчик', 'Настройка профиля. Установка Fabric/Forge ещё не подключена.', `<select class="select-control" data-action="build-loader"><option ${activeBuild().loader==='Fabric'?'selected':''}>Fabric</option><option ${activeBuild().loader==='Forge'?'selected':''}>Forge</option><option ${activeBuild().loader==='Vanilla'?'selected':''}>Vanilla</option></select>`);
  } else if (settingsCategory === 'Производительность') {
    body += settingRow('Память Java', 'Предпочтительный объём памяти для будущей конфигурации запуска.', `<select class="select-control" data-action="memory-select"><option value="2048" ${s.memoryMb===2048?'selected':''}>2 GB</option><option value="4096" ${s.memoryMb===4096?'selected':''}>4 GB</option><option value="6144" ${s.memoryMb===6144?'selected':''}>6 GB</option><option value="8192" ${s.memoryMb===8192?'selected':''}>8 GB</option><option value="12288" ${s.memoryMb===12288?'selected':''}>12 GB</option></select>`);
    body += `<div class="warning-box">Значение сохраняется в настройках профиля. SU35 0.1.0 пока передаёт запуск официальному Minecraft Launcher, поэтому этот параметр ещё не применяется к JVM.</div>`;
  } else if (settingsCategory === 'Интерфейс') {
    body += settingRow('Полноэкранный режим', 'Переключает окно SU35 между оконным и полноэкранным режимом.', switchHtml('fullscreen', s.fullscreen, 'Полноэкранный режим'));
    body += settingRow('Компактный режим', 'Сделает карточки и панели плотнее.', switchHtml('compactMode', s.compactMode, 'Компактный режим'));
  } else if (settingsCategory === 'Аккаунт') {
    body += settingRow('Текущий профиль', 'Локальный никнейм интерфейса. Это не Microsoft-авторизация.', `<button class="outline-btn interactive" data-screen="profile">Открыть профиль</button>`);
    body += `<div class="warning-box">Вход Microsoft и хранение токенов в этой версии не реализованы. Для защиты аккаунта авторизация и запуск выполняются в официальном Minecraft Launcher.</div>`;
  } else if (settingsCategory === 'Сборки') {
    body += settingRow('Все сборки', 'Папка со всеми профилями SU35 CLIENT.', `<button class="outline-btn interactive" data-action="open-instances-folder">Открыть папку</button>`);
    body += settingRow('Текущая сборка', 'Корневая папка активного профиля: моды и конфигурации.', `<button class="outline-btn interactive" data-action="open-current-build-folder">Открыть папку</button>`);
    body += settingRow('Моды текущей сборки', 'Сюда помещай файлы .jar для выбранного профиля.', `<button class="outline-btn interactive" data-action="open-current-mods-folder">Открыть папку модов</button>`);
    body += settingRow('Количество сборок', 'Создавай независимые профили для разных конфигураций.', `<span class="build-tag">${appState.builds.length}</span>`);
  } else if (settingsCategory === 'Обновления') {
    body += settingRow('Версия клиента', 'Установленная версия SU35 CLIENT.', `<span class="build-tag">v0.1.0</span>`);
    body += settingRow('Проверить обновления', 'Откроет страницу проекта. Автоматический updater пока не подключён.', `<button class="outline-btn interactive" data-action="check-updates">Проверить</button>`);
  } else {
    body += settingRow('Главная папка SU35', 'Здесь хранятся настройки, сборки, моды, загрузки, резервные копии и логи.', `<button class="primary-btn interactive" data-action="open-data-folder">Открыть папку данных</button>`);
    body += `<div class="storage-path panel"><div class="tile-label">ПУТЬ К ДАННЫМ</div><code>${escapeHtml(appState.storagePaths?.root || '')}</code></div>`;
    body += settingRow('Резервные копии', 'Папка для резервных копий сборок и конфигураций.', `<button class="outline-btn interactive" data-action="open-backups-folder">Открыть</button>`);
    body += settingRow('Загрузки', 'Файлы, которые клиент будет скачивать в будущем.', `<button class="outline-btn interactive" data-action="open-downloads-folder">Открыть</button>`);
    body += settingRow('Логи', 'Журналы работы приложения.', `<button class="outline-btn interactive" data-action="open-logs-folder">Открыть</button>`);
    body += settingRow('Сброс настроек', 'Вернуть параметры интерфейса к значениям по умолчанию.', `<button class="danger-btn interactive" data-action="reset-settings">Сбросить</button>`);
    body += `<div class="warning-box">Папка данных находится отдельно от папки установки. Удаление SU35 CLIENT не удаляет моды, сборки и настройки.</div>`;
  }
  return `<div class="settings-content panel"><h2 class="settings-section-title">${settingsCategory}</h2><p class="settings-section-sub">Параметры SU35 CLIENT</p>${body}</div>`;
}

function renderSettings() {
  const menu = categories.map(category => `<button class="settings-tab interactive ${category === settingsCategory ? 'active' : ''}" data-action="settings-category" data-category="${category}">${category}</button>`).join('');
  return `${pageHead('КОНФИГУРАЦИЯ КЛИЕНТА', 'Настройки', 'Настрой внешний вид и поведение клиента. Изменения сохраняются автоматически.')}<div class="settings-layout"><div class="panel settings-menu">${menu}</div>${renderSettingsContent()}</div>`;
}

function renderProfile() {
  const nickname = appState.profile.nickname;
  return `${pageHead('ЛИЧНОЕ ПРОСТРАНСТВО', 'Профиль игрока', 'Локальный профиль SU35. Microsoft-аккаунт не подключён и не запрашивается приложением.')}<section class="panel profile-panel"><div class="avatar-large">${escapeHtml(nickname.slice(0,1).toUpperCase())}</div><div><div class="profile-heading">${escapeHtml(nickname)}</div><div class="profile-type">Локальный профиль · ${escapeHtml(activeBuild().name)}</div><div class="profile-field"><label class="field-label" for="nickname-input">ИГРОВОЙ НИКНЕЙМ</label><input id="nickname-input" class="text-input" maxlength="16" value="${escapeHtml(nickname)}" placeholder="Введите никнейм"><button class="primary-btn interactive" style="margin-top:10px" data-action="save-profile">Сохранить профиль</button></div></div></section>
  <div class="panel folder-box" style="margin-top:15px"><div class="mod-icon">▣</div><div style="flex:1"><b style="font-size:11px">Тип аккаунта</b><div class="muted" style="font-size:10px;margin-top:5px">${escapeHtml(appState.profile.accountType)}</div></div><span class="build-tag">LOCAL</span></div>
  <div class="warning-box">Для входа в сетевую игру используй официальный Minecraft Launcher. SU35 не просит пароль Microsoft и не хранит данные авторизации.</div>`;
}

function renderScreen() {
  if (!appState) return;
  updateShell();
  const views = { home: renderHome, builds: renderBuilds, mods: renderMods, settings: renderSettings, profile: renderProfile };
  root.innerHTML = (views[activeScreen] || renderHome)();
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

async function refreshState() {
  appState = await callApi('getState');
  renderScreen();
}

async function doPlay() {
  if (playBusy) return;
  playBusy = true;
  const label = $('#play-label');
  const status = $('#play-status');
  const button = root.querySelector('[data-action="play"]');
  if (button) button.disabled = true;
  const stages = ['Проверка локальных данных...', 'Проверка папки модов...', 'Проверка доступности официального лаунчера...'];
  try {
    for (const stage of stages) { if (status) status.textContent = stage; if (label) label.textContent = 'ПОДГОТОВКА'; await wait(420); }
    const result = await callApi('launchOfficial');
    if (status) status.textContent = result.message;
    if (label) label.textContent = result.opened ? 'LAUNCHER OPEN' : 'DOWNLOAD';
    toast(result.message, result.opened ? 'ok' : 'error');
  } catch (error) {
    if (status) status.textContent = error.message;
    if (label) label.textContent = 'PLAY';
    toast(error.message, 'error');
  } finally {
    await wait(900);
    if (label) label.textContent = 'PLAY';
    if (button) button.disabled = false;
    playBusy = false;
  }
}

async function handleAction(action, target) {
  const id = target.dataset.id;
  switch (action) {
    case 'play': return doPlay();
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
    case 'open-mods-folder': await callApi('openModsFolder', appState.selectedBuildId); return toast('Папка модов открыта.');
    case 'toggle-mod': {
      appState.mods = await callApi('toggleMod', { id: appState.selectedBuildId, storedName: target.dataset.name });
      renderScreen(); return toast('Состояние мода изменено.');
    }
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
      await callApi('openFolder', 'data'); return toast('Главная папка данных SU35 открыта.');
    case 'save-profile': {
      const nickname = $('#nickname-input')?.value || '';
      await callApi('updateProfile', { nickname }); await refreshState(); toast('Профиль сохранён.'); return;
    }
    case 'settings-category': settingsCategory = target.dataset.category; renderScreen(); return;
    case 'toggle-setting': {
      const key = target.dataset.key;
      const next = !Boolean(appState.settings[key]);
      await callApi('updateSettings', { [key]: next }); await refreshState(); playUiSound(); return;
    }
    case 'check-updates': return toast('Автообновление пока не подключено. Проверь репозиторий SU35 CLIENT.');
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

(async function init() {
  try { await refreshState(); }
  catch (error) { root.innerHTML = `<div class="empty-state"><h3>Не удалось загрузить SU35 CLIENT</h3><p>${escapeHtml(error.message)}</p></div>`; }
})();
