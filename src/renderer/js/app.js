// App shell: title bar, sidebar, router, mini player, keyboard shortcuts and theming.
import { h, ic, api, nav, toast, avatar, closeMenu, handleLink } from './ui.js';
import * as state from './state.js';
import { settings, library } from './state.js';
import * as player from './player.js';
import * as engine from './engine.js';
import './preview.js';
import './fx.js';
import * as spatial from './spatial.js';
import { transition, slider, flush, transitioning } from './motion.js';
import { homeView } from './views/home.js';
import { searchView, attachSearchBox } from './views/search.js';
import { watchView } from './views/watch.js';
import { shortsView } from './views/shorts.js';
import { subsView } from './views/subs.js';
import { youView, listView, playlistsView, playlistView, statsView, ytPlaylistView } from './views/you.js';
import { channelView } from './views/channel.js';
import { settingsView } from './views/settings.js';
import { castDialog } from './views/cast.js';
import { account, onAccount, refreshOnLaunch, ytAccount, ytConnectDialog } from './account.js';

const VIEWS = {
  home: homeView,
  search: searchView,
  watch: watchView,
  shorts: shortsView,
  subscriptions: subsView,
  you: youView,
  list: listView,
  playlists: playlistsView,
  playlist: playlistView,
  ytplaylist: ytPlaylistView,
  stats: statsView,
  channel: channelView,
  settings: settingsView
};

const SIDEBAR_SECTION = { home: 'home', shorts: 'shorts', subscriptions: 'subscriptions', you: 'you', list: 'you', playlists: 'you', playlist: 'you', stats: 'you', settings: 'settings' };

// ---------- Shell ----------

const main = h('main');
main.id = 'main';
const banner = h('div.banner-slot');
const content = h('div.content');
main.append(banner, content);

const sidebar = h('nav.sidebar');
const searchSlot = h('div.search-slot');
const backBtn = h('button.icon-btn.nav-btn', { title: 'Back (Alt+←)', onclick: () => back() }, ic('back', 20));
const fwdBtn = h('button.icon-btn.nav-btn', { title: 'Forward (Alt+→)', onclick: () => forward() }, ic('forward', 20));

const titlebar = h('header.titlebar',
  h('div.tb-left',
    h('button.icon-btn', { title: 'Menu', onclick: () => toggleSidebar() }, ic('menu')),
    backBtn, fwdBtn,
    h('button.brand', { title: 'Home', onclick: () => go('home', {}, { section: true }) }, h('span.brand-logo', ic('logo', 28)), h('span.brand-name', 'Premium'))
  ),
  h('div.tb-center', searchSlot),
  h('div.tb-right',
    h('button.icon-btn', { title: 'Cast to TV', onclick: () => castDialog(player.P.current) }, ic('cast')),
    h('button.icon-btn', { title: 'Switch theme', onclick: (e) => themeMenu(e.currentTarget) }, ic('palette')),
    h('button.tb-avatar', { title: 'You', onclick: () => go('you') }, avatar(null, settings.name || 'You', 32))
  ),
  h('div.tb-window-space')
);

const miniShell = h('div.mini.glass-strong');
const miniVideoSlot = h('div.mini-video');
const miniTitle = h('div.mini-title');
const miniChannel = h('div.mini-channel');
const miniPlay = h('button.icon-btn.mini-play', { title: 'Play/Pause', onclick: (e) => { e.stopPropagation(); player.toggle(); } }, ic('play', 20));
const miniProgress = h('div.mini-progress', h('div'));
miniShell.append(
  miniVideoSlot,
  h('div.mini-info', { onclick: () => openWatch() },
    h('div.mini-text', miniTitle, miniChannel),
    h('div.mini-actions',
      h('button.icon-btn', { title: 'Previous', onclick: (e) => { e.stopPropagation(); player.prev(); } }, ic('prev', 18)),
      miniPlay,
      h('button.icon-btn', { title: 'Next', onclick: (e) => { e.stopPropagation(); player.next(); } }, ic('next', 18)),
      h('button.icon-btn', { title: 'Open (i)', onclick: (e) => { e.stopPropagation(); openWatch(); } }, ic('fullscreen', 18)),
      h('button.icon-btn', { title: 'Close', onclick: (e) => { e.stopPropagation(); player.stop(); } }, ic('close', 18)))),
  miniProgress
);
miniVideoSlot.addEventListener('click', () => openWatch());

