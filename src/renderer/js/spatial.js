// Spatial Glass: the app as one floating glass window in a room, in the style of YouTube on
// Apple Vision Pro. This module owns the pieces that live outside the window: the room
// (environment), the tab-bar ornament on the left, and the grabber bar under the window.
// It also adds the "gaze" highlight that follows the mouse over buttons and cards.
import { h, ic, api, menu } from './ui.js';
import { settings } from './state.js';
import * as player from './player.js';

let on = false;
let ctx = null;
let pinned = false;

// ---------- Room (environment) ----------
// A painted, softly out-of-focus living room. It is drawn once as SVG and scaled to cover the
// window, so it costs nothing while scrolling. The glass window blurs whatever sits behind it.

const ROOM_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="rWall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#46413b"/><stop offset=".55" stop-color="#37322d"/><stop offset="1" stop-color="#2b2723"/>
    </linearGradient>
    <linearGradient id="rDoor" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#000" stop-opacity=".10"/><stop offset=".5" stop-color="#fff" stop-opacity=".025"/><stop offset="1" stop-color="#000" stop-opacity=".08"/>
    </linearGradient>
    <linearGradient id="rLeft" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#1f1b18"/><stop offset="1" stop-color="#312c27"/>
    </linearGradient>
    <linearGradient id="rRight" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#312c27"/><stop offset=".55" stop-color="#4a4239"/><stop offset="1" stop-color="#352f29"/>
    </linearGradient>
    <pattern id="rFolds" width="46" height="900" patternUnits="userSpaceOnUse">
      <rect width="46" height="900" fill="#000" opacity="0"/>
      <rect x="0" width="14" height="900" fill="#000" opacity=".16"/>
      <rect x="22" width="10" height="900" fill="#fff" opacity=".045"/>
    </pattern>
    <linearGradient id="rFloor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#241e19"/><stop offset="1" stop-color="#3a3028"/>
    </linearGradient>
    <linearGradient id="rTable" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#76665a"/><stop offset="1" stop-color="#5a4b40"/>
    </linearGradient>
    <linearGradient id="rLeg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#2c241f"/><stop offset=".45" stop-color="#55473c"/><stop offset="1" stop-color="#2a221d"/>
    </linearGradient>
    <linearGradient id="rSofa" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a3531"/><stop offset="1" stop-color="#211e1b"/>
    </linearGradient>
    <radialGradient id="rCeil" cx=".5" cy="-.05" r=".75">
      <stop offset="0" stop-color="#c9b59c" stop-opacity=".32"/><stop offset="1" stop-color="#c9b59c" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="rWin" cx="1" cy=".45" r=".55">
      <stop offset="0" stop-color="#e8cfaa" stop-opacity=".42"/><stop offset="1" stop-color="#e2c9a6" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="rVig" cx=".5" cy=".46" r=".78">
      <stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".48"/>
    </radialGradient>
    <filter id="rSoft" x="-2%" y="-2%" width="104%" height="104%"><feGaussianBlur stdDeviation="1.6"/></filter>
    <filter id="rGrain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .09 0"/></filter>
  </defs>
  <g filter="url(#rSoft)">
    <rect width="1600" height="900" fill="url(#rWall)"/>
    <!-- wardrobe wall: five tall doors with two open niches -->
    <g>
      <rect x="330" y="0" width="960" height="648" fill="#3c3731"/>
      ${[0, 1, 2, 3, 4].map((i) => `<rect x="${330 + i * 192}" y="0" width="192" height="648" fill="url(#rDoor)"/><rect x="${330 + i * 192}" y="0" width="2" height="648" fill="#1d1a17" opacity=".8"/>`).join('')}
      <rect x="452" y="86" width="114" height="62" rx="2" fill="#171412"/>
      <rect x="452" y="144" width="114" height="4" fill="#5b5249"/>
      <ellipse cx="510" cy="128" rx="15" ry="18" fill="#8b847c" opacity=".55"/>
      <rect x="982" y="86" width="114" height="62" rx="2" fill="#171412"/>
      <rect x="982" y="144" width="114" height="4" fill="#5b5249"/>
      <rect x="1018" y="112" width="10" height="32" rx="2" fill="#6d655c" opacity=".5"/>
      <rect x="330" y="640" width="960" height="10" fill="#1e1b18"/>
    </g>
    <!-- left wall with a coat rack -->
    <path d="M0 0H330V648L0 730Z" fill="url(#rLeft)"/>
    <rect x="114" y="242" width="86" height="7" rx="2" fill="#5e5247"/>
    ${[124, 146, 168, 190].map((x) => `<circle cx="${x}" cy="252" r="3.2" fill="#7a6b5d"/>`).join('')}
    <!-- right: curtained window with warm daylight -->
    <path d="M1290 0H1600V770L1290 650Z" fill="url(#rRight)"/>
    <path d="M1290 0H1600V770L1290 650Z" fill="url(#rFolds)"/>
    <rect x="1290" y="0" width="310" height="900" fill="url(#rWin)"/>
    <!-- floor, rug -->
    <path d="M0 730 330 648H1290L1600 770V900H0Z" fill="url(#rFloor)"/>
    <ellipse cx="790" cy="880" rx="600" ry="86" fill="#463c34" opacity=".55"/>
    <!-- bed / sofa, bottom left -->
    <rect x="-40" y="600" width="330" height="340" rx="34" fill="url(#rSofa)"/>
    <rect x="-40" y="600" width="330" height="10" rx="5" fill="#57504a" opacity=".6"/>
    <rect x="18" y="632" width="140" height="70" rx="22" fill="#4a4440" opacity=".55"/>
    <!-- armchair, bottom right -->
    <rect x="1365" y="660" width="300" height="300" rx="46" fill="url(#rSofa)"/>
    <rect x="1365" y="660" width="300" height="8" rx="4" fill="#5a524b" opacity=".5"/>
    <!-- coffee table -->
    ${[520, 650, 905, 1030].map((x) => `<rect x="${x}" y="842" width="48" height="90" rx="8" fill="url(#rLeg)"/>`).join('')}
    <ellipse cx="790" cy="850" rx="330" ry="32" fill="#3f342b"/>
    <ellipse cx="790" cy="837" rx="330" ry="30" fill="url(#rTable)"/>
    <ellipse cx="740" cy="830" rx="190" ry="9" fill="#fff" opacity=".07"/>
    <!-- floor lamp glow, right -->
    <ellipse cx="1500" cy="250" rx="60" ry="90" fill="#f0d6b0" opacity=".10"/>
    <!-- light -->
    <rect width="1600" height="900" fill="url(#rCeil)"/>
  </g>
  <rect width="1600" height="900" fill="url(#rVig)"/>
  <rect width="1600" height="900" filter="url(#rGrain)" opacity=".9"/>
