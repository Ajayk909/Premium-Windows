// Spatial Glass: YouTube's Apple Vision Pro look. The app window itself is the glass: on
// Windows 11 the desktop behind it shows through, blurred (acrylic). This module owns the
// floating tab-bar ornament, the environment switch, and the "gaze" light that follows the
// mouse over buttons and cards.
import { h, ic, api } from './ui.js';
import { slider } from './motion.js';
import { settings, set } from './state.js';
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
    ctx?.go(route, {}, { section: true });
  });
  ornament.append(b);
}

slider(ornament, { items: '.orn-btn', active: '.orn-btn.on' });

// ---------- Gaze highlight ----------
// visionOS lights up whatever you look at. On a PC the mouse is the gaze: a soft light follows
// the pointer across buttons, chips, cards and list items.

const GAZE = '.chip, .side-item, .icon-btn, .orn-btn, .btn, .pill-btn, .menu-item, .tb-avatar, .you-tile';
let lit = null;
let pending = null;
let raf = 0;
function onMove(e) {
  if (!on) return;
  pending = e;
  if (!raf) raf = requestAnimationFrame(gaze);
}
function gaze() {
  raf = 0;
  const e = pending;
  if (!e) return;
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


// ---------- Ambient light ----------
// Colour from what you're watching (or the video under the mouse) glows behind the glass.
// The thumbnail is drawn into a tiny canvas with a blur, then stretched to fill the window:
// it looks like soft light and costs almost nothing, because nothing is blurred at full size.

const layers = [h('canvas.amb-layer', { width: 64, height: 36 }), h('canvas.amb-layer', { width: 64, height: 36 })];
export const ambience = h('div.ambience', ...layers);
let front = 0;
let ambSrc = '';
const img = new Image();
img.onload = () => {
  const next = layers[1 - front];
  const c = next.getContext('2d');
  c.clearRect(0, 0, 64, 36);
  c.filter = 'blur(3px) saturate(1.8) brightness(1.05)';
  c.drawImage(img, -6, -4, 76, 44);
  next.classList.add('on');
  layers[front].classList.remove('on');
  front = 1 - front;
};

function setAmbience(src) {
  if (!src || src === ambSrc) return;
  ambSrc = src;
  img.src = src;
}

function playingThumb() {
  const v = player.P.current;
  return v ? `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg` : '';
}

export function refreshAmbience() {
  ambience.classList.toggle('off', !settings.ambient);
  const p = playingThumb();
  if (p) setAmbience(p);
}

// Hovering a video tints the room with it (only while nothing is playing).
let hoverTimer = 0;
document.addEventListener('pointerover', (e) => {
  if (!on || player.P.current) return;
  const card = e.target.closest?.('.vcard, .vrow, .short-tile, .playlist-card');
  if (!card) return;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => {
    const im = card.querySelector('img');
    if (im?.src && !im.src.startsWith('data:image/svg')) setAmbience(im.src);
    else if (im?.src) setAmbience(im.src);
  }, 260);
}, { passive: true });

player.P.on('change', () => refreshAmbience());
// Until something is hovered or played, take the colour from the first video on the page.
setInterval(() => {
  if (!on || ambSrc) return;
  const im = document.querySelector('.content .thumb img.loaded, .content .thumb img');
  if (im?.src) setAmbience(im.src);
}, 1500);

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
let held = false;

/** Keep Windows' acrylic on while a theme reveal still shows the old (glass) look. */
export function holdGlass(on) {
  held = on;
  if (!on) apply(document.body.classList.contains('spatial'));
}

/** Turn the acrylic on ahead of revealing the glass theme (and let Windows repaint first). */
export async function warmGlass() {
  if (glassOK !== true || (settings.environment || 'glass') !== 'glass') return;
  if (lastMaterial === 'acrylic') return;
  lastMaterial = 'acrylic';
  await api.call('win:material', 'acrylic').catch(() => {});
  await new Promise((r) => setTimeout(r, 160));
}

export function apply(enabled) {
  on = enabled;
  document.body.classList.toggle('spatial', enabled);
  let env = enabled ? (settings.environment || 'glass') : 'none';
  if (env === 'glass' && glassOK === false) env = 'dim';
  document.documentElement.dataset.env = env;
  if (!enabled) { lit?.classList.remove('gazed'); lit = null; }
  refreshAmbience();
  if (glassOK === null) return; // wait to hear what Windows supports
  const material = env === 'glass' ? 'acrylic' : 'none';
  if (held && material === 'none') return;
  if (material !== lastMaterial) {
    lastMaterial = material;
    api.call('win:material', material).catch(() => {});
  }
}

export function sync(section) {
  for (const b of ornament.querySelectorAll('.orn-btn')) b.classList.toggle('on', b.dataset.route === section);
}

// A strength slider for the ambient light, used in the theme menu and in Settings.
export function ambientSlider() {
  const val = h('span.amb-val');
  const input = h('input.amb-range', { type: 'range', min: '0', max: '100', step: '1' });
  const show = () => {
    const v = settings.ambient ? Math.round((settings.ambientStrength ?? 0.65) * 100) : 0;
    input.value = String(v);
    input.style.setProperty('--p', v + '%');
    val.textContent = v ? v + '%' : 'Off';
  };
  input.addEventListener('input', () => {
    const v = +input.value;
    if (v === 0) set('ambient', false);
    else { if (!settings.ambient) set('ambient', true); set('ambientStrength', v / 100); }
    show();
  });
  input.addEventListener('click', (e) => e.stopPropagation());
  show();
  return h('div.amb-row', { onclick: (e) => e.stopPropagation() }, ic('sparkle', 18), input, val);
}