const backdrop = h('div.backdrop', h('div.blob.b1'), h('div.blob.b2'), h('div.blob.b3'), h('div.blob.b4'), h('div.leak'));

// Spatial Glass turns the app into one pane of glass. In the other themes the stage is just a
// pass-through (display: contents).
const stage = h('div.stage', spatial.ambience, titlebar, h('div.shell', sidebar, main));

document.body.append(backdrop, stage, spatial.ornament, miniShell);
spatial.init({ stage, main, go, current: () => currentEntry() });

// ---------- Theming ----------

const THEMES = [
  { id: 'spatial', name: 'Spatial Glass', sub: 'Default' },
  { id: 'pearl', name: 'Pearl Glass', sub: 'Light glass' },
  { id: 'classic', name: 'Classic', sub: 'Clean white' },
  { id: 'daylight', name: 'Daylight', sub: 'Red & white' },
  { id: 'midnight', name: 'Midnight Glass', sub: 'Dark' }
];
export { THEMES };

export function applyTheme() {
  const name = state.themeName();
  const root = document.documentElement;
  root.dataset.theme = name;
  root.dataset.glass = name === 'classic' ? '0' : '1';
  root.classList.toggle('dark', name === 'midnight' || name === 'pearl-evening' || name === 'spatial');
  spatial.apply(name === 'spatial');
  // Spatial Glass keeps Back/Forward next to the search field, so the logo always has room.
  const navHome = name === 'spatial' ? titlebar.querySelector('.tb-center') : titlebar.querySelector('.tb-left');
  if (backBtn.parentElement !== navHome) {
    if (name === 'spatial') navHome.prepend(backBtn, fwdBtn);
    else titlebar.querySelector('.tb-left .brand').before(backBtn, fwdBtn);
  }
  root.style.setProperty('--ambient', String(settings.ambient ? settings.ambientStrength ?? 0.65 : 0));
  requestAnimationFrame(() => {
    const cs = getComputedStyle(root);
    const ink = cs.getPropertyValue('--ink').trim() || '#1C1D24';
    const bg = cs.getPropertyValue('--bg-solid').trim() || '#F1F1F6';
    const isSpatial = name === 'spatial';
    api.call('win:titlebar', '#00000000', root.classList.contains('dark') ? '#FFFFFF' : ink, isSpatial ? 48 : 56, bg).catch(() => {});
  });
  player.refreshAmbient();
}

function themeMenu(anchor) {
  import('./ui.js').then(({ menu }) => menu([
    { header: 'Theme' },
    ...THEMES.map((t) => ({ label: t.name, hint: t.sub, checked: settings.theme === t.id, action: (e) => switchTheme(t.id, e) })),
    '-',
    { header: 'Ambient light' },
    { el: spatial.ambientSlider() },
    settings.theme === 'pearl' ? '-' : null,
    settings.theme === 'pearl' ? { icon: 'moon', label: 'Evening mode', hint: 'Pearl turns smoky after 8 pm', checked: settings.eveningMode, action: () => { state.set('eveningMode', !settings.eveningMode); applyTheme(); } } : null,
  ], anchor));
}

/** Change theme with the new look spreading out in a circle from where you clicked. */
export async function switchTheme(id, e) {
  if (settings.theme === id) return;
  const x = e?.clientX ?? innerWidth - 140, y = e?.clientY ?? 34;
  const fromGlass = state.themeName() === 'spatial';
  const toGlass = id === 'spatial';
  const html = document.documentElement;
  // Glass on: switch Windows' acrylic on first, so the new look reveals onto it. Glass off: keep
  // the acrylic until the reveal is done, so the old look doesn't lose its backdrop mid-way.
  if (toGlass && !fromGlass) await spatial.warmGlass();
  if (fromGlass && !toGlass) spatial.holdGlass(true);
  transition(() => { state.set('theme', id); applyTheme(); }, ['theme'], {
    before() { html.classList.add('vt-flat'); },
    ready() {
      const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 8;
      try {
        html.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 720, easing: 'cubic-bezier(.65, 0, .25, 1)', fill: 'both', pseudoElement: '::view-transition-new(root)' });
      } catch {}
    },
    finished() { html.classList.remove('vt-flat'); if (fromGlass && !toGlass) spatial.holdGlass(false); }
  });
}

