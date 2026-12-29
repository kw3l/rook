/* The part of the Look panel where you make a theme your own: its cards, colours, light and effects. Changes belong
   to the theme in use and show at once, in chess.com's pages too. themes.js checks and applies them. */

const FROM = -20, SPAN = 140; // a light may sit up to 20% outside the window
const themeNow = () => state.themes.find((t) => t.id === state.settings.theme) ?? state.themes[0];
const mineNow = () => state.settings.mine.find((m) => m.id === state.settings.theme);
const fourByFour = ([light, dark]) => `url(&quot;data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 4' shape-rendering='crispEdges'><path fill='${light}' d='M0 0h4v4H0z'/><path fill='${dark}' d='M1 0h1v1H1zM3 0h1v1H3zM0 1h1v1H0zM2 1h1v1H2zM1 2h1v1H1zM3 2h1v1H3zM0 3h1v1H0zM2 3h1v1H2z'/></svg>`)}&quot;)`;

// ---- sending changes: at most one every 40 ms while you drag, and always the last one

let waiting = null, timer = 0, editedAt = -1e6;
function push(patch) {
  Object.assign(state.settings, patch);
  editedAt = performance.now();
  waiting = { ...waiting, ...patch };
  timer ||= setTimeout(() => { timer = 0; const now = waiting; waiting = null; rook.setSettings(now); }, 40);
}
/** Settings coming back from Rook are a moment old, so they don't undo what you're dragging. */
const keepEdits = (s) => (performance.now() - editedAt < 400 ? { ...s, edits: state.settings.edits, mine: state.settings.mine, fx: state.settings.fx, fxShared: state.settings.fxShared } : s);

const editsNow = () => state.settings.edits[state.settings.theme] ?? {};
const change = (part) => push({ edits: { ...state.settings.edits, [state.settings.theme]: { ...editsNow(), ...part } } });

/** The effects of a theme: its own, with your changes, or the ones you want on every theme. */
function fxNow(id = state.settings.theme) {
  const s = state.settings, own = s.fxShared ? s.fx : s.edits[id]?.fx;
  return own ?? (state.themes.find((t) => t.id === id) ?? state.themes[0]).fx;
}
function changeFx(part, show) {
  const fx = { ...fxNow(), ...part };
  if (state.settings.fxShared) push({ fx }); else change({ fx });
  syncStudio();
  playDemo(show);
}

/** Your own theme remembers the board and clock you pick while it's on. */
function partOfMine(key, id) {
  if (!mineNow() || !['board', 'clock'].includes(key)) return {};
  return { mine: state.settings.mine = state.settings.mine.map((m) => (m.id === state.settings.theme ? { ...m, [key]: id } : m)) };
}

function useTheme(id) {
  const t = state.themes.find((x) => x.id === id);
  const patch = { theme: t.id, board: t.board, clock: t.clock };
  Object.assign(state.settings, patch);
  syncLook();
  rook.setSettings(patch);
}

// ---- cards

let drawn = '';
function renderThemes() {
  const cards = state.themes.filter((t) => !t.plain);
  const look = (t) => [t.id, t.name, t.board].join();
  if (drawn !== cards.map(look).join('|')) {
    drawn = cards.map(look).join('|');
    $('#look-theme').innerHTML = cards.map((t) => {
      return `<button class="scene" data-theme-id="${t.id}" title="${esc(t.own ? t.name : t.note)}"><i class="view"><canvas width="224" height="224" data-live="${t.board}" data-of="${t.id}"></canvas><i class="slab"><i></i><i></i><i></i><b></b></i></i><span>${esc(t.name)}<small></small></span></button>`;
    }).join('');
    for (const b of $('#look-theme').children) {
      b.onclick = () => useTheme(b.dataset.themeId);
      const canvas = b.querySelector('canvas');
      onShow(b, () => showBoard(canvas));
    }
  }
  for (const t of cards) {
    const card = $(`.scene[data-theme-id="${t.id}"]`);
    card.querySelector('.view').style.background = t.scene;
    const slab = card.querySelector('.slab');
    slab.style.setProperty('--f', t.face); slab.style.setProperty('--k', t.lit);
    card.querySelector('small').textContent = t.edited && !t.own ? ' · changed' : '';
    const canvas = card.querySelector('canvas');
    RookBoards.sample('flat', canvas, lookOf(canvas));
  }
  syncStudio();
}

let naming = false; // the theme was saved a moment ago
/** Under the cards: what you can do with the theme in use. */
function renderBar() {
  const t = themeNow(), bar = $('#theme-bar'), kind = t.own ? `own ${t.id}` : t.edited ? `edited ${t.id}` : '';
  bar.hidden = !kind;
  if (bar.dataset.kind === kind) return;
  bar.dataset.kind = kind;
  if (!kind) { bar.replaceChildren(); return; }
  bar.innerHTML = t.own
    ? `<input maxlength="24" spellcheck="false" aria-label="Name of this theme" value="${esc(t.name)}"><button class="key sm" data-do="share">Copy to share</button><button class="key sm" data-do="delete">Delete</button>`
    : '<button class="key sm lit" data-do="save">Save as mine</button><button class="key sm" data-do="share">Copy to share</button><button class="key sm" data-do="reset">Reset</button>';
  const name = bar.querySelector('input');
  if (name) {
    if (naming) { naming = false; name.focus(); name.select(); }
    name.onchange = () => { push({ mine: state.settings.mine.map((m) => (m.id === t.id ? { ...m, name: name.value.trim() || 'My theme' } : m)) }); };
    name.onkeydown = (e) => { if (e.key === 'Enter') name.blur(); };
  }
  const act = {
    share: () => { rook.copyTheme(); toast('Copied. Paste it to a friend.'); },
    reset: () => { const { [t.id]: _gone, ...edits } = state.settings.edits; push({ edits }); useTheme(t.id); toast(`${t.name} is back to how it was`); },
    save: () => { const { [t.id]: mine, ...edits } = state.settings.edits; adopt({ id: newId(), name: freshName(`My ${t.name}`), base: t.id, board: state.settings.board, clock: state.settings.clock }, mine, edits); toast('Saved. Give it a name.'); naming = true; },
    delete: (b) => {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Really delete?'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete'; }, 3000); return; }
      const base = mineNow().base, { [t.id]: _gone, ...edits } = state.settings.edits;
      push({ mine: state.settings.mine.filter((m) => m.id !== t.id), edits });
      const next = state.themes.find((x) => x.id === base);
      push({ theme: base, board: next.board, clock: next.clock });
    },
  };
  for (const b of bar.querySelectorAll('[data-do]')) b.onclick = () => act[b.dataset.do](b);
}

const newId = () => `my-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
function freshName(wanted) {
  const names = new Set(state.themes.map((t) => t.name));
  let name = wanted, n = 2;
  while (names.has(name)) name = `${wanted.slice(0, 21)} ${n++}`;
  return name;
}
function adopt(theme, changes = {}, edits = state.settings.edits) {
  push({ mine: [...state.settings.mine, theme], edits: { ...edits, [theme.id]: changes }, theme: theme.id, board: theme.board, clock: theme.clock });
}

