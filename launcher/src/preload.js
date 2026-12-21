const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);
contextBridge.exposeInMainWorld('su35', {
  getState: () => invoke('state:get'),
  openCompanion: () => invoke('companion:open'),
  getCompanionData: () => invoke('companion:data'),
  openCompanionFolder: folder => invoke('companion:open-folder', folder),
  updateSettings: patch => invoke('state:update-settings', patch),
  updateProfile: profile => invoke('profile:update', profile),
  selectBuild: id => invoke('build:select', id),
  createBuild: name => invoke('build:create', name),
  duplicateBuild: id => invoke('build:duplicate', id),
  renameBuild: payload => invoke('build:rename', payload),
  deleteBuild: id => invoke('build:delete', id),
  updateBuild: payload => invoke('build:update', payload),
  setBuildAvatarPreset: payload => invoke('build:avatar-preset', payload),
  chooseBuildAvatar: id => invoke('build:avatar-file', id),
  listMods: id => invoke('mods:list', id),
  onModsChanged: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('mods:changed', listener);
    return () => ipcRenderer.removeListener('mods:changed', listener);
  },
  toggleMod: payload => invoke('mods:toggle', payload),
  openModsFolder: id => invoke('mods:open-folder', id),
  chooseGameDirectory: () => invoke('game:choose-directory'),
  openGameDirectory: () => invoke('game:open-directory'),
  openFolder: folder => invoke('app:open-folder', folder),
  openExternal: url => invoke('app:open-external', url),
  getSkin: () => invoke('skin:get'),
  listSkins: () => invoke('skin:list'),
  chooseSkin: () => invoke('skin:choose'),
  selectSkin: id => invoke('skin:select', id),
  deleteSkin: id => invoke('skin:delete', id),
  launchTLauncher: () => invoke('skin:launch-tlauncher'),
  clearSkin: () => invoke('skin:clear'),
  importTLauncherSkin: nickname => invoke('skin:tlauncher-import', nickname),
  listMusic: () => invoke('music:list'),
  chooseMusic: () => invoke('music:choose'),
  readMusic: id => invoke('music:read', id),
  deleteMusic: id => invoke('music:delete', id),
  listLanguages: () => invoke('i18n:list'),
  getLanguagePack: code => invoke('i18n:pack', code),
  launchOfficial: () => invoke('game:launch-official'),
  launchBuild: id => invoke('game:launch-build', id),
  onGameState: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('game:state', listener);
    return () => ipcRenderer.removeListener('game:state', listener);
  },
  listVersions: options => invoke('catalog:versions', options),
  searchModrinth: options => invoke('modrinth:search', options),
  installModrinth: options => invoke('modrinth:install', options),
  deleteMod: options => invoke('mods:delete', options),
  deleteAsset: options => invoke('assets:delete', options),
  openAssetFolder: options => invoke('assets:open-folder', options),
  listStartup: () => invoke('system:startup-list'),
  setOwnAutostart: enabled => invoke('system:startup-own', enabled),
  startupAction: options => invoke('system:startup-action', options),
  listProcesses: () => invoke('system:process-list'),
  setProcessAutoClose: options => invoke('system:process-autoclose', options),
  stopProcess: exeName => invoke('system:process-stop', exeName),
  checkUpdates: () => invoke('updates:check'),
  downloadUpdate: () => invoke('updates:download'),
  installUpdate: () => invoke('updates:install'),
  quitApp: () => invoke('app:quit'),
  onUpdateState: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('updates:state', listener);
    return () => ipcRenderer.removeListener('updates:state', listener);
  }
});