setInterval(() => {
  if (document.documentElement.dataset.theme !== state.themeName()) applyTheme();
}, 60_000);

// ---------- Router ----------

const stack = [];
let index = -1;

function currentEntry() { return stack[index]; }

// ---------- Continuity ----------
// Every navigation names the motion it wants (see the choreography in styles.css):
//   section-up/down  sidebar & tab bar sections — content moves the way the pill moves
//   forward / back   drilling into a channel, playlist, search… and returning
//   hero             a thumbnail grows into the player
//   to-mini / from-mini  the player shrinks into (or grows out of) the mini window
//   swap             replacing the page in place (next video on the watch page)

function sectionDir(toName) {
  const items = [...sidebar.querySelectorAll('.side-item[data-route]')];
  const from = items.findIndex((b) => b.classList.contains('on'));
  const to = items.findIndex((b) => b.dataset.route === toName);
  if (from < 0 || to < 0) return 'section-down';
  return to >= from ? 'section-down' : 'section-up';
}

function motionKind(from, toName, requested, fallback) {
  if (requested) return requested;
  const playing = player.P.current && !player.P.short;
  if (from?.name === 'watch' && toName !== 'watch' && toName !== 'shorts' && playing) return 'to-mini';
  if (toName === 'watch' && from?.name !== 'watch' && miniShell.classList.contains('show')) return 'from-mini';
  return fallback;
}

