// Signing in to YouTube inside the player (the "persist:ytplayer" session).
//
// Why: YouTube sometimes stops signed-out players with "Sign in to confirm you're not a bot".
// A signed-in player almost never sees that, and it also gives Premium your own YouTube
// recommendations (Home, Up next, autoplay) instead of anonymous ones.
//
// The sign-in happens on Google's real page in a small window. Premium never sees your password:
// it only reads the session cookies Google sets, the same way a browser keeps you signed in.
import { BrowserWindow, session } from 'electron';
import crypto from 'node:crypto';
import { PARTITION, CHROME_UA } from './ytsession.js';

const SIGNIN_URL = 'https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&hl=en'
  + '&continue=' + encodeURIComponent('https://www.youtube.com/signin?action_handle_signin=true&app=desktop&hl=en&next=' + encodeURIComponent('https://www.youtube.com/'));

const ses = () => session.fromPartition(PARTITION);

async function sapisid() {
  const jar = ses().cookies;
  for (const name of ['SAPISID', '__Secure-3PAPISID', '__Secure-1PAPISID']) {
    const c = await jar.get({ url: 'https://www.youtube.com', name }).catch(() => []);
    if (c?.[0]?.value) return c[0].value;
  }
  return null;
}

export async function isSignedIn() {
  return !!(await sapisid());
}

/** Headers that make YouTube's web API answer as your signed-in account. */
export async function authHeaders() {
  const id = await sapisid();
  if (!id) return null;
  const ts = Math.floor(Date.now() / 1000);
  const origin = 'https://www.youtube.com';
  const hash = crypto.createHash('sha1').update(`${ts} ${id} ${origin}`).digest('hex');
  return {
    Authorization: `SAPISIDHASH ${ts}_${hash} SAPISID1PHASH ${ts}_${hash} SAPISID3PHASH ${ts}_${hash}`,
    'X-Origin': origin,
    'X-Goog-AuthUser': '0'
  };
}

let signInWin = null;

export function signIn(parent) {
  if (signInWin && !signInWin.isDestroyed()) { signInWin.focus(); return Promise.resolve(false); }
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearInterval(timer);
      if (signInWin && !signInWin.isDestroyed()) signInWin.close();
      signInWin = null;
      resolve(ok);
    };
    signInWin = new BrowserWindow({
      parent: parent || undefined,
      width: 480,
      height: 720,
      title: 'Sign in to YouTube — Premium',
      autoHideMenuBar: true,
      backgroundColor: '#ffffff',
      webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false }
    });
    signInWin.setMenuBarVisibility(false);
    signInWin.webContents.setUserAgent(CHROME_UA);
    signInWin.webContents.setWindowOpenHandler(({ url }) => {
      signInWin.loadURL(url);
      return { action: 'deny' };
    });
    signInWin.on('closed', () => finish(false));
    signInWin.loadURL(SIGNIN_URL, { userAgent: CHROME_UA });
    // Done as soon as Google has signed the session in and handed it back to YouTube.
    const timer = setInterval(async () => {
      if (!signInWin || signInWin.isDestroyed()) return;
      const url = signInWin.webContents.getURL();
      if (/^https:\/\/(www\.)?youtube\.com\//.test(url) && !/signin/.test(url) && (await isSignedIn())) finish(true);
    }, 800);
  });
}

export async function signOut() {
  await ses().clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] }).catch(() => {});
  // Keep the cookie-consent answer so the player doesn't show the consent page.
  const twoYears = Math.floor(Date.now() / 1000) + 2 * 365 * 86400;
  for (const c of [{ name: 'SOCS', value: 'CAI' }, { name: 'CONSENT', value: 'YES+' }]) {
    await ses().cookies.set({ url: 'https://www.youtube.com', domain: '.youtube.com', path: '/', secure: true, expirationDate: twoYears, ...c }).catch(() => {});
  }
  return true;
}
