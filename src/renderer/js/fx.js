// Interaction polish shared by every theme: a soft "tap burst" at each click, and a staggered
// reveal as cards scroll into view. Everything here animates only transform/opacity (GPU) so it
// stays smooth even over 4K video. Honours prefers-reduced-motion.
import { settings } from './state.js';

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Tap burst ----------
// A quick ring of light blooms from the pointer on any click of something interactive. It lives
// on <body> (not inside the element), so it never has to fight overflow/clipping and works the
// same on a round button or a square thumbnail.
const TAPPABLE = 'button, a, .chip, .vcard, .vrow, .side-item, .orn-btn, .you-tile, .short-tile, .tb-avatar, .playlist-card, [role="menuitem"], [role="button"], .select';

if (!reduce) {
  let layer = null;
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const t = e.target.closest?.(TAPPABLE);
    if (!t || t.disabled) return;
    if (!layer) { layer = document.createElement('div'); layer.className = 'fx-layer'; document.body.append(layer); }
    const b = document.createElement('span');
    b.className = 'fx-burst';
    b.style.left = e.clientX + 'px';
    b.style.top = e.clientY + 'px';
    layer.append(b);
    b.addEventListener('animationend', () => b.remove(), { once: true });
  }, { passive: true, capture: true });
}

// ---------- Scroll reveal (staggered) ----------
// Cards start a touch lower and transparent, then rise into place as they enter the viewport.
// Reveals that happen in the same frame are staggered so a grid arrives as a soft wave.
const REVEAL = '.vcard:not(.sk), .short-tile:not(.sk), .playlist-card:not(.sk)';

if (!reduce) {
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
    // Cards already in (or near) view reveal now; ones further down wait for the scroll.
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

export const fxEnabled = !reduce;
void settings;