function navigate(kind, swap, opts = {}) {
  const heroEl = kind === 'hero' && opts.heroEl?.isConnected ? opts.heroEl : null;
  if (kind === 'hero' && !heroEl) kind = 'forward';
  let heroRadius = '12px';
  transition(swap, [kind], {
    before() {
      if (heroEl) { heroRadius = getComputedStyle(heroEl).borderRadius || '12px'; heroEl.classList.add('vt-hero-src'); heroEl.style.viewTransitionName = 'hero'; }
      if (kind === 'to-mini') miniShell.classList.add('no-anim');
    },
    after() {
      if (heroEl) { heroEl.style.viewTransitionName = ''; player.el.style.viewTransitionName = 'hero'; player.el.classList.add('vt-landing'); }
    },
    ready() {
      if (!heroEl) return;
      // Corners ease from the thumbnail's to the player's while it grows.
      const to = getComputedStyle(player.el).borderRadius || '20px';
      try {
        document.documentElement.animate({ borderRadius: [heroRadius, to] }, { duration: 512, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both', pseudoElement: '::view-transition-group(hero)' });
      } catch {}
    },
    finished() {
      if (heroEl) { heroEl.style.viewTransitionName = ''; heroEl.classList.remove('vt-hero-src'); player.el.style.viewTransitionName = ''; player.el.classList.remove('vt-landing'); }
      miniShell.classList.remove('no-anim');
    }
  });
}

export function go(name, params = {}, opts = {}) {
  closeMenu();
  flush();
  const cur = currentEntry();
  if (cur && cur.name === name && JSON.stringify(cur.params) === JSON.stringify(params) && !opts.force) {
    opts.prepare?.();
    if (name !== 'watch') main.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  const kind = motionKind(cur, name, opts.motion, opts.section ? sectionDir(name) : opts.replace ? 'swap' : 'forward');
  navigate(kind, () => {
    opts.prepare?.();
    // Section roots (sidebar) reuse their cached page so the feed stays where you left it.
    const entry = { name, params, view: null, scroll: 0 };
    const now = currentEntry();
    if (now) leave(now);
    if (opts.replace && index >= 0) {
      disposeEntry(stack[index]);
      stack[index] = entry;
    } else {
      for (const e of stack.splice(index + 1)) disposeEntry(e);
      stack.push(entry);
      index = stack.length - 1;
      // Keep the last 12 pages alive for instant Back.
      while (stack.length > 30) { disposeEntry(stack.shift()); index--; }
      stack.forEach((e, i) => { if (i < stack.length - 12 && e.view) { disposeEntry(e); e.view = null; } });
    }
    enter(entry, true);
  }, opts);
}

function leave(entry) {
  entry.scroll = main.scrollTop;
  entry.view?.onHide?.();
  if (entry.view?.el?.parentElement) entry.view.el.remove();
}

function disposeEntry(e) {
  if (!e?.view) return;
  e.view.destroy?.();
  e.view.el?.remove();
}

function enter(entry, fresh) {
  const make = VIEWS[entry.name] || VIEWS.home;
  if (!entry.view) entry.view = make(entry.params, ctx);
  content.className = 'content page-' + entry.name;
  content.append(entry.view.el);
  entry.view.onShow?.();
  main.scrollTop = fresh ? 0 : entry.scroll;
  if (!fresh) requestAnimationFrame(() => { main.scrollTop = entry.scroll; });
  // Without a View Transition (reduced motion, full screen), fall back to a simple fade-up.
  entry.view.el.classList.remove('page-enter');
  if (!transitioning()) {
    void entry.view.el.offsetWidth;
    entry.view.el.classList.add('page-enter');
  }
  updateChrome();
}

export function back(opts = {}) {
  flush();
  if (index <= 0) return;
  const kind = motionKind(stack[index], stack[index - 1].name, opts.motion, 'back');
  navigate(kind, () => {
    leave(stack[index]);
    index--;
    enter(stack[index], false);
  }, opts);
}

export function forward(opts = {}) {
  flush();
  if (index >= stack.length - 1) return;
  const kind = motionKind(stack[index], stack[index + 1].name, opts.motion, 'forward');
  navigate(kind, () => {
    leave(stack[index]);
    index++;
    enter(stack[index], false);
  }, opts);
}

function updateChrome() {
  const entry = currentEntry();
  backBtn.disabled = index <= 0;
  fwdBtn.disabled = index >= stack.length - 1;
  const section = SIDEBAR_SECTION[entry?.name];
  for (const b of sidebar.querySelectorAll('[data-route]')) {
    const r = b.dataset.route;
    const on = r === entry?.name ? (r !== 'list' || b.dataset.kind === entry.params.kind) : (b.closest('.main-nav') && r === section && !['settings'].includes(section) && entry?.name !== r && !sidebar.querySelector(`.side-group:not(.main-nav) [data-route="${entry?.name}"]`));
    b.classList.toggle('on', !!on);
  }
  document.body.classList.toggle('on-watch', entry?.name === 'watch');
  document.body.classList.toggle('on-shorts', entry?.name === 'shorts');
  spatial.sync(section || entry?.name);
  syncPlayerPlacement();
}

const ctx = { go, back, applyTheme };

// ---------- Player placement ----------

function syncPlayerPlacement() {
  const onWatch = currentEntry()?.name === 'watch';
  if (!player.P.current) {
    miniShell.classList.remove('show');
    player.unmount();
    return;
  }
  if (player.P.short) {
    // Shorts place the player themselves.
    miniShell.classList.remove('show');
    return;
  }
  if (onWatch) {
    miniShell.classList.remove('show');
  } else {
    player.mount(miniVideoSlot, 'mini');
    miniShell.classList.add('show');
  }
  syncMini();
}

function syncMini() {
  const v = player.P.current;
  if (!v) return;
  miniTitle.textContent = v.title || '';
  miniChannel.textContent = v.channel || '';
  miniPlay.innerHTML = '';
  miniPlay.append(ic(player.isPlaying() ? 'pause' : 'play', 20));
}

function openWatch() {
  if (!player.P.current) return;
  const idx = stack.findIndex((e) => e.name === 'watch' && e.params.id === player.P.current.id);
  if (idx >= 0 && idx === index - 1) return back();
  go('watch', { id: player.P.current.id });
}

player.P.on('change', () => { syncPlayerPlacement(); });
player.P.on('details', syncMini);
player.P.on('state', syncMini);
player.P.on('time', (t) => {
  if (!miniShell.classList.contains('show')) return;
  const d = player.duration();
  miniProgress.firstChild.style.transform = `scaleX(${d ? t / d : 0})`;
});

// ---------- Navigation hooks used across the app ----------

nav.go = go;
nav.play = (v, opts = {}, fromEl = null) => {
  flush();
  const cur = currentEntry();
  if (cur?.name === 'watch') {
    player.play(v, opts);
    if (cur.params.id !== v.id) go('watch', { id: v.id }, { replace: true });
    return;
  }
  // The thumbnail you clicked grows into the player (player.play runs inside the transition, so
  // the old frame is captured clean).
  const thumb = fromEl ? (fromEl.matches?.('.thumb') ? fromEl : fromEl.querySelector?.('.thumb') || fromEl.closest?.('.thumb')) : null;
  go('watch', { id: v.id }, { motion: thumb ? 'hero' : undefined, heroEl: thumb, prepare: () => player.play(v, opts) });
};
nav.openShorts = (list, id) => {
  if (player.isPlaying()) player.pause();
  go('shorts', { list, id });
};
nav.queueNext = (v) => player.queueNext(v);
nav.cast = (v) => castDialog(v);
nav.seek = (t) => { player.seekTo(t); };
nav.toMini = () => { if (currentEntry()?.name === 'watch') { if (index > 0) back(); else go('home'); } };
nav.current = () => player.P.current;
nav.openWatch = () => openWatch();

// When the player switches video by itself (autoplay, next), keep the watch page in step.
player.P.on('change', () => {
  const cur = currentEntry();
  const v = player.P.current;
  if (v && cur?.name === 'watch' && cur.params.id !== v.id) {
    cur.params = { id: v.id };
    cur.view?.update?.();
  }
});

// ---------- Sidebar ----------

function sideItem(route, label, iconName, params = {}) {
  const b = h('button.side-item', { title: label, dataset: { route, ...(params.kind ? { kind: params.kind } : {}) } },
    h('span.side-icon', ic(iconName, 22, 'off'), ic(iconName + 'On', 22, 'on-icon')),
    h('span.side-label', label));
  b.addEventListener('click', () => {
    const cur = currentEntry();
    if (cur?.name === route && route !== 'list') {
      cur.view?.refresh?.();
      main.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    go(route, params, { section: true });
  });
  return b;
}

function libItem(route, label, iconName, params = {}) {
  const b = h('button.side-item.small', { title: label, dataset: { route, ...(params.kind ? { kind: params.kind } : {}) } }, h('span.side-icon', ic(iconName, 20)), h('span.side-label', label));
  b.addEventListener('click', () => go(route, params, { section: true }));
  return b;
}

function renderSidebar() {
  sidebar.innerHTML = '';
  const subs = library.subscriptions.slice(0, 40);
  sidebar.append(
    h('div.side-group.main-nav',
      sideItem('home', 'Home', 'home'),
      sideItem('shorts', 'Shorts', 'shorts'),
      sideItem('subscriptions', 'Subscriptions', 'subs'),
      sideItem('you', 'You', 'you')),
    h('div.side-sep'),
    h('div.side-group',
      h('div.side-heading', 'Library'),
      libItem('list', 'History', 'history', { kind: 'history' }),
      libItem('list', 'Watch later', 'clock', { kind: 'watchLater' }),
      libItem('list', 'Liked videos', 'like', { kind: 'liked' }),
      libItem('playlists', 'Playlists', 'playlist'),
      libItem('stats', 'Watch time', 'chart')),
    subs.length ? h('div.side-sep') : null,
    subs.length ? h('div.side-group.side-subs',
      h('div.side-heading', 'Subscriptions'),
      subs.map((c) => {
        const b = h('button.side-item.small.side-channel', { title: c.name }, avatar(c.avatar, c.name, 24), h('span.side-label', c.name));
        b.addEventListener('click', () => go('channel', { id: c.id, name: c.name }));
        return b;
      })) : null,
    h('div.side-sep'),
    h('div.side-group', libItem('settings', 'Settings', 'settings')),
    h('div.side-foot', 'Premium for Windows', h('br'), 'Open source · no ads')
  );
  updateChrome();
}

slider(sidebar, { items: '.side-item', active: '.side-item.on' });

function toggleSidebar() {
  state.set('sidebarCollapsed', !settings.sidebarCollapsed);
  document.body.classList.toggle('side-collapsed', settings.sidebarCollapsed);
}

state.on('library', debounce(renderSidebar, 400));
state.on('settings', (key) => {
  if (['autoplay', 'captionSize', 'dataSaver', 'ambient'].includes(key)) player.refreshSettings();
  if (key === 'ambient' || key === 'ambientStrength') { document.documentElement.style.setProperty('--ambient', String(settings.ambient ? settings.ambientStrength ?? 0.65 : 0)); spatial.refreshAmbience(); }
  if (key === 'theme' || key === 'eveningMode' || key === 'environment') applyTheme();
});

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// ---------- Keyboard & mouse ----------

document.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable;
  if (e.key === 'Escape') {
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    closeMenu();
    if (typing) e.target.blur();
    return;
  }
  if (typing) return;
  if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); back(); return; }
  if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); forward(); return; }
  if (e.key === '/' || (e.ctrlKey && e.key.toLowerCase() === 'k') || (e.ctrlKey && e.key.toLowerCase() === 'l')) {
    e.preventDefault();
    searchSlot.querySelector('input')?.focus();
    return;
  }
  if (e.ctrlKey && e.key.toLowerCase() === 'v') return;

  const onShorts = currentEntry()?.name === 'shorts';
  if (onShorts) { currentEntry().view?.key?.(e); return; }

  if (!player.P.current) return;
  const onWatch = currentEntry()?.name === 'watch' || document.fullscreenElement;
  const k = e.key;
  const handled = () => e.preventDefault();
  switch (k.toLowerCase()) {
    case 'k': handled(); player.toggle(); break;
    case ' ':
      if (e.target?.tagName === 'BUTTON') return;
      handled(); player.toggle(); break;
    case 'j': handled(); player.seekBy(-10); break;
    case 'l': handled(); player.seekBy(10); break;
    case 'arrowleft': if (onWatch) { handled(); player.seekBy(-5); } break;
    case 'arrowright': if (onWatch) { handled(); player.seekBy(5); } break;
    case 'arrowup': if (onWatch) { handled(); player.volumeBy(0.05); } break;
    case 'arrowdown': if (onWatch) { handled(); player.volumeBy(-0.05); } break;
    case 'f': handled(); if (currentEntry()?.name !== 'watch' && !document.fullscreenElement) openWatch(); player.toggleFullscreen(); break;
    case 't': if (onWatch) { handled(); player.toggleTheater(); } break;
    case 'm': handled(); player.toggleMute(); break;
    case 'c': handled(); player.toggleCaptions(); break;
    case 'i': handled(); if (currentEntry()?.name === 'watch') nav.toMini(); else openWatch(); break;
    case 'n': if (e.shiftKey) { handled(); player.next(); } break;
    case 'p': if (e.shiftKey) { handled(); player.prev(); } break;
    case '<': case ',': if (e.shiftKey || k === '<') { handled(); player.speedBy(-1); } break;
    case '>': case '.': if (e.shiftKey || k === '>') { handled(); player.speedBy(1); } break;
    case 'home': if (onWatch) { handled(); player.seekTo(0); } break;
    case 'end': if (onWatch) { handled(); player.seekTo(player.duration() - 1); } break;
    default:
      if (/^[0-9]$/.test(k) && onWatch) { handled(); player.seekTo(player.duration() * (+k / 10)); }
  }
});

