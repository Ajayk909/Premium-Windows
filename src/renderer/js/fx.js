// Interaction polish shared by every theme. Everything animates transform/opacity only (GPU),
// and all of it switches off with Windows' "reduce motion".
//
//   ripple   a soft ripple spreads from where you press, holds while you hold, fades on release
//   reveal   cards rise into place in a top-to-bottom wave as they scroll into view
//   tilt     (Spatial Glass) thumbnails lean toward the cursor with a moving sheen, like Apple TV
//   sparkle  a small burst of light for moments like Like and Subscribe
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => reduceMQ.matches;

let layer = null;
function fxLayer() {
  if (!layer || !layer.isConnected) {
    layer = document.createElement('div');
    layer.className = 'fx-layer';
    (document.fullscreenElement || document.body).append(layer);
  }
  return layer;
}

// ---------- Ripple ----------
// The ripple lives in its own clipping span inside the element (border-radius inherited), so the
// element's own overflow and layout are never touched.
const RIPPLE_HOST = '.btn, .chip, .icon-btn, .side-item, .orn-btn, .pill-btn, .subscribe, .menu-item, .you-tile, .vrow, .short-tile, .theme-card, .tb-avatar, .brand, .suggest-row, .check-row, .playlist-card, .toast-action, .pbtn, .watch-channel-link';

function rippleHost(target) {
  if (!target?.closest) return null;
  const card = target.closest('.vcard');
  // Pressing a video card makes its picture respond (unless it's the card's ⋮ button).
  if (card && !target.closest('button, a, .icon-btn')) return card.querySelector('.thumb');
  const h = target.closest(RIPPLE_HOST);
  return h && !h.disabled && !h.closest('.toggle') ? h : null;
}

function ripple(host, x, y) {
  const r = host.getBoundingClientRect();
  if (!r.width || !r.height) return;
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  let clip = host.querySelector(':scope > .fx-ripples');
  if (!clip) { clip = document.createElement('span'); clip.className = 'fx-ripples'; clip.setAttribute('aria-hidden', 'true'); host.append(clip); }
  // Start from the press point (clamped into the element when pressing a card's text).
  const cx = Math.min(Math.max(x, r.left), r.right) - r.left;
  const cy = Math.min(Math.max(y, r.top), r.bottom) - r.top;
  const rad = Math.hypot(Math.max(cx, r.width - cx), Math.max(cy, r.height - cy));
  const dot = document.createElement('span');
  dot.className = 'fx-ripple';
  dot.style.cssText = `left:${cx - rad}px;top:${cy - rad}px;width:${rad * 2}px;height:${rad * 2}px`;
  clip.append(dot);
  const grow = dot.animate([{ transform: 'scale(0)' }, { transform: 'scale(1)' }],
    { duration: Math.min(640, 280 + rad * 1.4), easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' });
  let done = false;
  const release = () => {
    if (done) return;
    done = true;
    removeEventListener('pointerup', release, true);
    removeEventListener('pointercancel', release, true);
    // A quick tap still shows the ripple reaching out before it fades.
    const wait = Math.max(0, 140 - (grow.currentTime || 0));
    setTimeout(() => {
      dot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-out', fill: 'forwards' })
        .finished.then(() => dot.remove(), () => dot.remove());
    }, wait);
  };
  addEventListener('pointerup', release, true);
  addEventListener('pointercancel', release, true);
  setTimeout(release, 3000);
}

document.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || reduced()) return;
  const host = rippleHost(e.target);
  if (host) ripple(host, e.clientX, e.clientY);
}, { passive: true, capture: true });

// ---------- Tilt + sheen (Spatial Glass) ----------
// The picture under the cursor leans toward it (a few degrees) and a soft highlight follows,
// the way posters behave on Apple TV. One element at a time, updated once per frame.
let tiltEl = null;
let tiltEvent = null;
let tiltRaf = 0;

function untilt(el) {
  el.classList.remove('tilting');
  el.style.removeProperty('--rx');
  el.style.removeProperty('--ry');
}

function applyTilt() {
  tiltRaf = 0;
  const e = tiltEvent;
  if (!e) return;
  const t = document.body.classList.contains('spatial') && !reduced()
    ? (e.target.closest?.('.vcard .thumb') || e.target.closest?.('.short-tile'))
    : null;
  if (tiltEl && tiltEl !== t) untilt(tiltEl);
  tiltEl = t;
  if (!t) return;
  const r = t.getBoundingClientRect();
  const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  t.style.setProperty('--ry', ((px - 0.5) * 8).toFixed(2) + 'deg');
  t.style.setProperty('--rx', ((0.5 - py) * 6).toFixed(2) + 'deg');
  t.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
  t.style.setProperty('--my', (py * 100).toFixed(1) + '%');
  if (!t.querySelector(':scope > .fx-sheen')) {
    const s = document.createElement('span');
    s.className = 'fx-sheen';
    s.setAttribute('aria-hidden', 'true');
    t.append(s);
  }
  t.classList.add('tilting');
}

