const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);
contextBridge.exposeInMainWorld('su35', {
  getState: () => invoke('state:get'),
  updateSettings: patch => invoke('state:update-settings', patch),
  updateProfile: profile => invoke('profile:update', profile),
  selectBuild: id => invoke('build:select', id),
  createBuild: name => invoke('build:create', name),
  duplicateBuild: id => invoke('build:duplicate', id),
  renameBuild: payload => invoke('build:rename', payload),
  deleteBuild: id => invoke('build:delete', id),
  updateBuild: payload => invoke('build:update', payload),
  listMods: id => invoke('mods:list', id),
  toggleMod: payload => invoke('mods:toggle', payload),
  openModsFolder: id => invoke('mods:open-folder', id),
  chooseGameDirectory: () => invoke('game:choose-directory'),
  openGameDirectory: () => invoke('game:open-directory'),
  openFolder: folder => invoke('app:open-folder', folder),
  openExternal: url => invoke('app:open-external', url),
  launchOfficial: () => invoke('game:launch-official')
});