// ---- controls

const WELLS = {
  room: [(t) => t.page, (c) => ({ room: c })],
  key: [(t) => t.lit, (c) => ({ key: c })],
  lamp0: [(t) => t.lights[0]?.c, (c) => lamp(0, { c })],
  lamp1: [(t) => t.lights[1]?.c, (c) => lamp(1, { c })],
  light: [() => boardLook().c[0], (c) => squares({ 0: c })],
  dark: [() => boardLook().c[1], (c) => squares({ 1: c })],
  fx: [() => fxNow().color ?? boardLook().light],
};
function lamp(i, part) {
  const lights = [0, 1].map((k) => ({ ...editsNow().lights?.[k] }));
  Object.assign(lights[i], part);
  return { lights };
}
function squares(part) {
  const { c, light } = boardLook();
  return { board: { id: state.settings.board, c: [part[0] ?? c[0], part[1] ?? c[1]], light } };
}

// ---- a colour picker that opens under the swatch

function toHsv(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  const h = !d ? null : v === r ? ((g - b) / d + 6) % 6 : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h === null ? null : h * 60, v ? d / v : 0, v];
}
function fromHsv(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return `#${[f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('')}`;
}

let picker = null;
function openPicker(well) {
  const again = picker?.well === well;
  if (picker) { picker.well.setAttribute('aria-expanded', 'false'); picker.root.remove(); picker = null; }
  if (again) return;
  const key = well.dataset.well, top = key === 'room' ? .36 : 1; // pages stay dark, so theirs only offers dark colours
  const root = document.createElement('div');
  root.className = 'picker';
  root.innerHTML = '<div class="area" tabindex="0" role="slider" aria-label="Saturation and brightness"><b></b></div><input class="hue" type="range" min="0" max="360" step="1" aria-label="Hue"><input class="code" maxlength="7" spellcheck="false" aria-label="Colour code">';
  const [area, hue, code] = root.children;
  root.style.setProperty('--top', top);
  let h = 0, s = 0, v = 0;
  const draw = (typed) => {
    const c = fromHsv(h, s, v);
    root.style.setProperty('--h', h); root.style.setProperty('--c', c);
    area.firstChild.style.left = `${s * 100}%`; area.firstChild.style.top = `${(1 - Math.min(1, v / top)) * 100}%`;
    area.setAttribute('aria-valuetext', c);
    hue.value = h;
    if (!typed) { code.value = c; code.removeAttribute('aria-invalid'); }
    return c;
  };
  const pickIt = (typed) => { const c = draw(typed); well.style.setProperty('--c', c); if (key === 'fx') changeFx({ color: c, tone: 'one' }); else change(WELLS[key][1](c)); drawBoards(); };
  const at = (e) => { const r = area.getBoundingClientRect(), to = (x) => Math.min(1, Math.max(0, x)); s = to((e.clientX - r.left) / r.width); v = top * (1 - to((e.clientY - r.top) / r.height)); pickIt(); };
  area.onpointerdown = (e) => { area.setPointerCapture(e.pointerId); at(e); };
  area.onpointermove = (e) => { if (area.hasPointerCapture(e.pointerId)) at(e); };
  area.onkeydown = (e) => {
    const d = { ArrowLeft: [-.02, 0], ArrowRight: [.02, 0], ArrowUp: [0, .02], ArrowDown: [0, -.02] }[e.key];
    if (!d) return;
    e.preventDefault();
    s = Math.min(1, Math.max(0, s + d[0])); v = Math.min(top, Math.max(0, v + d[1] * top)); pickIt();
  };
  hue.oninput = () => { h = Number(hue.value); if (s < .05) s = .5; if (v < .05 * top) v = .6 * top; pickIt(); }; // a grey has no hue to show
  code.oninput = () => {
    const c = `#${code.value.trim().replace(/^#/, '').toLowerCase()}`, ok = /^#[0-9a-f]{6}$/.test(c);
    code.setAttribute('aria-invalid', String(!ok));
    if (!ok) return;
    const n = toHsv(c); h = n[0] ?? h; s = n[1]; v = Math.min(top, n[2]); pickIt(true);
  };
  const show = (c) => { if (document.activeElement === code) return; const n = toHsv(c); h = n[0] ?? h; s = n[1]; v = n[2]; draw(); };
  picker = { well, root, show };
  well.setAttribute('aria-expanded', 'true');
  well.parentElement.append(root);
  show(WELLS[key][0](themeNow()));
}