document.addEventListener('pointermove', (e) => {
  tiltEvent = e;
  if (!tiltRaf) tiltRaf = requestAnimationFrame(applyTilt);
}, { passive: true });
document.documentElement.addEventListener('pointerleave', () => { if (tiltEl) untilt(tiltEl); tiltEl = null; tiltEvent = null; });

// ---------- Sparkle ----------
/** A small burst of light around `el` (Like, Subscribe…). */
export function sparkle(el, { count = 10, colors = ['#ffffff'], spread = 34, ring = true } = {}) {
  if (reduced() || !el?.isConnected) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const L = fxLayer();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
    const d = spread * (0.75 + Math.random() * 0.5);
    const size = 3 + Math.random() * 3.5;
    const p = document.createElement('span');
    p.className = 'fx-spark';
    p.style.cssText = `left:${cx}px;top:${cy}px;width:${size}px;height:${size}px;background:${colors[i % colors.length]}`;
    L.append(p);
    const dx = Math.cos(a) * d, dy = Math.sin(a) * d;
    p.animate([
      { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0 },
      { transform: `translate(calc(-50% + ${dx * 0.55}px), calc(-50% + ${dy * 0.55}px)) scale(1)`, opacity: 1, offset: 0.25 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 4}px)) scale(.15)`, opacity: 0 }
    ], { duration: 640 + Math.random() * 200, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' })
      .finished.then(() => p.remove(), () => p.remove());
  }
  if (ring) {
    const o = document.createElement('span');
    o.className = 'fx-ring';
    const s = Math.max(r.width, r.height);
    o.style.cssText = `left:${cx}px;top:${cy}px;width:${s}px;height:${s}px;border-color:${colors[0]}`;
    L.append(o);
    o.animate([
      { transform: 'translate(-50%, -50%) scale(.6)', opacity: 0.55 },
      { transform: 'translate(-50%, -50%) scale(1.9)', opacity: 0 }
    ], { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' }).finished.then(() => o.remove(), () => o.remove());
  }
}

// ---------- Scroll reveal (staggered) ----------
// Cards start a touch lower and transparent, then rise into place as they come into view.
// Reveals in the same frame are staggered so a grid arrives as a soft top-to-bottom wave.
const REVEAL = '.vcard:not(.sk), .short-tile:not(.sk), .playlist-card:not(.sk)';

if (!reduced()) {
  let tick = 0;
  let rafReset = 0;

  function reveal(el) {
    if (!el.classList.contains('fx-armed')) return;
    el.classList.remove('fx-armed');
    el.style.setProperty('--d', Math.min(tick, 9) * 45 + 'ms');
    el.classList.add('fx-in');
    el.addEventListener('animationend', () => { el.style.removeProperty('--d'); el.classList.remove('fx-in'); }, { once: true });
    tick++;
    cancelAnimationFrame(rafReset);
    rafReset = requestAnimationFrame(() => requestAnimationFrame(() => { tick = 0; }));
  }

  const io = new IntersectionObserver((entries) => {
    const show = entries.filter((en) => en.isIntersecting).map((en) => en.target);
    show.sort((a, b) => { const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect(); return (ra.top - rb.top) || (ra.left - rb.left); });
    for (const el of show) { io.unobserve(el); reveal(el); }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.01 });

  const nearView = (el) => {
    const r = el.getBoundingClientRect();
    const h = window.innerHeight || 900;
    return r.top < h * 1.3 && r.bottom > -h * 0.3;
  };

  const arm = (el) => {
    if (el.classList.contains('fx-armed') || el.dataset.fxDone) return;
    el.dataset.fxDone = '1';
    el.classList.add('fx-armed');
    if (nearView(el)) reveal(el);
    else {
      io.observe(el);
      // Safety net: never leave a card invisible if the observer misses it.
      setTimeout(() => { if (el.classList.contains('fx-armed')) { io.unobserve(el); el.classList.remove('fx-armed'); } }, 2500);
    }
  };

  const scan = (root) => { if (root.matches?.(REVEAL)) arm(root); root.querySelectorAll?.(REVEAL).forEach(arm); };

  const start = () => {
    const main = document.getElementById('main') || document.body;
    scan(main);
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
    }).observe(main, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
}

export const fxEnabled = () => !reduced();
