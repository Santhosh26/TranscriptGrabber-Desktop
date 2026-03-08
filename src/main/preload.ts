import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  fetchTranscript: (url: string, language?: string, format?: string, refresh?: boolean) =>
    ipcRenderer.invoke('transcript:fetch', { url, language, format, refresh }),

  getHistory: () => ipcRenderer.invoke('history:list'),
  searchHistory: (query: string) => ipcRenderer.invoke('history:search', query),
  loadTranscript: (videoId: string, languageCode: string) =>
    ipcRenderer.invoke('history:load', { videoId, languageCode }),
  deleteHistory: (id: string) => ipcRenderer.invoke('history:delete', id),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  getStorageStats: () => ipcRenderer.invoke('history:stats'),

  saveFile: (defaultName: string, content: string, filters: { name: string; extensions: string[] }[]) =>
    ipcRenderer.invoke('dialog:save', { defaultName, content, filters }),

  notify: (title: string, body: string) =>
    ipcRenderer.invoke('notify', { title, body }),

  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),

  // Playlist support
  fetchPlaylistVideos: (url: string) =>
    ipcRenderer.invoke('playlist:fetch-videos', url),

  // Clipboard
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),

  // Listen for tray events
  onPasteAndGrab: (callback: (url: string) => void) => {
    ipcRenderer.on('paste-and-grab', (_event, url: string) => callback(url));
  },
  onLoadVideo: (callback: (videoId: string, lang: string) => void) => {
    ipcRenderer.on('load-video', (_event, videoId: string, lang: string) => callback(videoId, lang));
  },

  // Auto-update notification
  onUpdateReady: (callback: (version: string) => void) => {
    ipcRenderer.on('update-ready', (_event, version: string) => callback(version));
  },

  platform: process.platform,
});
