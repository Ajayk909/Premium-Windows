// Spatial Glass: YouTube's Apple Vision Pro look. The app window itself is the glass: on
// Windows 11 the desktop behind it shows through, blurred (acrylic). This module owns the
// floating tab-bar ornament, the environment switch, and the "gaze" light that follows the
// mouse over buttons and cards.
import { h, ic, api } from './ui.js';
import { settings } from './state.js';
import * as player from './player.js';

let on = false;
let ctx = null;

// ---------- Ornament (tab bar floating at the window's left edge) ----------
// Shown when the sidebar is closed, so the main sections are always one click away.

const TABS = [
  ['home', 'Home', 'home'],
  ['shorts', 'Shorts', 'shorts'],
  ['subscriptions', 'Subscriptions', 'subs'],
  ['you', 'You', 'you']
];

export const ornament = h('nav.orn', { 'aria-label': 'Sections' });
for (const [route, label, icon] of TABS) {
  const b = h('button.orn-btn', { dataset: { route }, 'aria-label': label },
    h('span.orn-icon', ic(icon, 22)),
    h('span.orn-label', label));
  b.addEventListener('click', () => {
    const cur = ctx?.current();
    if (cur?.name === route) { cur.view?.refresh?.(); ctx.main.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    ctx?.go(route);
  });
  ornament.append(b);
}

// ---------- Gaze highlight ----------
// visionOS lights up whatever you look at. On a PC the mouse is the gaze: a soft light follows
// the pointer across buttons, chips, cards and list items.

const GAZE = '.chip, .side-item, .icon-btn, .orn-btn, .btn, .pill-btn, .vcard, .vrow, .menu-item, .tb-avatar, .brand, .continue-card, .theme-card, .search-box';
let lit = null;
function onMove(e) {
  if (!on) return;
  const t = e.target.closest?.(GAZE);
  if (lit && lit !== t) lit.classList.remove('gazed');
  lit = t;
  if (!t) return;
  const r = t.getBoundingClientRect();
  t.style.setProperty('--gx', (e.clientX - r.left).toFixed(0) + 'px');
  t.style.setProperty('--gy', (e.clientY - r.top).toFixed(0) + 'px');
  t.classList.add('gazed');
}
document.addEventListener('pointermove', onMove, { passive: true });
document.addEventListener('pointerleave', () => { lit?.classList.remove('gazed'); lit = null; });

// ---------- Wiring ----------

export function init(c) {
  ctx = c;
  // Keep YouTube's player (a floating layer) below the window's top bar while you scroll.
  player.setClip(() => {
    if (!on) return null;
    const r = ctx.main.getBoundingClientRect();
    const bar = ctx.stage.querySelector('.titlebar')?.getBoundingClientRect();
    return { left: r.left, right: r.right, top: bar ? bar.bottom : r.top, bottom: r.bottom };
  });
}

// Glass needs Windows 11 22H2 or later; older Windows gets the dim backdrop instead.
let glassOK = null;
api.call('win:glassSupported').then((ok) => { glassOK = !!ok; if (on) apply(true); }).catch(() => { glassOK = false; });

let lastMaterial = null;
export function apply(enabled) {
  on = enabled;
  document.body.classList.toggle('spatial', enabled);
  let env = enabled ? (settings.environment || 'glass') : 'none';
  if (env === 'glass' && glassOK === false) env = 'dim';
  document.documentElement.dataset.env = env;
  if (!enabled) { lit?.classList.remove('gazed'); lit = null; }
  if (glassOK === null) return; // wait to hear what Windows supports
  const material = env === 'glass' ? 'acrylic' : 'none';
  if (material !== lastMaterial) {
    lastMaterial = material;
    api.call('win:material', material).catch(() => {});
  }
}

export function sync(section) {
  for (const b of ornament.querySelectorAll('.orn-btn')) b.classList.toggle('on', b.dataset.route === section);
}