// ---- effects: a set to start from, then a style and a strength for each

const ROWS = { // what each effect may be tuned by besides its strength, and in which styles
  trail: [['width', 'Width', 40, 200, ['glide', 'thread', 'line']], ['stay', 'What stays', 0, 200, ['glide', 'thread', 'blur', 'path', 'line']]],
};
const AMOUNT = { light: 'lightAmt', hold: 'holdAmt', trail: 'trailAmt', land: 'landAmt', capture: 'captureAmt', check: 'checkAmt', turn: 'turnAmt', tiles: 'tilesAmt', fly: 'flyAmt', carry: 'carryAmt', camera: 'cameraAmt', squares: 'squaresAmt' };
function wireEffects() {
  const { choices, sets, ranges } = state.looks.effects;
  const knob = (key, name, lo, hi, of = '') => `<label class="knob" data-in="${of}"><span>${name}</span><input type="range" data-slide="fx.${key}" min="${lo}" max="${hi}" step="5"><output></output></label>`;
  $('#fx-own').insertAdjacentHTML('afterend', sets.map((s) => `<button data-set="${s.id}">${esc(s.name)}</button>`).join(''));
  $('#fx-rows').innerHTML = choices.map((c) => `<div class="fx-row" data-effect="${c.id}"><p>${esc(c.name)}</p><div class="chips" role="group" aria-label="${esc(c.name)}">${c.of.map(([id, name]) => `<button data-style="${id}">${esc(name)}</button>`).join('')}</div>${c.note ? `<p class="caption">${esc(c.note)}</p>` : ''}${
    AMOUNT[c.id] ? knob(AMOUNT[c.id], 'Strength', ...ranges[AMOUNT[c.id]].map((x) => x * 100)) : ''}${(ROWS[c.id] ?? []).map(([key, name, lo, hi, of]) => knob(key, name, lo, hi, of.join(' '))).join('')}</div>`).join('');
  for (const b of document.querySelectorAll('[data-set]')) b.onclick = () => { changeFx({ ...sets.find((s) => s.id === b.dataset.set).fx, color: fxNow().color }, 'all'); drawBoards(); };
  $('#fx-own').onclick = () => { // a theme's own effects, as they come
    if (state.settings.fxShared) push({ fx: themeNow().fx }); else { const { fx: _gone, ...rest } = editsNow(); push({ edits: { ...state.settings.edits, [state.settings.theme]: rest } }); }
    syncStudio(); drawBoards(); playDemo('all');
  };
  for (const b of document.querySelectorAll('[data-style]')) b.onclick = () => { const effect = b.closest('[data-effect]').dataset.effect; changeFx({ [effect]: b.dataset.style }, effect); drawBoards(); };
}
function syncEffects() {
  const fx = fxNow(), { sets } = state.looks.effects;
  const same = (a, b) => Object.keys(b).every((k) => k === 'color' || a[k] === b[k]);
  const t = themeNow(), its = same(fx, t.fx) && fx.color === t.fx.color;
  for (const b of document.querySelectorAll('[data-set]')) b.setAttribute('aria-pressed', String(!its && same(fx, sets.find((s) => s.id === b.dataset.set).fx)));
  const own = !state.settings.fxShared && state.settings.fx; // the ones you had on every theme
  if (Boolean(own) !== Boolean($('#fx-mine'))) {
    if (own) { $('#fx-sets').insertAdjacentHTML('beforeend', '<button id="fx-mine" title="The effects you had on every theme">My own</button>'); $('#fx-mine').onclick = () => { changeFx({ ...state.settings.fx }, 'all'); drawBoards(); }; } else $('#fx-mine').remove();
  }
  $('#fx-mine')?.setAttribute('aria-pressed', String(!its && same(fx, own) && fx.color === own.color));
  for (const row of document.querySelectorAll('[data-effect]')) {
    const now = fx[row.dataset.effect];
    for (const b of row.querySelectorAll('[data-style]')) b.setAttribute('aria-pressed', String(b.dataset.style === now));
    for (const k of row.querySelectorAll('.knob')) k.hidden = now === 'off' || (k.dataset.in && !k.dataset.in.split(' ').includes(now));
  }
  $('#fx-own').textContent = `Made for ${t.name}`;
  $('#fx-own').setAttribute('aria-pressed', String(its));
  $('#fx-plain').setAttribute('aria-pressed', String(!fx.color && fx.tone === 'one'));
}

