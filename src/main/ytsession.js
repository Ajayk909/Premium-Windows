// The hidden YouTube player runs in its own browser session ("persist:ytplayer"):
//  - a normal Chrome user agent and YouTube's cookie-consent cookie, so the watch page loads cleanly
//  - ad and tracker blocking with Ghostery's engine and its prebuilt lists (EasyList, uBlock
//    Origin filters…). The lists are downloaded and cached, then refreshed every 3 days, so
//    blocking keeps up with YouTube on its own.
//  - a small built-in block list that works even before (or without) the downloaded lists
import { session, net } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';

export const PARTITION = 'persist:ytplayer';

// The real Chromium version this Electron runs. UA, engine and client hints must all agree, or
// Google decides the browser "may not be secure" and refuses the sign-in.
const CHROME_FULL = (process.versions.chrome || '142.0.0.0');
const CHROME_MAJOR = CHROME_FULL.split('.')[0];
export const CHROME_UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR}.0.0.0 Safari/537.36`;

// Client hints for a plain desktop Chrome — crucially with NO "Electron" brand, which is the
// fingerprint that made Google flag the sign-in window last time.
const CH_UA = `"Chromium";v="${CHROME_MAJOR}", "Not=A?Brand";v="24", "Google Chrome";v="${CHROME_MAJOR}"`;
const CH_UA_FULL = `"Chromium";v="${CHROME_FULL}", "Not=A?Brand";v="24.0.0.0", "Google Chrome";v="${CHROME_FULL}"`;

/**
 * Make every request from the player session (the sign-in window shares it) present as a normal
 * desktop Chrome: rewrite the client-hint headers Electron would otherwise stamp with its own
 * brand, and keep the user-agent header in step. This is what gets the Google sign-in past the
 * "this browser or app may not be secure" block.
 */
function presentAsChrome(ses) {
  ses.webRequest.onBeforeSendHeaders((details, cb) => {
    let host = '';
    try { host = new URL(details.url).hostname; } catch {}
    if (!/(^|\.)(google|youtube|googleusercontent|ggpht|ytimg|gstatic|gvt1)\.com$/.test(host)) { cb({ requestHeaders: details.requestHeaders }); return; }
    const h = details.requestHeaders;
    for (const k of Object.keys(h)) {
      const lk = k.toLowerCase();
      if (lk === 'user-agent') h[k] = CHROME_UA;
      else if (lk === 'sec-ch-ua') h[k] = CH_UA;
      else if (lk === 'sec-ch-ua-full-version-list') h[k] = CH_UA_FULL;
      else if (lk === 'sec-ch-ua-mobile') h[k] = '?0';
      else if (lk === 'sec-ch-ua-platform') h[k] = '"Windows"';
      else if (lk === 'sec-ch-ua-platform-version') h[k] = '"15.0.0"';
      else if (lk === 'x-requested-with') delete h[k]; // only embedded Android WebViews send this
    }
    cb({ requestHeaders: h });
  });
}

const BASIC_BLOCK = [
  '*://*.doubleclick.net/*',
  '*://*.googleadservices.com/*',
  '*://*.googlesyndication.com/*',
  '*://*.google-analytics.com/*',
  '*://www.youtube.com/pagead/*',
  '*://www.youtube.com/api/stats/ads*',
  '*://www.youtube.com/api/stats/qoe?*adformat*',
  '*://www.youtube.com/ptracking*',
  '*://www.youtube.com/get_midroll_*',
  '*://www.youtube.com/youtubei/v1/log_event*',
  '*://www.youtube.com/generate_204*',
  // The hidden player only needs the video. Skip the watch page's thumbnails, avatars, emoji and
  // fonts, which are a big part of what makes the first load slow.
  '*://i.ytimg.com/vi/*',
  '*://i.ytimg.com/vi_webp/*',
  '*://i.ytimg.com/an_webp/*',
  '*://yt3.ggpht.com/*',
  '*://yt3.googleusercontent.com/*',
  '*://fonts.gstatic.com/*',
  '*://fonts.googleapis.com/*',
  '*://www.gstatic.com/youtube/img/*',
  '*://www.youtube.com/youtubei/v1/live_chat/*',
  '*://www.youtube.com/s/desktop/*/cssbin/www-onepick*'
];

const BASIC_BLOCK_FILTERS = ['||www.youtube.com/pagead/^', '||www.youtube.com/api/stats/ads^', '||www.youtube.com/ptracking^', '||www.youtube.com/get_midroll_^'];

// The same, as filters for the Ghostery engine once it takes over.
const SPEED_FILTERS = [
  '||i.ytimg.com^$image',
  '||yt3.ggpht.com^',
  '||yt3.googleusercontent.com^',
  '||fonts.gstatic.com^',
  '||fonts.googleapis.com^',
  '||www.gstatic.com/youtube/img/^',
  '||www.youtube.com/youtubei/v1/live_chat/^'
];

export async function setup(userData) {
  const ses = session.fromPartition(PARTITION);
  ses.setUserAgent(CHROME_UA);
  presentAsChrome(ses);
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen' || permission === 'media'));
  const twoYears = Math.floor(Date.now() / 1000) + 2 * 365 * 86400;
  for (const c of [{ name: 'SOCS', value: 'CAI' }, { name: 'CONSENT', value: 'YES+' }]) {
    await ses.cookies.set({ url: 'https://www.youtube.com', domain: '.youtube.com', path: '/', secure: true, expirationDate: twoYears, ...c }).catch(() => {});
  }

  // Built-in list first, so nothing slips through while the full lists load.
  ses.webRequest.onBeforeRequest({ urls: BASIC_BLOCK }, (_d, cb) => cb({ cancel: true }));

  // Ghostery engine (replaces the built-in listener once it's ready).
  (async () => {
    try {
      const { ElectronBlocker } = await import('@ghostery/adblocker-electron');
      const cacheFile = path.join(userData, 'adblock-engine.bin');
      const stat = await fs.stat(cacheFile).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > 3 * 86400 * 1000) await fs.rm(cacheFile, { force: true });
      const blocker = await ElectronBlocker.fromPrebuiltAdsAndTracking((url, init) => net.fetch(url, init), {
        path: cacheFile,
        read: fs.readFile,
        write: fs.writeFile
      });
      try { blocker.updateFromDiff({ added: [...SPEED_FILTERS, ...BASIC_BLOCK_FILTERS] }); } catch {}
      blocker.enableBlockingInSession(ses);
      console.log('[adblock] Ghostery engine active');
    } catch (e) {
      console.warn('[adblock] using the built-in list only:', e?.message || e);
    }
  })();

  return ses;
}
