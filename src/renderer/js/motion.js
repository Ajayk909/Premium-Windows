// Motion: continuity between states.
//
//  transition()  runs a DOM update inside a View Transition, so pages glide, the thumbnail you
//                click grows into the player, the player shrinks into the mini window, and a
//                theme change spreads out from where you clicked. The update always runs exactly
//                once and in order, also when transitions overlap or aren't available.
//  slider()      a pill that slides between the selected items of a list (sidebar, tab bar,
//                chips), plus a soft hover highlight that glides from item to item.
const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
const supported = typeof document.startViewTransition === 'function';

export const motionOn = () => supported && !reduceMQ.matches && !document.fullscreenElement && !document.hidden;

let waiting = null; // a swap whose transition hasn't called its update yet
let running = null; // the transition on screen

/**
 * transition(swap, types, hooks)
 *   swap     synchronous DOM update
 *   types    View Transition types (CSS picks the choreography with :active-view-transition-type)
 *   hooks    before(): just before the old state is captured
 *            after():  right after swap, before the new state is captured
 *            ready(vt), finished(): around the animation
 */
export function transition(swap, types = [], hooks = {}) {
  if (waiting && !waiting.done) waiting.run();
  const job = {
    done: false,
    run() { if (this.done) return; this.done = true; swap(); try { hooks.after?.(); } catch (e) { console.warn('[motion] after', e); } }
  };
  if (!motionOn()) { job.run(); try { hooks.finished?.(); } catch {} return null; }
  try { running?.skipTransition(); } catch {}
  try { hooks.before?.(); } catch (e) { console.warn('[motion] before', e); }
  waiting = job;
  let vt;
  try {
    vt = document.startViewTransition({ update: () => job.run(), types });
  } catch {
    job.run();
    try { hooks.finished?.(); } catch {}
    return null;
  }
  running = vt;
  vt.ready.then(() => hooks.ready?.(vt)).catch(() => {});
  vt.updateCallbackDone?.catch?.(() => {});
  vt.finished.catch(() => {}).finally(() => {
    if (running === vt) running = null;
    if (waiting === job) waiting = null;
    try { hooks.finished?.(); } catch {}
  });
  return vt;
}

/** Run a swap that is still waiting for its transition, so state reads are current. */
export function flush() { if (waiting && !waiting.done) waiting.run(); }

/** True while a transition is animating (other motion can wait for it). */
export const transitioning = () => !!running;

// ---------- Sliding selection + hover highlight ----------

/**
 * slider(container, { items, active, hover, hoverOnly })
 * Adds two layers inside `container`: `.slide-sel` (follows the active item) and `.slide-hl`
 * (follows the hovered item). Both move with a spring; the first placement is instant.
 * Returns { sync() } — call sync() after the active item changes (also auto-detected).
 */
export function slider(container, { items, active, hover = true, hoverOnly = false } = {}) {
  if (container.__slider) return container.__slider;
  container.classList.add('has-slider');
  const sel = hoverOnly ? null : document.createElement('div');
  const hl = hover ? document.createElement('div') : null;
  if (sel) { sel.className = 'slide-sel'; sel.setAttribute('aria-hidden', 'true'); }
  if (hl) { hl.className = 'slide-hl'; hl.setAttribute('aria-hidden', 'true'); }
  container.prepend(...[hl, sel].filter(Boolean));

  const box = (el) => {
    const r = el.getBoundingClientRect();
    const c = container.getBoundingClientRect();
    return {
      x: r.left - c.left + container.scrollLeft - container.clientLeft,
      y: r.top - c.top + container.scrollTop - container.clientTop,
      w: r.width,
      h: r.height
    };
  };

  function put(layer, el, animate) {
    if (!el || !el.isConnected || !el.offsetParent) { layer.classList.remove('show'); return false; }
    const b = box(el);
    if (!b.w || !b.h) { layer.classList.remove('show'); return false; }
    if (!animate || !layer.classList.contains('show')) layer.classList.add('instant');
    layer.style.transform = `translate(${b.x}px, ${b.y}px)`;
    layer.style.width = b.w + 'px';
    layer.style.height = b.h + 'px';
    // Carry the item's corner shape (chips are fully round, rows have softer corners).
    layer.style.borderRadius = getComputedStyle(el).borderRadius;
    if (layer.classList.contains('instant')) { void layer.offsetWidth; layer.classList.remove('instant'); }
    layer.classList.add('show');
    return true;
  }

  let current = null;
  function sync(animate = true) {
    // The container may have been rebuilt (innerHTML = ''): put the layers back first.
    for (const layer of [sel, hl]) if (layer && layer.parentElement !== container) { container.prepend(layer); layer.classList.remove('show'); current = null; }
    if (!sel) return;
    const a = container.querySelector(active);
    if (a !== current) { current?.classList.remove('slide-on'); a?.classList.add('slide-on'); current = a; }
    put(sel, a, animate);
  }

  if (hl) {
    let hovered = null;
    container.addEventListener('pointerover', (e) => {
      const it = e.target.closest(items);
      if (!it || !container.contains(it) || it === hovered) return;
      hovered = it;
      put(hl, it, true);
    });
    container.addEventListener('pointerleave', () => { hovered = null; hl.classList.remove('show'); });
  }

  // Follow class changes on items (selection moved) and layout changes (resize, content).
  const mo = new MutationObserver((muts) => {
    if (muts.some((m) => m.type === 'attributes' ? m.target.matches?.(items) : true)) requestAnimationFrame(() => sync(true));
  });
  mo.observe(container, { attributes: true, attributeFilter: ['class'], subtree: true, childList: true });
  const ro = new ResizeObserver(() => requestAnimationFrame(() => sync(false)));
  ro.observe(container);
  requestAnimationFrame(() => sync(false));

  container.__slider = { sync, destroy() { mo.disconnect(); ro.disconnect(); } };
  return container.__slider;
}