// The preview: a corner of your own board with your own pieces, playing whichever effect you just touched.
const N = 6, SCENES = {
  trail: { man: 'wr', from: [.5, 3.5], to: [4.5, 3.5] },
  land: { man: 'wn', from: [1.5, 3.5], to: [3.5, 2.5] },
  capture: { man: 'wq', from: [.5, 3.5], to: [3.5, .5], took: 'bn' },
  check: { man: 'wr', from: [4.5, 3.5], to: [4.5, 2.5], check: true },
  mate: { man: 'wq', from: [1.5, 3.5], to: [3.5, 1.5], check: true, mate: true },
  turn: { man: 'wp', from: [2.5, 3.5], to: [2.5, 2.5], turn: true },
};
// Each piece takes in its own way, so the preview goes through them.
const TAKERS = [{ man: 'wq', from: [1.5, 3.5] }, { man: 'wn', from: [1.5, 2.5] }, { man: 'wr', from: [3.5, 3.5] }, { man: 'wb', from: [1.5, 3.5] }, { man: 'wp', from: [2.5, 2.5] }, { man: 'wk', from: [2.5, 2.5], alone: true }].map((s) => ({ to: [3.5, 1.5], took: 'bn', ...s }));
let taker = -1;
SCENES.hold = { man: 'wq', from: [1.5, 2.5], to: [3.5, .5], took: 'bn', holds: 1900 };
SCENES.carry = { man: 'wn', from: [1.5, 3.5], to: [3.5, 2.5], carries: 1300 };
SCENES.squares = SCENES.trail;
SCENES.tone = SCENES.capture;
SCENES.reach = SCENES.tiles = SCENES.fly = SCENES.depth = SCENES.land;
SCENES.light = SCENES.trail;
SCENES.camera = SCENES.capture;
SCENES.all = { ...SCENES.capture, check: true };
const KING = [4.5, .5];
let demo = null, soonDemo = 0, played = 'all';
function playDemo(show = played) {
  played = SCENES[show] ? show : 'all';
  clearTimeout(soonDemo);
  soonDemo = setTimeout(() => {
    if (!demo) return;
    const { board, men, marks } = demo, s = played === 'capture' ? TAKERS[taker = (taker + 1) % TAKERS.length] : SCENES[played], look = boardLook(), img = (man) => pieceImg(man);
    demo.run?.cancel(); clearTimeout(demo.wait); demo.step = null; board.drop();
    const place = (e, man, at) => { e.hidden = !man; if (man) { e.src = img(man); e.style.transform = `translate(${(at[0] - .5) * 100}%, ${(at[1] - .5) * 100}%)`; } };
    board.setLook(look); board.clear(); board.check(null); board.turn(null);
    place(men[0], s.took, s.to); place(men[1], !s.alone && 'bk', KING); place(men[2], s.man, s.to);
    const stand = (own) => board.men([!s.alone && ['bk', KING], own ? [s.man, own] : s.took && [s.took, s.to]].filter(Boolean).map(([man, [x, y]]) => ({ man, src: img(man), x, y })));
    stand(s.to);
    inkOn(board.host);
    marks.forEach((m, i) => { m.className = `mark ${look.fx.squares}`; m.style.visibility = ''; m.style.setProperty('--c', look.fx.tone === 'piece' ? RookBoards.TONES[s.man[1]] : look.fx.color || look.light); m.style.setProperty('--much', look.fx.squaresAmt); m.style.transform = `translate(${((i ? s.to : s.from)[0] - .5) * 100}%, ${((i ? s.to : s.from)[1] - .5) * 100}%)`; });
    const cell = (p) => p.map(Math.floor), men8 = new Map([[String(cell(KING)), 'bk'], [String(cell(s.to)), s.man]]);
    const how = { man: s.man, reach: look.fx.reach === 'dots' ? RookBoards.sees(s.man, ...cell(s.to), men8) : null, from: s.from, took: s.took ? { src: img(s.took) } : null, src: img(s.man) };
    const light = () => marks.forEach((m, i) => { m.getAnimations().forEach((a) => a.cancel()); m.animate({ opacity: [0, getComputedStyle(m).opacity] }, { duration: 220, delay: i * 90, easing: 'ease-out', fill: 'backwards' }); });
    const land = () => { men[0].hidden = true; board.hit(); if (s.check) board.check(KING, Boolean(s.mate), false, RookBoards.checkers(...cell(KING), men8), { falls: s.mate ? men[1] : null }); if (s.turn || s.check || played === 'turn') board.turn('top'); };
    if (!motionOn()) { board.land(...s.to, { ...how, still: true }); land(); return; }
    const spot = (p) => `translate(${(p[0] - .5) * 100}%, ${(p[1] - .5) * 100}%)`;
    const go = () => {
      stand(s.to);
      men[2].style.transform = spot(s.to);
      demo.run = men[2].animate([{ transform: spot(s.from) }, { transform: spot(s.to) }], { duration: 240 / look.fx.speed, easing: 'cubic-bezier(.215,.61,.355,1)' });
      demo.run.onfinish = land;
      board.land(...s.to, { ...how, sliding: true, el: men[2] });
      for (const m of marks) m.style.visibility = '';
      light();
    };
    if (s.carries) { // around with it, and down
      for (const m of marks) m.style.visibility = 'hidden';
      stand(null); men[2].style.transform = spot(s.from); board.hold(...s.from, { man: s.man, el: men[2], src: img(s.man) });
      const since = performance.now(), mine = demo;
      const step = () => {
        if (demo !== mine || mine.step !== step) return;
        const u = Math.min(1, (performance.now() - since) / s.carries), a = u * u * (3 - 2 * u), p = [s.from[0] + (s.to[0] - s.from[0]) * a + .9 * Math.sin(2 * Math.PI * a), s.from[1] + (s.to[1] - s.from[1]) * a - 1.1 * Math.sin(Math.PI * a)];
        men[2].style.transform = spot(p); board.to(...p);
        if (u < 1) { requestAnimationFrame(step); return; }
        men[2].style.transform = spot(s.to); stand(s.to);
        for (const m of marks) m.style.visibility = '';
        board.land(...s.to, { ...how, el: men[2] }); light(); land();
      };
      demo.step = step; requestAnimationFrame(step);
      return;
    }
    if (!s.holds || look.fx.hold === 'off') { go(); return; }
    men[2].style.transform = spot(s.from); // held for a moment first
    for (const m of marks) m.style.visibility = 'hidden';
    stand(null); board.hold(...s.from, { man: s.man });
    demo.wait = setTimeout(go, s.holds);
  }, 60);
}
/** A piece from the set in use, or from Neo when that's chess.com's choice. */
const pieceImg = (man) => (state.looks.pieces.find((p) => p.id === state.settings.pieces)?.img ?? state.looks.pieces.find((p) => p.id === 'neo').img).replace(/wn(?=\.png$)/, man);
function syncDemo() {
  const on = state.panel === 'themes' && state.leaf === 'effects' && state.settings.effects;
  if (demo && (!on || !demo.board.canvas.isConnected)) { clearTimeout(demo.wait); demo.board.destroy(); demo = null; }
  if (!on || demo) return;
  const box = $('.demo-in');
  box.innerHTML = '<i class="mark"></i><i class="mark"></i><img alt=""><img alt=""><img alt="">';
  const board = RookBoards.mount(box, 'flat', { motion: motionOn(), look: boardLook(), n: N });
  if (!board) return;
  demo = { board, marks: [...box.querySelectorAll('.mark')], men: [...box.querySelectorAll('img')], pieces: state.settings.pieces };
  for (const p of 'wr wn wq wp wb wk bn bk'.split(' ')) RookBoards.warm(pieceImg(p));
  playDemo('all');
}

