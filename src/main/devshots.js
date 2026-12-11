// Development only (PREMIUM_SHOT=<dir>): walks through screens and saves screenshots.
//
// Steps (PREMIUM_STEPS, comma-separated):
//   name=<code>            run code, wait PREMIUM_WAIT ms, save name.png
//   film:name=<code>       run code, then freeze every running animation (CSS animations and
//                          transitions, Web Animations, View Transitions) and step their clocks,
//                          saving name_000.png, name_040.png … so motion can be reviewed frame
//                          by frame. PREMIUM_FILM_STEP (ms, default 40) and PREMIUM_FILM_MAX.
import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Injected into the page for film steps. Records View Transitions so we can wait for them.
const FILM_HOOK = `(() => {
  if (window.__film) return;
  const svt = document.startViewTransition?.bind(document);
  window.__film = { vts: [] };
  if (svt) document.startViewTransition = (arg) => { const vt = svt(arg); window.__film.vts.push(vt); return vt; };
  window.__film.freeze = async () => {
    // Let triggered work start: a VT needs its update + ready; CSS transitions need a frame.
    const vt = window.__film.vts[window.__film.vts.length - 1];
    if (vt) { try { await vt.ready; } catch {} }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const anims = document.getAnimations();
    let end = 0;
    for (const a of anims) {
      try { a.pause(); } catch {}
      const t = a.effect?.getComputedTiming?.();
      if (t && isFinite(t.endTime)) end = Math.max(end, t.endTime);
    }
    window.__film.anims = anims;
    return { count: anims.length, end };
  };
  window.__film.seek = (ms) => {
    for (const a of window.__film.anims || []) {
      try { const t = a.effect.getComputedTiming(); a.currentTime = Math.min(ms, isFinite(t.endTime) ? t.endTime : ms); } catch {}
    }
  };
  window.__film.release = () => { for (const a of window.__film.anims || []) { try { a.finish(); } catch {} } window.__film.anims = []; };
})()`;

export async function run(win, dir) {
  await fs.mkdir(dir, { recursive: true });
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => console.error('[shot js]', e.message));
  const steps = (process.env.PREMIUM_STEPS || 'home').split(',');
  const pause = +process.env.PREMIUM_WAIT || 2500;
  for (const step of steps) {
    const eq = step.indexOf('=');
    const name = eq < 0 ? step : step.slice(0, eq);
    const code = eq < 0 ? '' : step.slice(eq + 1);
    if (name.startsWith('film:')) {
      const film = name.slice(5);
      await js(FILM_HOOK);
      if (code) await js(decodeURIComponent(code));
      const info = await js('window.__film.freeze()');
      const stepMs = +process.env.PREMIUM_FILM_STEP || 40;
      const max = Math.min(+process.env.PREMIUM_FILM_MAX || 1200, Math.max(stepMs, info?.end || 0));
      console.log('[film]', film, 'animations:', info?.count, 'end:', Math.round(info?.end || 0) + 'ms');
      for (let t = 0; t <= max + 0.5; t += stepMs) {
        await js(`window.__film.seek(${t})`);
        await js('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
        const img = await win.webContents.capturePage();
        await fs.writeFile(path.join(dir, `${film}_${String(Math.round(t)).padStart(4, '0')}.png`), img.toPNG());
      }
      await js('window.__film.release()');
      await wait(Math.min(pause, 900));
      continue;
    }
    if (code) await js(decodeURIComponent(code));
    await wait(pause);
    const img = await win.webContents.capturePage();
    await fs.writeFile(path.join(dir, name + '.png'), img.toPNG());
    console.log('[shot]', name);
  }
  const logs = await js('JSON.stringify(window.__errors || [])');
  console.log('[errors]', logs);
  app.quit();
}
