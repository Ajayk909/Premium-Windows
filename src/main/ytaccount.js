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

// A normal desktop sign-in URL. The old one used uilel=3 (Google's stripped-down "embedded"
// login UI), which gets the most scrutiny and is where "this browser may not be secure" shows up.
const SIGNIN_URL = 'https://accounts.google.com/ServiceLogin?service=youtube&hl=en'
  + '&continue=' + encodeURIComponent('https://www.youtube.com/');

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

/**
 * Bring your YouTube sign-in over from your own browser: the cookies.txt file you exported
 * yourself (Netscape format, e.g. with the "Get cookies.txt LOCALLY" extension). Only
 * youtube.com / google.com cookies are read; the file isn't kept.
 */
export async function importCookiesFile(text) {
  const jar = ses().cookies;
  let n = 0;
  for (let line of String(text).split(/\r?\n/)) {
    let httpOnly = false;
    if (line.startsWith('#HttpOnly_')) { httpOnly = true; line = line.slice(10); }
    if (!line || line.startsWith('#')) continue;
    const parts = line.split('\t');
    if (parts.length < 7) continue;
    const [domain, , path, secure, expiry, name, ...rest] = parts;
    const host = domain.replace(/^\./, '');
    if (!/(^|\.)(youtube|google)\.com$/.test(host)) continue;
    try {
      await jar.set({
        url: `https://${host}${path || '/'}`,
        name,
        value: rest.join('\t'),
        domain: domain.startsWith('.') ? domain : undefined,
        path: path || '/',
        secure: secure === 'TRUE' || /^__(Secure|Host)-/.test(name),
        httpOnly,
        expirationDate: +expiry > 0 ? +expiry : Math.floor(Date.now() / 1000) + 365 * 86400,
        sameSite: 'no_restriction'
      });
      n++;
    } catch {}
  }
  return { imported: n, signedIn: await isSignedIn() };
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
