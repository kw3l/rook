// Bridge for Rook's own UI (never loaded into chess.com).
const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (fn) => {
  const handler = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('rook', {
  init: () => ipcRenderer.invoke('init'),
  gamesReady: () => ipcRenderer.send('games:ready'),
  openGame: (id) => ipcRenderer.send('games:open', id),
  closeGame: (id) => ipcRenderer.send('games:close', id),
  newGame: () => ipcRenderer.send('games:new'),
  onGames: on('games'),
  go: (url) => ipcRenderer.send('nav:go', url),
  back: () => ipcRenderer.send('nav:back'),
  forward: () => ipcRenderer.send('nav:forward'),
  reload: () => ipcRenderer.send('nav:reload'),
  pick: (on) => ipcRenderer.send('pick', on),
  onPicking: on('picking'),
  setPanel: (open) => ipcRenderer.send('panel', open),
  setPage: (open) => ipcRenderer.send('page', open),
  onClosePage: on('page:close'),
  insights: (username) => ipcRenderer.invoke('insights', username),
  review: (url) => ipcRenderer.invoke('review', url),
  reviewTotals: (urls) => ipcRenderer.invoke('review:totals', urls),
  startReview: (urls) => ipcRenderer.invoke('review:start', urls),
  stopReview: () => ipcRenderer.send('review:stop'),
  onReview: on('review:progress'),
  findGame: (url) => ipcRenderer.invoke('review:find', url),
  copyPgn: (url) => ipcRenderer.invoke('review:pgn', url),
  onOpenReview: on('review:open'),
  onLive: on('live'),
  onHint: on('hint'),
  onIcons: on('icons'),
  setSettings: (partial) => ipcRenderer.send('settings:set', partial),
  stats: (username) => ipcRenderer.invoke('stats', username),
  statsCached: (username) => ipcRenderer.invoke('stats:cached', username),
  copyTheme: () => ipcRenderer.send('theme:copy'),
  pasteTheme: () => ipcRenderer.invoke('theme:paste'),
  copy: (text) => ipcRenderer.send('clipboard', text),
  external: (url) => ipcRenderer.send('external', url),
  login: () => ipcRenderer.send('login:start'),
  cancelLogin: () => ipcRenderer.send('login:cancel'),
  logout: () => ipcRenderer.send('logout'),
  account: () => ipcRenderer.invoke('account'),
  checkUpdate: () => ipcRenderer.send('update:check'),
  update: () => ipcRenderer.send('update:go'),
  updateNotes: () => ipcRenderer.send('update:notes'),
  onUpdate: on('update'),
  onLogin: on('login'),
  onAccount: on('account'),
  onNav: on('nav'),
  onTheme: on('theme'),
  onSettings: on('settings'),
  onShortcut: on('shortcut'),
});
