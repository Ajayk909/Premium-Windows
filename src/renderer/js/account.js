// Google account in the app: sign in, import from YouTube, stay in sync, sign out.
// The OAuth work happens in the main process (src/main/google.js); this keeps the UI in step.
import { api, toast, h, ic, dialog } from './ui.js';
import { lib, settings, set, emit, on } from './state.js';

export const account = { signedIn: false, profile: null, busy: false, status: null };

/** YouTube sign-in inside the player (separate from the Google import above). */
export const ytAccount = { signedIn: false, profile: null, busy: false, expired: false };
const reloadHooks = new Set();
export const onPlayerAccountChange = (fn) => { reloadHooks.add(fn); return () => reloadHooks.delete(fn); };

export async function loadYt() {
  try {
    const s = await api.call('ytacct:status');
    ytAccount.signedIn = !!s.signedIn;
    ytAccount.profile = s.profile || null;
    // You'd connected the player before and now it isn't signed in: the sign-in has ended.
    ytAccount.expired = !!settings.ytConnected && !s.signedIn;
  } catch {}
  changed();
}

// Keep an eye on it while Premium is open.
setInterval(() => { if (settings.ytConnected) loadYt(); }, 30 * 60 * 1000);

export async function ytSignIn() {
  if (ytAccount.busy) return false;
  ytAccount.busy = true;
  changed();
  try {
    const r = await api.call('ytacct:signIn');
    ytAccount.signedIn = !!r.signedIn;
    ytAccount.profile = r.profile || null;
    if (r.signedIn) {
      toast(`Signed in to YouTube${r.profile?.name ? ' as ' + r.profile.name : ''}`);
      reloadHooks.forEach((fn) => fn());
    }
    return !!r.signedIn;
  } catch (e) {
    toast(String(e.message || e));
    return false;
  } finally {
    ytAccount.busy = false;
    changed();
  }
}

/**
 * Google blocks signing in from inside apps, so the player borrows your sign-in from your own
 * browser instead: you export youtube.com's cookies to a file there and pick it here.
 * Resolves true once the player is signed in.
 */
export function ytConnectDialog() {
  return new Promise((resolve) => {
    let finished = false;
    const step = (n, title, body) => h('div.connect-step', h('span.connect-num', String(n)), h('div', h('b', title), body ? h('p', body) : null));
    const status = h('div.connect-status');
    const choose = h('button.btn.primary', { onclick: async () => {
      choose.disabled = true;
      try {
        const r = await api.call('ytacct:importCookies');
        if (!r) return;
        if (r.signedIn) {
          ytAccount.signedIn = true;
          ytAccount.expired = false;
          ytAccount.profile = r.profile || null;
          set('ytConnected', true);
          changed();
          reloadHooks.forEach((fn) => fn());
          toast(`Player signed in to YouTube${r.profile?.name ? ' as ' + r.profile.name : ''}`);
          finished = true;
          d.close();
          resolve(true);
        } else {
          status.textContent = r.expired
            ? 'That sign-in has already ended. Sign in to youtube.com again in a private window and export a fresh file.'
            : r.imported
            ? 'That file has YouTube cookies, but not a signed-in session. Make sure you\'re signed in on youtube.com, then export again.'
            : 'No YouTube cookies in that file. Export it while youtube.com is the open tab.';
        }
      } catch (e) {
        status.textContent = String(e.message || e);
      } finally {
        choose.disabled = false;
      }
    } }, ic('upload', 18), 'Choose cookies.txt');
    const d = dialog('Use your browser\'s YouTube sign-in', [
      h('p.connect-intro', 'Google doesn\'t allow signing in from inside apps, so Premium\'s player uses the sign-in you already have in Brave, Edge or Chrome. You only do this once every few weeks.'),
      step(1, 'Add the “Get cookies.txt LOCALLY” extension', 'Free and open source, from your browser\'s extension store. It saves the file on your PC and sends nothing anywhere.'),
      step(2, 'Open youtube.com, signed in', 'A private window works best (turn on “Allow in private/incognito” for the extension): sign in there, export, then close the window so the sign-in isn\'t refreshed away.'),
      step(3, 'Click the extension → Export', 'It saves www.youtube.com_cookies.txt to Downloads.'),
      step(4, 'Choose that file here', 'Then delete it — it works like a password for your account.'),
      status,
      h('div.dialog-actions', h('button.btn.ghost', { onclick: () => d.close() }, 'Cancel'), choose)
    ], { wide: true, onClose: () => { if (!finished) resolve(false); } });
  });
}

export async function ytSignOut() {
  await api.call('ytacct:signOut').catch(() => {});
  ytAccount.signedIn = false;
  ytAccount.expired = false;
  ytAccount.profile = null;
  set('ytConnected', false);
  changed();
  reloadHooks.forEach((fn) => fn());
  toast('Signed out of YouTube in the player');
}

function changed() { emit('account'); }
export const onAccount = (fn) => on('account', fn);

window.premium.on('google:progress', (text) => {
  account.status = text;
  changed();
});

export async function load() {
  try {
    const s = await api.call('google:status');
    account.signedIn = !!s.signedIn;
    account.profile = s.profile || null;
  } catch {}
  changed();
}

export async function signIn() {
  if (account.busy) return;
  account.busy = true;
  account.status = 'Opening Google in your browser…';
  changed();
  try {
    account.profile = await api.call('google:signIn');
    account.signedIn = true;
    toast(`Signed in as ${account.profile?.name || 'you'}`);
    account.busy = false;
    await importAll();
  } catch (e) {
    account.status = String(e.message || e);
  } finally {
    account.busy = false;
    changed();
  }
}

export function cancel() {
  api.call('google:cancel').catch(() => {});
}

export async function signOut() {
  await api.call('google:signOut').catch(() => {});
  account.signedIn = false;
  account.profile = null;
  account.status = null;
  changed();
  toast('Signed out of Google');
}

/** Brings subscriptions, playlists and liked videos over from YouTube (merges, never deletes). */
export async function importAll(quiet = false) {
  if (!account.signedIn || account.busy) return;
  account.busy = true;
  changed();
  try {
    const data = await api.call('google:import');
    const newSubs = lib.addSubscriptions(data.channels);
    let videoCount = 0;
    for (const p of data.playlists) { lib.upsertPlaylist(p.name, p.sourceID, p.videos); videoCount += p.videos.length; }
    const newLiked = lib.mergeLiked(data.liked);
    set('lastSync', Date.now());
    const summary = `Imported ${data.channels.length} subscriptions (${newSubs} new), ${data.playlists.length} playlists (${videoCount} videos) and ${newLiked} new liked videos.`;
    account.status = quiet ? null : summary;
    if (!quiet) toast('Imported from YouTube');
    else if (newSubs > 0) toast(`${newSubs} new subscriptions from YouTube`);
  } catch (e) {
    account.status = `Import stopped: ${e.message || e}`;
    if (/sign in again/i.test(account.status)) { account.signedIn = false; account.profile = null; }
  } finally {
    account.busy = false;
    changed();
  }
}

/** At launch: keep the profile fresh and, once a day, pick up new subscriptions. */
export async function refreshOnLaunch() {
  loadYt();
  await load();
  if (!account.signedIn) return;
  api.call('google:profile').then((p) => { if (p) { account.profile = p; changed(); } }).catch(() => {});
  if (!settings.syncOnLaunch) return;
  if (settings.lastSync && Date.now() - settings.lastSync < 20 * 3600 * 1000) return;
  importAll(true);
}