function wireStudio() {
  wireEffects();
  for (const w of document.querySelectorAll('[data-well]')) w.onclick = () => openPicker(w);
  for (const input of document.querySelectorAll('[data-slide]')) input.oninput = () => {
    const [group, key] = input.dataset.slide.split('.'), v = Number(input.value) / 100;
    if (key) changeFx({ [key]: v }, input.closest('[data-effect]')?.dataset.effect); else change({ [group]: v });
    showSlide(input, v);
  };
  const pad = $('.pad');
  const clamp = (v) => Math.round(Math.min(FROM + SPAN, Math.max(FROM, v)));
  for (const l of document.querySelectorAll('.lamp')) {
    const i = Number(l.dataset.lamp);
    const move = (x, y) => { change(lamp(i, { x: clamp(x), y: clamp(y) })); placeLamp(l, clamp(x), clamp(y)); };
    l.onpointerdown = (e) => { l.setPointerCapture(e.pointerId); l.focus({ focusVisible: false }); };
    l.onpointermove = (e) => {
      if (!l.hasPointerCapture(e.pointerId)) return;
      const r = pad.getBoundingClientRect();
      move(FROM + ((e.clientX - r.left) / r.width) * SPAN, FROM + ((e.clientY - r.top) / r.height) * SPAN);
    };
    l.onkeydown = (e) => {
      const d = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[e.key];
      if (!d) return;
      e.preventDefault();
      const at = lampAt(i);
      move(at.x + d[0], at.y + d[1]);
    };
  }
  $('#demo').onclick = () => playDemo(played);
  $('#fx-film').onclick = () => { togglePanel(state.panel); openSample(); };
  $('#fx-plain').onclick = () => { changeFx({ color: null, tone: 'one' }); drawBoards(); };
  $('#theme-paste').onclick = async () => {
    const got = await rook.pasteTheme();
    if (!got) { toast('Copy a theme first: it starts with ROOK1'); return; }
    const name = freshName(got.theme.name);
    adopt({ ...got.theme, name }, got.edits);
    toast(`Added ${name}`);
  };
}

