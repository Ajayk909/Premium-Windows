// Home: greeting, chips, and a mixed feed from your subscriptions and what you watch.
import { h, ic, api, videoCard, shortTile, chips, loadingGrid, emptyState, infinite } from '../ui.js';
import { library, settings, allowed } from '../state.js';
import { account, ytAccount, onAccount } from '../account.js';

const CHIPS = ['All', 'Music', 'Gaming', 'Podcasts', 'Live', 'News', 'Tech', 'Cooking', 'Sports', 'Comedy', 'Science', 'Recently uploaded'];
const STARTER = ['trending today', 'new music video', 'tech review', 'gaming highlights', 'podcast clips', 'travel vlog', 'cooking recipe', 'science explained', 'comedy sketch', 'documentary'];

function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function homeView() {
  let chip = 'All';
  let items = [];
  let continuation = null;
  let seeds = [];
  let shelfShown = false;
  let loadToken = 0;
  let homeFeed = false; // continuation belongs to your YouTube Home (signed in) rather than a search

  const greet = h('div.greeting');
  const grid = h('div.grid');
  const status = h('div.feed-status');
  const tail = h('div.feed-tail');
  const el = h('div.page.home', greet, chips(CHIPS, chip, (c) => { chip = c; refresh(); }), status, grid, tail);

  function renderGreeting() {
    const hr = new Date().getHours();
    const line1 = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
    const line2 = hr >= 18 ? 'What\'s on tonight?' : 'What are we watching?';
    greet.innerHTML = '';
    const who = settings.name || (account.signedIn ? (account.profile?.name || '').split(' ')[0] : '');
    greet.append(h('h1', h('span', line1 + (who ? `, ${who}` : '')), h('span.faded', line2)));
    const cont = library.history.find((v) => library.progress[v.id] > 30 && !v.isShort);
    if (cont) greet.append(continueCard(cont));
  }

  function keep(list) {
    const have = new Set(items.map((v) => v.id));
    return list.filter((v) => !have.has(v.id) && allowed(v) && !v.isShort && v.title);
  }

  // The Shorts shelf goes after two full rows, however many columns fit.
  function shelfAt() {
    const n = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
    return (n > 1 ? n : 4) * 2;
  }

  // Keep the shelf right after the second full row, also when the window is resized.
  let shelfEl = null;
  function placeShelf() {
    if (!shelfEl?.isConnected) return;
    const cards = grid.querySelectorAll(':scope > .vcard');
    const at = shelfAt();
    if (cards.length > at) { if (shelfEl.nextElementSibling !== cards[at]) grid.insertBefore(shelfEl, cards[at]); }
    else if (grid.lastElementChild !== shelfEl) grid.append(shelfEl);
  }
  new ResizeObserver(() => requestAnimationFrame(placeShelf)).observe(grid);

  function add(list) {
    const fresh = keep(list);
    for (const v of fresh) {
      items.push(v);
      grid.append(videoCard(v));
    }
    if (!shelfShown && items.length && chip === 'All' && !settings.hideShortsOnHome) {
      shelfShown = true;
      shelfEl = shortsShelf();
      grid.append(shelfEl);
    }
    placeShelf();
    return fresh.length;
  }

  async function refresh() {
    const my = ++loadToken;
    items = [];
    continuation = null;
    homeFeed = false;
    shelfShown = false;
    grid.innerHTML = '';
    tail.innerHTML = '';
    status.innerHTML = '';
    status.append(loadingGrid(12));
    renderGreeting();
    try {
      if (chip === 'All' && ytAccount.signedIn && await loadHome(my)) { /* your YouTube Home */ }
      else if (chip === 'All') await loadMixed(my);
      else {
        const q = chip === 'Live' ? 'live now' : chip === 'Recently uploaded' ? 'new today' : chip.toLowerCase();
        const page = await api.call('yt:search', q, chip === 'Live' ? 'live' : chip === 'Recently uploaded' ? 'today' : 'none');
        if (my !== loadToken) return;
        status.innerHTML = '';
        add(page.items);
        continuation = page.continuation;
      }
      if (!items.length) throw new Error('empty');
      tail.append(sentinel());
    } catch (e) {
      if (my !== loadToken) return;
      status.innerHTML = '';
      status.append(emptyState('refresh', 'Couldn\'t load your feed', 'Check your connection and try again.', { label: 'Try again', fn: refresh }));
    }
  }

  // Signed in to YouTube in the player: Home is your real YouTube Home, with fresh uploads from
  // your Premium subscriptions mixed in.
  async function loadHome(my) {
    try {
      const subs = shuffle(library.subscriptions).slice(0, 8);
      const [page, fromSubs] = await Promise.all([
        api.call('yt:home'),
        subs.length ? api.call('yt:latestMany', subs, 2).catch(() => []) : Promise.resolve([])
      ]);
      if (my !== loadToken) return true;
      const mine = page.items.filter((v) => !v.isShort);
      if (mine.length < 6) return false;
      const extra = fromSubs.filter((v) => !v.isShort && Date.now() - (v.publishedAt || 0) < 3 * 86400e3);
      const merged = [];
      while (mine.length || extra.length) {
        merged.push(...mine.splice(0, 4));
        if (extra.length) merged.push(extra.shift());
      }
      status.innerHTML = '';
      add(merged);
      continuation = page.continuation;
      homeFeed = true;
      return true;
    } catch {
      return false;
    }
  }

  async function loadMixed(my) {
    homeFeed = false;
    const subs = shuffle(library.subscriptions).slice(0, 10);
    const pool = new Set();
    library.history.slice(0, 30).forEach((v) => v.channel && pool.add(v.channel));
    subs.forEach((c) => pool.add(c.name));
    let s = shuffle([...pool]);
    if (s.length < 4) s = s.concat(shuffle(STARTER));
    seeds = s;

    const fromSubsP = subs.length ? api.call('yt:latestMany', subs, 3).catch(() => []) : Promise.resolve([]);
    const first = seeds.shift();
    const pageA = await api.call('yt:search', first);
    const fromSubs = await fromSubsP;
    if (my !== loadToken) return;
    continuation = pageA.continuation;
    const mixed = shuffle(fromSubs.filter((v) => !v.isShort));
    const search = pageA.items.filter((v) => !v.isShort);
    const merged = [];
    while (mixed.length || search.length) {
      if (mixed.length) merged.push(mixed.shift());
      if (search.length) merged.push(search.shift());
      if (search.length) merged.push(search.shift());
    }
    status.innerHTML = '';
    add(merged);
  }

  async function loadMore() {
    const my = loadToken;
    try {
      let page;
      if (continuation && homeFeed) page = await api.call('yt:home', continuation);
      else if (continuation) page = await api.call('yt:search', '', 'none', continuation);
      else if (chip === 'All' && seeds.length) page = await api.call('yt:search', seeds.shift());
      else return false;
      if (my !== loadToken) return;
      continuation = page.continuation;
      add(chip === 'All' && !continuation ? shuffle(page.items) : page.items);
      return true;
    } catch {
      return true;
    }
  }

  function sentinel() { return infinite(loadMore); }

  let shortsCache = null;
  function shortsShelf() {
    const row = h('div.shelf-row');
    const shelf = h('section.shelf.shorts-shelf',
      h('div.shelf-head', h('span.shelf-icon', ic('shortsOn', 20)), h('h2', 'Shorts')),
      row);
    const fill = (list) => {
      row.innerHTML = '';
      for (const v of list.slice(0, 12)) row.append(shortTile(v, list));
      if (!list.length) shelf.remove();
    };
    if (shortsCache) fill(shortsCache);
    else api.call('yt:search', '#shorts', 'shorts').then((p) => { shortsCache = p.items.filter(allowed); fill(shortsCache); }).catch(() => shelf.remove());
    return shelf;
  }

  refresh();

  // Once the player turns out to be signed in to YouTube, switch Home to your recommendations.
  let usedHome = ytAccount.signedIn;
  onAccount(() => {
    if (ytAccount.signedIn !== usedHome && !ytAccount.busy) { usedHome = ytAccount.signedIn; if (chip === 'All') refresh(); }
  });

  return {
    el,
    refresh,
    onShow() { renderGreeting(); }
  };
}

function continueCard(v) {
  const p = library.progress[v.id] || 0;
  const total = v.duration ? v.duration.split(':').map(Number).reduce((a, b) => a * 60 + b, 0) : 0;
  const card = h('button.continue-card.glass',
    h('div.continue-thumb', h('img', { src: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, alt: '' }),
      total ? h('div.thumb-progress', h('div', { style: { width: Math.min(100, p / total * 100) + '%' } })) : null),
    h('div.continue-text',
      h('span.card-label', 'Continue watching'),
      h('span.continue-title', v.title),
      h('span.continue-meta', v.channel)),
    h('span.continue-play', ic('play', 18)));
  card.addEventListener('click', () => import('../ui.js').then(({ nav }) => nav.play(v)));
  return card;
}
