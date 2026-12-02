const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('mongkolAPI', {
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch (_) {
      return file?.path || '';
    }
  },
  notifyAppReady: () => ipcRenderer.send('app-ready'),
  getAppPaths: () => ipcRenderer.invoke('get-app-paths'),
  loadSettings: () => ipcRenderer.invoke('load-settings'),
  saveSettings: (data) => ipcRenderer.invoke('save-settings', data),
  saveSettingsSync: (data) => ipcRenderer.sendSync('save-settings-sync', data),
  probeRust: () => ipcRenderer.invoke('probe-rust'),
  pickPhotos: () => ipcRenderer.invoke('pick-photos'),
  pickSinglePhoto: () => ipcRenderer.invoke('pick-single-photo'),
  pickSingleVideo: () => ipcRenderer.invoke('pick-single-video'),
  pickSingleMedia: () => ipcRenderer.invoke('pick-single-media'),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  pickAudio: () => ipcRenderer.invoke('pick-audio'),
  pickSrt: () => ipcRenderer.invoke('pick-srt'),
  pickLut: () => ipcRenderer.invoke('pick-lut'),
  readTextFile: (filePath) => ipcRenderer.invoke('read-text-file', filePath),
  turboInfo: () => ipcRenderer.invoke('turbo-info'),
  turboAnalyzeAudio: (audioPath) => ipcRenderer.invoke('turbo-analyze-audio', audioPath),
  turboKhmerKaraoke: (cues) => ipcRenderer.invoke('turbo-khmer-karaoke', cues),
  turboApplyLut: (opts) => ipcRenderer.invoke('turbo-apply-lut', opts),
  turboApplyLumetri: (opts) => ipcRenderer.invoke('turbo-apply-lumetri', opts),
  turboMatchColor: (opts) => ipcRenderer.invoke('turbo-match-color', opts),
  turboBuildLoopAudio: (opts) => ipcRenderer.invoke('turbo-build-loop-audio', opts),
  turboExportPack: (jsonStr) => ipcRenderer.invoke('turbo-export-pack', jsonStr),
  turboImportPack: () => ipcRenderer.invoke('turbo-import-pack'),
  songLibList: () => ipcRenderer.invoke('songlib-list'),
  songLibImport: () => ipcRenderer.invoke('songlib-import'),
  songLibImportPaths: (paths) => ipcRenderer.invoke('songlib-import-paths', paths),
  songLibDelete: (id) => ipcRenderer.invoke('songlib-delete', id),
  songLibEditAudio: (opts) => ipcRenderer.invoke('songlib-edit-audio', opts),
  saveProject: (json) => ipcRenderer.invoke('save-project', json),
  openProject: () => ipcRenderer.invoke('open-project'),
  openProjectPath: (filePath) => ipcRenderer.invoke('open-project-path', filePath),
  getPendingProject: () => ipcRenderer.invoke('get-pending-project'),
  onOpenProjectFile: (cb) => ipcRenderer.on('open-project-file', (_e, data) => cb(data)),
  getDefaultExportDir: () => ipcRenderer.invoke('get-default-export-dir'),
  pickExportDir: (dir) => ipcRenderer.invoke('pick-export-dir', dir),
  resolveExportPath: (opts) => ipcRenderer.invoke('resolve-export-path', opts),
  chooseOutputMp4: (name) => ipcRenderer.invoke('choose-output-mp4', name),
  saveCoverPng: (opts) => ipcRenderer.invoke('save-cover-png', opts),
  revealFile: (filePath) => ipcRenderer.invoke('reveal-file', filePath),

  renderStart: (opts) => ipcRenderer.invoke('render-start', opts),
  renderWriteFrame: (uint8) => ipcRenderer.invoke('render-write-frame', uint8),
  renderFinish: () => ipcRenderer.invoke('render-finish'),
  renderCancel: () => ipcRenderer.invoke('render-cancel'),

  onRenderProgress: (cb) => {
    ipcRenderer.removeAllListeners('render-progress');
    ipcRenderer.on('render-progress', (_, data) => cb(data));
    return () => ipcRenderer.removeAllListeners('render-progress');
  },
  onRenderClosed: (cb) => {
    ipcRenderer.removeAllListeners('render-closed');
    ipcRenderer.on('render-closed', (_, data) => cb(data));
    return () => ipcRenderer.removeAllListeners('render-closed');
  }
});