// Mouse back/forward buttons.
window.addEventListener('mouseup', (e) => {
  if (e.button === 3) { e.preventDefault(); back(); }
  if (e.button === 4) { e.preventDefault(); forward(); }
});

// Paste a YouTube link anywhere to open it.
document.addEventListener('paste', (e) => {
  const tag = e.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  const text = e.clipboardData?.getData('text') || '';
  if (/youtu\.?be/.test(text)) { e.preventDefault(); handleLink(text.trim()); toast('Opening link…'); }
});

// Drag the window by the title bar's empty space; double-click to maximise is handled by Windows.
window.premium.on('window:fullscreen', (fs) => document.body.classList.toggle('win-fullscreen', fs));

// ---------- Reconnect banner ----------

let bannerDismissed = false;
function renderBanner() {
  banner.innerHTML = '';
  if (!ytAccount.expired || ytAccount.signedIn || bannerDismissed) return;
  banner.append(h('div.banner.glass',
    h('span.banner-icon', ic('you', 20)),
    h('div.banner-text',
      h('b', 'Your YouTube sign-in in the player has ended'),
      h('span', 'Bot checks and anonymous recommendations come back until you reconnect. It takes about a minute.')),
    h('button.btn.primary.small', { onclick: () => ytConnectDialog() }, 'Reconnect'),
    h('button.icon-btn.small', { title: 'Not now', onclick: () => { bannerDismissed = true; renderBanner(); } }, ic('close', 16))));
}
onAccount(renderBanner);

