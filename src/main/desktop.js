// Windows desktop integration: previous / play / next buttons on the taskbar preview, a tray icon
// with controls, optional "close to tray", and hotkeys that work while you're in another app.
// The main process only shows the controls; the page does the actual playing.
import { app, Tray, Menu, nativeImage, globalShortcut } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const icon = (name) => nativeImage.createFromPath(path.join(here, 'icons', `${name}.png`));

let win = null;
let tray = null;
let media = { has: false, playing: false, title: '', channel: '' };
let prefs = { closeToTray: false, globalHotkeys: true };
let quitting = false;

const send = (cmd) => { if (win && !win.isDestroyed()) win.webContents.send('media:command', cmd); };

export function attach(window) {
  win = window;
  win.on('close', (e) => {
    if (prefs.closeToTray && !quitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('show', updateThumbar);
  createTray();
  updateThumbar();
  registerHotkeys();
}

export function setQuitting() { quitting = true; }
export function isQuitting() { return quitting; }

export function setPrefs(p) {
  prefs = { ...prefs, ...p };
  registerHotkeys();
  updateTray();
}

export function setMedia(m) {
  media = { ...media, ...m };
  updateThumbar();
  updateTray();
}

function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// ---------- Taskbar thumbnail buttons ----------

function updateThumbar() {
  if (!win || win.isDestroyed() || process.platform !== 'win32') return;
  const off = !media.has;
  win.setThumbarButtons([
    { tooltip: 'Previous', icon: icon('prev'), flags: off ? ['disabled'] : [], click: () => send('prev') },
    { tooltip: media.playing ? 'Pause' : 'Play', icon: icon(media.playing ? 'pause' : 'play'), flags: off ? ['disabled'] : [], click: () => send('toggle') },
    { tooltip: 'Next', icon: icon('next'), flags: off ? ['disabled'] : [], click: () => send('next') }
  ]);
  win.setThumbnailToolTip(media.has && media.title ? `${media.title}${media.channel ? ' — ' + media.channel : ''}` : 'Premium');
}

// ---------- Tray ----------

function createTray() {
  if (tray) return;
  tray = new Tray(icon('tray'));
  tray.setToolTip('Premium');
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
  updateTray();
}

function updateTray() {
  if (!tray) return;
  const title = media.has && media.title ? (media.title.length > 48 ? media.title.slice(0, 46) + '…' : media.title) : 'Nothing playing';
  tray.setToolTip(media.has && media.title ? `Premium — ${media.title}` : 'Premium');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: title, enabled: false },
    { type: 'separator' },
    { label: media.playing ? 'Pause' : 'Play', enabled: media.has, click: () => send('toggle') },
    { label: 'Next', enabled: media.has, click: () => send('next') },
    { label: 'Previous', enabled: media.has, click: () => send('prev') },
    { type: 'separator' },
    { label: 'Show Premium', click: showWindow },
    { label: 'Keep running in the tray when closed', type: 'checkbox', checked: !!prefs.closeToTray, click: (item) => { prefs.closeToTray = item.checked; if (win && !win.isDestroyed()) win.webContents.send('prefs:changed', { closeToTray: item.checked }); } },
    { type: 'separator' },
    { label: 'Quit Premium', click: () => { quitting = true; app.quit(); } }
  ]));
}

// ---------- Global hotkeys ----------

const HOTKEYS = {
  MediaPlayPause: 'toggle',
  MediaNextTrack: 'next',
  MediaPreviousTrack: 'prev',
  'Control+Alt+Space': 'toggle',
  'Control+Alt+Right': 'next',
  'Control+Alt+Left': 'prev',
  'Control+Alt+Up': 'volup',
  'Control+Alt+Down': 'voldown'
};

function registerHotkeys() {
  if (!app.isReady()) return;
  globalShortcut.unregisterAll();
  if (!prefs.globalHotkeys) return;
  for (const [accel, cmd] of Object.entries(HOTKEYS)) {
    try { globalShortcut.register(accel, () => send(cmd)); } catch {}
  }
}

app.on('will-quit', () => { if (app.isReady()) globalShortcut.unregisterAll(); });
app.on('before-quit', () => { quitting = true; });