</svg>`;

export const room = h('div.room');
room.innerHTML = ROOM_SVG;
room.append(h('div.room-drag'));

// ---------- Ornament (tab bar floating left of the window) ----------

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

// ---------- Grabber (drag the window, dot opens window actions) ----------

const dot = h('button.grab-dot', { title: 'Window', 'aria-label': 'Window actions' });
dot.addEventListener('click', (e) => {
  menu([
    { icon: 'down', label: 'Minimize', action: () => api.call('win:minimize') },
    { icon: 'fullscreen', label: 'Maximize or restore', action: () => api.call('win:maximize') },
    { icon: 'pin', label: 'Keep on top', checked: pinned, action: () => { pinned = !pinned; api.call('win:pin', pinned); } },
    '-',
    { icon: 'close', label: 'Close Premium', danger: true, action: () => api.call('win:close') }
  ], e.currentTarget, { cls: 'grab-menu' });
});
export const grabber = h('div.grabber', dot, h('div.grab-bar', { title: 'Drag to move · double-click to maximize' }));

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
  // Keep YouTube's player (a floating layer) inside the glass window's rounded corners and
  // below the window's top bar, so it never spills over the room while you scroll.
  player.setClip(() => {
    if (!on) return null;
    const r = ctx.main.getBoundingClientRect();
    const bar = ctx.stage.querySelector('.titlebar')?.getBoundingClientRect();
    return { left: r.left, right: r.right, top: bar ? bar.bottom : r.top, bottom: r.bottom };
  });
}

let lastEnv = null;
export function apply(enabled) {
  on = enabled;
  document.body.classList.toggle('spatial', enabled);
  const env = enabled ? (settings.environment || 'room') : 'none';
  document.documentElement.dataset.env = env;
  if (!enabled) { lit?.classList.remove('gazed'); lit = null; }
  const material = env === 'desktop' ? 'acrylic' : 'none';
  if (material !== lastEnv) {
    lastEnv = material;
    api.call('win:material', material).catch(() => {});
  }
}

export function sync(section) {
  for (const b of ornament.querySelectorAll('.orn-btn')) b.classList.toggle('on', b.dataset.route === section);
}