// ---------- Updates ----------

const updatePill = h('div.update-pill.glass-strong');
document.body.append(updatePill);
let updateState = null;
export const getUpdateState = () => updateState;
function renderUpdate(st) {
  updateState = st;
  state.emit('update', st);
  updatePill.innerHTML = '';
  updatePill.classList.toggle('show', st?.status === 'ready');
  if (st?.status !== 'ready') return;
  updatePill.append(
    h('span.update-dot', ic('sparkle', 16)),
    h('div', h('b', `Premium ${st.version || ''} is ready`), h('span', 'Restart to update — takes a few seconds')),
    h('button.btn.primary.small', { onclick: () => api.call('update:install') }, 'Restart'),
    h('button.icon-btn.small', { title: 'Later', onclick: () => updatePill.classList.remove('show') }, ic('close', 16)));
}
window.premium.on('update:state', renderUpdate);
api.call('update:state').then(renderUpdate).catch(() => {});

// ---------- Taskbar, tray, global hotkeys ----------

function sendMedia() {
  const v = player.P.current;
  api.call('media:state', { has: !!v, playing: !!v && player.isPlaying(), title: v?.title || '', channel: v?.channel || '' }).catch(() => {});
}
player.P.on('state', sendMedia);
player.P.on('change', sendMedia);
player.P.on('details', sendMedia);

