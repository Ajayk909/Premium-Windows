// Updates inside the app. Every GitHub Actions build publishes the installer plus latest.yml
// (version + checksum) to GitHub Releases; Premium checks that file, downloads the new
// installer in the background, verifies it, and installs it when you click "Restart to update".
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import electronUpdater from 'electron-updater';

const { autoUpdater } = electronUpdater;

let state = { status: 'idle', version: null, progress: 0, error: null };
let notify = () => {};
let timer = 0;

function set(patch) {
  state = { ...state, ...patch };
  notify(state);
}

export function getState() {
  return { ...state, current: app.getVersion(), enabled: app.isPackaged };
}

// Windows puts update downloads and the installer's unpacking in C:\Users\…\AppData. When
// Premium is installed on another drive (yours is on D: because C: is full), keep all of that on
// the same drive as Premium instead: a "Premium-update-cache" folder next to the install folder.
function updateDir() {
  const installDir = path.dirname(process.execPath);
  if (process.platform !== 'win32' || /^c:/i.test(installDir)) return null;
  const dir = path.join(path.dirname(installDir), 'Premium-update-cache');
  try {
    fs.mkdirSync(path.join(dir, 'tmp'), { recursive: true });
    return dir;
  } catch {
    return null;
  }
}

export function init(onChange) {
  notify = (s) => onChange({ ...s, current: app.getVersion(), enabled: app.isPackaged });
  if (!app.isPackaged) return; // running from source: nothing to update
  const dir = updateDir();
  if (dir) {
    try { Object.defineProperty(autoUpdater.app, 'baseCachePath', { get: () => dir, configurable: true }); } catch {}
    // Also when the update installs on quit: the installer unpacks into TEMP.
    process.env.TEMP = process.env.TMP = path.join(dir, 'tmp');
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;
  autoUpdater.logger = null;
  autoUpdater.on('checking-for-update', () => set({ status: 'checking', error: null }));
  autoUpdater.on('update-not-available', () => set({ status: 'current', error: null }));
  autoUpdater.on('update-available', (info) => set({ status: 'downloading', version: info?.version || null, progress: 0 }));
  autoUpdater.on('download-progress', (p) => set({ status: 'downloading', progress: Math.round(p?.percent || 0) }));
  autoUpdater.on('update-downloaded', (info) => set({ status: 'ready', version: info?.version || state.version, progress: 100 }));
  autoUpdater.on('error', (err) => set({ status: 'error', error: String(err?.message || err).split('\n')[0].slice(0, 200) }));
  // Check shortly after launch, then every 4 hours while Premium is open.
  setTimeout(check, 8000);
  timer = setInterval(check, 4 * 3600 * 1000);
  void timer;
}

export async function check() {
  if (!app.isPackaged) return getState();
  if (state.status === 'downloading' || state.status === 'ready') return getState();
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    set({ status: 'error', error: String(err?.message || err).split('\n')[0].slice(0, 200) });
  }
  return getState();
}

export function install() {
  if (state.status !== 'ready') return false;
  app.removeAllListeners('window-all-closed');
  // The installer unpacks into TEMP; point it at the same drive as Premium.
  const dir = updateDir();
  if (dir) process.env.TEMP = process.env.TMP = path.join(dir, 'tmp');
  // Silent install into the same folder, then start Premium again.
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return true;
}