const lampAt = (i) => ({ ...themeNow().lights[i], ...editsNow().lights?.[i] });
function placeLamp(el, x, y) { el.style.left = `${((x - FROM) / SPAN) * 100}%`; el.style.top = `${((y - FROM) / SPAN) * 100}%`; }
function showSlide(input, v) {
  input.style.setProperty('--at', `${((v * 100 - input.min) / (input.max - input.min)) * 100}%`);
  input.closest('.knob').querySelector('output').textContent = v ? `${Math.round(v * 100)}%` : 'Off';
}

/** Show the theme in use in every control, except the one being held. */
function syncStudio() {
  if (!$('.pad') || !state.themes.length) return;
  const t = themeNow(), busy = document.activeElement;
  for (const w of document.querySelectorAll('[data-well]')) {
    const value = WELLS[w.dataset.well][0](t);
    if (value && !(picker?.well === w && performance.now() - editedAt < 400)) { w.style.setProperty('--c', value); if (picker?.well === w) picker.show(value); }
  }
  $('[data-well="room"]').hidden = t.plain;
  $('[data-for="squares"]').hidden = !state.looks.boards.find((b) => b.id === state.settings.board)?.c; // chess.com's board keeps its own
  for (const input of document.querySelectorAll('[data-slide]')) {
    const [group, key] = input.dataset.slide.split('.'), v = key ? fxNow()[key] : editsNow()[group] ?? t[group];
    if (input !== busy || performance.now() - editedAt > 400) input.value = v * 100;
    showSlide(input, v);
  }
  $('#fx').hidden = !state.settings.effects;
  syncEffects();
  for (const l of document.querySelectorAll('.lamp')) { const at = lampAt(Number(l.dataset.lamp)); if (at.c) { placeLamp(l, at.x, at.y); l.style.setProperty('--c', at.c); } }
  $('.pad-in').style.background = t.scene;
  $('.pad-in > i').setAttribute('style', `background:${fourByFour(boardLook().c).replaceAll('&quot;', '"')}`);
  $('[data-fold="light"] .fold-in').toggleAttribute('data-off', t.plain);
  renderBar();
  syncDemo();
}