window.premium.on('media:command', (cmd) => {
  if (!player.P.current) return;
  if (cmd === 'toggle') player.toggle();
  else if (cmd === 'next') player.next();
  else if (cmd === 'prev') player.prev();
  else if (cmd === 'volup') player.volumeBy(0.05);
  else if (cmd === 'voldown') player.volumeBy(-0.05);
});
window.premium.on('prefs:changed', (p) => { for (const [k, v] of Object.entries(p || {})) state.set(k, v); });
const sendPrefs = () => api.call('app:prefs', { closeToTray: !!settings.closeToTray, globalHotkeys: settings.globalHotkeys !== false }).catch(() => {});
state.on('settings', (k) => { if (k === 'closeToTray' || k === 'globalHotkeys') sendPrefs(); });

// ---------- Account avatar ----------

function renderAvatar() {
  const b = titlebar.querySelector('.tb-avatar');
  b.innerHTML = '';
  const p = account.signedIn ? account.profile : null;
  b.append(avatar(p?.avatar || null, settings.name || p?.name || 'You', 32));
  b.title = p ? `${p.name} — You` : 'You';
}
onAccount(renderAvatar);
state.on('settings', (k) => { if (k === 'name') renderAvatar(); });

// ---------- Boot ----------

async function boot() {
  await state.load();
  // Spatial Glass is the new default look; switch to it once, after that the choice is yours.
  if (!settings.spatialIntro) { state.set('theme', 'spatial'); state.set('spatialIntro', true); }
  // The painted room is gone: the window itself is the glass now.
  if (!['glass', 'dim'].includes(settings.environment)) state.set('environment', 'glass');
  document.body.classList.toggle('side-collapsed', !!settings.sidebarCollapsed);
  applyTheme();
  attachSearchBox(searchSlot, ctx);
  renderSidebar();
  go('home');
  document.body.classList.add('ready');
  refreshOnLaunch();
  // Get YouTube's player ready in the background so the first video starts fast.
  setTimeout(() => { if (!player.P.current) engine.warm(); }, 1200);
  sendPrefs();
  sendMedia();
}

boot();

// Handy for debugging from DevTools (F12 in development).
window.__premium = { go, back, nav, player, state, account };
