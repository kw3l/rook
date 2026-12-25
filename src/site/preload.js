// Runs in every chess.com page before the page itself. It exposes nothing to the page.
//  1. Inserts Rook's styles before anything is painted, so a page never shows its old colours first.
//  2. Puts the chosen clock on chess.com's clocks, and a stopwatch on games that have none.
//  3. Lays Rook's board, or only its effects, under the pieces. Pieces and dragging are never touched. In a live game against a
//     person it holds still, and shows only what chess.com shows itself.
//  4. Lets you drag the board's corner to size it.
//  5. Reports the game on this page (if any) so Rook can show it in the top bar.
const { ipcRenderer, webFrame } = require('electron');

if (/(^|\.)chess\.com$/.test(location.hostname)) start();

function start() {
  let look = ipcRenderer.sendSync('site:init');
  // Three sheets: everything, the colours, and your own CSS, which stays last. Only what changed is replaced.
  const SHEETS = ['css', 'tint', 'own'];
  const sheets = {};
  const insert = (part) => { sheets[part] = look[part] ? webFrame.insertCSS(look[part]) : null; };
  SHEETS.forEach(insert);
  let onScreen = look.visible;
  const setPicking = globalThis.RookPicker({ onPick: (part) => ipcRenderer.send('site:hide', part), onEnd: () => ipcRenderer.send('site:pick:end') });
  ipcRenderer.on('site:pick', (_e, on) => setPicking(on));
  if (look.picking) addEventListener('DOMContentLoaded', () => setPicking(true));
  const BOARDS = 'wc-chess-board, chess-board';
  const mainBoard = () => document.querySelector(BOARDS);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const motion = () => look.motion && !calm.matches;
  /** A game on the clock against a person (games against the computer have another kind of clock). */
  const live = () => Boolean(document.querySelector('.clock-component')) && !isOver();
  const boardMotion = () => motion() && (look.liveMotion || !live());
  calm.addEventListener('change', () => { living?.board.setMotion(boardMotion()); for (const c of clocks.values()) c.draw(); });

  ipcRenderer.on('site:look', (_e, next) => {
    const was = look;
    look = next;
    const first = SHEETS.findIndex((part) => was[part] !== look[part]);
    if (first >= 0) for (const part of SHEETS) {
      if (was[part] === look[part] && part !== 'own') continue;
      const old = sheets[part];
      insert(part);
      if (old) webFrame.removeInsertedCSS(old);
    }
    if (look.size && document.body?.style.getPropertyPriority('--modifiedBoardWidth')) document.body.style.removeProperty('--modifiedBoardWidth'); // the sheet has it now
    if (was.clock !== look.clock) for (const [host, c] of clocks) unmount(host, c);
    if (look.board) living?.board.setLook(look.board);
    living?.board.setMotion(boardMotion());
    scan();
    stopwatches();
    for (const c of clocks.values()) c.draw();
  });
  // A page kept running in the background still counts as visible to itself, so Rook says when it isn't.
  ipcRenderer.on('site:visible', (_e, v) => { onScreen = v; living?.board.setVisible(v); });

  const text = (sel, root = document) => root.querySelector(sel)?.textContent.trim() ?? '';
  const whiteBelow = () => !mainBoard()?.classList.contains('flipped');
  /** Whose move it is, from the move list: 'white', 'black', or null when there's no list. */
  function turn() {
    const list = document.querySelector('wc-simple-move-list, .move-list');
    return list ? (list.querySelectorAll('.main-line-ply').length % 2 ? 'black' : 'white') : null;
  }
  /** The move the board is showing: its text, and whether White played it. */
  function shownPly() {
    const plies = [...document.querySelectorAll('.main-line-ply')];
    const i = plies.findIndex((p) => p.classList.contains('selected') || p.querySelector('.selected'));
    const ply = plies[i < 0 ? plies.length - 1 : i];
    return { san: ply?.textContent.trim() ?? '', white: ply ? ply.classList.contains('white-move') || (!ply.classList.contains('black-move') && plies.indexOf(ply) % 2 === 0) : false };
  }
  /** Is the clock on this side short of time? */
  function lowOn(where) {
    for (const [host, c] of clocks) if (!c.watch && isTop(host) === (where === 'top')) return c.low?.() ?? false;
    const secs = globalThis.RookClock.seconds(side(where).time);
    return look.clock === 'site' && secs !== null && Boolean(document.querySelector('.clock-component, .move-time-time')) && globalThis.RookClock.shortage(secs, game.start) > 0;
  }
  const canResign = () => Boolean(document.querySelector('[aria-label="Resign"], [data-cy*="resign" i], [class*="resign-button"]'));
  const isOver = () => Boolean(document.querySelector('.game-result, .player-game-over-component, [class*="game-over-modal"]'));

  // ---------------------------------------------------------------- clocks

  const clocks = new Map(); // host element -> { face, draw, stop }

  // Live games, and timed games against the computer, each have their own clock.
  const KINDS = [
    { host: '.clock-component', time: '[role="timer"], .clock-time-monospace', running: (h) => h.classList.contains('clock-player-turn') },
    { host: '.move-time-time', time: '.move-time-content', running: (h) => !isOver() && canResign() && turn() === colourOf(h) },
  ];

  // What the clocks of this game started from. chess.com's page doesn't say, so it's taken from the first move
  // and kept for reloads. 0 when Rook only saw a later part of the game.
  const game = { path: null, plies: 0, fresh: 0, start: 0 };
  const saved = () => { try { const s = JSON.parse(sessionStorage.getItem('rook-clock')); return s.path === location.pathname ? s.start : 0; } catch { return 0; } };
  function timeControl() {
    const times = KINDS.flatMap((k) => [...document.querySelectorAll(k.host)].map((h) => globalThis.RookClock.seconds(text(k.time, h)) ?? 0));
    const most = Math.max(0, ...times);
    if (game.path !== location.pathname) Object.assign(game, { path: location.pathname, plies: 0, fresh: 0, start: 0 });
    const n = plies();
    if (!most) return;
    if (n <= 1) game.start = game.fresh = Math.max(n ? game.fresh : 0, most);
    else if (game.plies <= 1) {
      if (n - game.plies <= 2 && game.fresh) { game.start = Math.max(game.fresh, most); try { sessionStorage.setItem('rook-clock', JSON.stringify({ path: game.path, start: game.start })); } catch { /* storage is off */ } }
      else { const s = saved(); game.start = s >= most ? s : 0; } // the page was opened in the middle of a game
    } else if (game.start) game.start = Math.max(game.start, most);
    game.plies = n;
  }

  const isTop = (h) => Boolean(h.closest('.board-layout-top, .player-top, .player-row-top, .clock-top'));
  const colourOf = (h) => (isTop(h) === whiteBelow() ? 'black' : 'white');

  function unmount(host, c) {
    c.stop();
    c.face.root.remove();
    host.removeAttribute('data-rk');
    clocks.delete(host);
  }

  function mount(host, kind) {
    const face = globalThis.RookClock.create(look.clock);
    let shown = null;
    const draw = () => {
      const time = text(kind.time, host);
      const ok = globalThis.RookClock.seconds(time) !== null; // leave daily games' "14 hours" to chess.com
      host.toggleAttribute('data-rk', ok);
      if (!ok) { face.root.remove(); return; }
      const secs = Math.floor(globalThis.RookClock.seconds(time));
      if (secs !== shown) { shown = secs; reportSoon(); } // so the tab and the board never disagree
      face.set({ text: time, running: kind.running(host), motion: motion(), total: game.start });
      if (face.root.parentNode !== host) host.append(face.root);
    };
    // Our own face lives inside the host: never react to its changes, or a redraw would cause the next one.
    const watch = new MutationObserver((list) => { if (list.some((m) => !face.root.contains(m.target))) draw(); });
    const low = () => { const s = globalThis.RookClock.seconds(text(kind.time, host)); return s !== null && globalThis.RookClock.shortage(s, game.start) > 0; };
    clocks.set(host, { face, draw, low, stop: () => watch.disconnect() });
    draw();
    watch.observe(host, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  }

  // Games against the computer with no timer have no clock at all, so Rook keeps the time each side has used:
  // from the first move, whichever clock is showing, and through a reload or a restart.
  const spent = { white: 0, black: 0, at: 0, plies: 0, on: false, saved: 0 };
  const plies = () => document.querySelectorAll('.main-line-ply').length;
  const SPENT = 'rook-time-used';
  const foe = () => text('.board-layout-top :is([data-test-element="user-tagline-username"], .cc-user-username-component)');

  /** Keeps the time; true while an untimed game is on this page. */
  function keepTime() {
    const now = performance.now(), n = plies();
    const untimed = /\/play\/computer/.test(location.pathname) && !document.querySelector('.move-time-time, .clock-component')
      && (canResign() || isOver() || (spent.on && n > 0)); // a dialog can hide the Resign button for a moment
    if (!untimed) { Object.assign(spent, { white: 0, black: 0, at: 0, plies: 0, on: false }); return false; }
    if (!spent.on && n > 0) { // the page was opened in the middle of a game
      try { const s = JSON.parse(localStorage.getItem(SPENT)); if (s.foe === foe() && n >= s.plies && n - s.plies <= 2) Object.assign(spent, { white: s.white, black: s.black }); } catch { /* nothing kept */ }
    } else if (n === 0 && spent.plies > 1) Object.assign(spent, { white: 0, black: 0 }); // a new game
    if (spent.at && !isOver()) spent[turn() ?? 'white'] += now - spent.at;
    Object.assign(spent, { at: now, plies: n, on: true });
    if (now - spent.saved > 1000) {
      spent.saved = now;
      try { localStorage.setItem(SPENT, JSON.stringify({ foe: foe(), plies: n, white: Math.round(spent.white), black: Math.round(spent.black) })); } catch { /* storage is off */ }
    }
    return true;
  }

  function mountStopwatch(host) {
    const box = document.createElement('div');
    box.className = 'rk-watch';
    const face = globalThis.RookClock.create(look.clock);
    box.append(face.root);
    host.append(box);
    const draw = () => {
      const c = colourOf(host);
      const s = Math.floor(spent[c] / 1000);
      const time = s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      face.set({ text: time, running: !isOver() && turn() === c, motion: motion(), up: true });
    };
    clocks.set(host, { face, draw, watch: true, stop: () => box.remove() });
    draw();
  }

  function stopwatches() {
    if (!keepTime() || look.clock === 'site') {
      for (const [host, c] of clocks) if (c.watch) unmount(host, c);
      return;
    }
    for (const row of document.querySelectorAll('#board-layout-player-top, #board-layout-player-bottom')) { if (clocks.has(row)) clocks.get(row).draw(); else mountStopwatch(row); }
  }

  // ---------------------------------------------------------------- the board and its effects

  let living = null; // { board, host, watch }
  let undrawable = null; // a board this PC couldn't draw; not tried again on this page
  const square = (cls) => cls?.match(/\bsquare-(\d)(\d)\b/);

  function dropBoard() {
    living.watch.disconnect();
    living.board.destroy();
    living = null;
  }

  function dressBoard() {
    const host = mainBoard() ?? document.querySelector('#board.board'); // the start page's board is only for show
    if (living && (living.host !== host || living.board.id !== look.living || !living.board.canvas.isConnected)) dropBoard();
    if (living || !look.living || look.living === undrawable || !host || host.clientWidth < 300) return;
    let board = null;
    try {
      board = globalThis.RookBoards.mount(host, look.living, {
        motion: boardMotion(),
        look: look.board,
      });
    } catch (err) { console.warn('Rook board:', err.message); }
    if (!board) undrawable = look.living;
    if (!board) return; // no graphics card: the still version in the stylesheet stays
    // Which square the last move ended on: the highlighted one with a piece on it. The highlights are what
    // chess.com itself shows, so stepping back through a game gives the right square too.
    const squares = (sel) => [...host.querySelectorAll(sel)].map((e) => square(String(e.className))?.[0]).filter(Boolean);
    let timer = 0, marked = null, from = null;
    // piece -> where it was and is. chess.com can write a dragged piece's square several times, so only the net move counts.
    const shifts = new Map();
    const at = (sq) => { const [, f, r] = square(sq); return host.classList.contains('flipped') ? [8.5 - f, r - 0.5] : [f - 0.5, 8.5 - r]; };
    const settle = () => {
      const lit = new Set(squares('.highlight')), men = new Set(squares('.piece'));
      const ends = [...lit].filter((s) => men.has(s));
      const moved = [...shifts.values()].filter((m) => m.was !== m.sq);
      shifts.clear();
      const king = moved.length === 2 && moved.find((m) => m.king)?.sq; // castling moves two pieces
      const last = king || (moved.length <= 2 ? moved.at(-1)?.sq : null);
      const forward = last && men.has(last) && (!lit.size || lit.has(last) || Boolean(king));
      marked = forward ? last : ends.length === 1 ? ends[0] : null;
      const left = [...lit].filter((s) => !men.has(s));
      from = forward ? moved.find((m) => m.sq === marked)?.was ?? null : left.length === 1 ? left[0] : null;
      board.setMotion(boardMotion());
      if (marked) board.land(...at(marked), { still: !forward, from: from && at(from), capture: forward && shownPly().san.includes('x') }); else board.clear();
      attention();
    };
    /** What the player should notice besides the move: whose turn it is, short time, a king in check. */
    const attention = () => {
      const on = !isOver() && ['top', 'bottom'].find((w) => side(w).turn);
      board.turn(on || null, Boolean(on) && lowOn(on));
      const { san, white } = shownPly();
      const king = /[+#]/.test(san) && !live() ? square(String(host.querySelector(`.piece.${white ? 'b' : 'w'}k`)?.className))?.[0] : null;
      board.check(king ? at(king) : null);
    };
    const watch = new MutationObserver((list) => {
      let turned = false;
      for (const m of list) {
        if (m.target === host) { turned = true; continue; }
        const now = m.target.className;
        if (typeof now !== 'string' || !/\bpiece\b/.test(now)) continue;
        const [a, b] = [square(m.oldValue), square(now)];
        if (a && b && a[0] !== b[0]) shifts.set(m.target, { was: shifts.get(m.target)?.was ?? a[0], sq: b[0], king: /\b[wb]k\b/.test(now) });
      }
      if (shifts.size) { clearTimeout(timer); timer = setTimeout(settle, 20); } // once the highlights have caught up
      else if (turned && marked) { board.land(...at(marked), { still: true, from: from && at(from) }); attention(); }
    });
    watch.observe(host, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
    if (squares('.highlight').length) settle();
    board.setVisible(onScreen);
    living = { board, host, watch, attention };
    attention();
  }

  // ---------------------------------------------------------------- keeping up with the page

  function scan() {
    for (const [host, c] of clocks) if (!host.isConnected) unmount(host, c);
    if (look.clock !== 'site') {
      for (const kind of KINDS) for (const host of document.querySelectorAll(kind.host)) if (!clocks.has(host)) mount(host, kind);
    }
    dressBoard();
  }

  let queued = false;
  new MutationObserver(() => {
    // Mutation callbacks run before paint, so a new clock is never seen undressed.
    if (!queued) { queued = true; queueMicrotask(() => { queued = false; scan(); }); }
  }).observe(document, { subtree: true, childList: true });

  setInterval(() => { timeControl(); stopwatches(); for (const c of clocks.values()) if (!c.watch) c.draw(); living?.attention(); }, 250);

  // ---------------------------------------------------------------- the board's size

  // chess.com's own handle, at the bottom right of the board. chess.com would keep the size in pixels; Rook
  // keeps it as a share of the room there is, for every tab and any window. Double-click for full size.
  const HANDLE = '.board-layout-icon.resize, .board-layout-main-resize-icon';
  const grip = (e) => (look.size && e.button === 0 ? e.target.closest?.(HANDLE) : null);
  const setSize = (size) => document.body.style.setProperty('--modifiedBoardWidth', size < 1 ? `calc(${size} * ${look.room})` : '9999px', 'important');
  const measure = (width) => {
    const probe = document.createElement('i');
    probe.style.cssText = `position: absolute; visibility: hidden; width: ${width};`;
    document.body.append(probe);
    const w = probe.getBoundingClientRect().width;
    probe.remove();
    return w;
  };
  addEventListener('pointerover', (e) => { const h = look.size && e.target.closest?.(HANDLE); if (h) h.title = 'Drag to size the board, double-click for full size'; }, { passive: true, capture: true });
  for (const type of ['mousedown', 'touchstart', 'click']) addEventListener(type, (e) => { if (look.size && e.target.closest?.(HANDLE)) { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); } }, { capture: true, passive: false });
  addEventListener('dblclick', (e) => { if (grip(e)) { e.stopImmediatePropagation(); setSize(1); ipcRenderer.send('site:size', 1); } }, true);
  addEventListener('pointerdown', (e) => {
    const handle = grip(e);
    if (!handle || !mainBoard()) return;
    e.stopImmediatePropagation();
    const room = measure(`calc(${look.room})`);
    const least = Math.max(measure('var(--boardMinWidth)'), room * .2);
    if (!(room > least)) return; // the window is as small as the board can go
    const from = Math.max(look.size * room, least);
    let size = look.size;
    let moved = false;
    const move = (m) => {
      const by = (m.clientX - e.clientX + m.clientY - e.clientY) / 2;
      if (!moved && Math.abs(by) < 2) return;
      moved = true;
      const w = Math.min(room, Math.max(least, from + by));
      size = w > room - 6 ? 1 : w / room; // the last few pixels snap to full size
      setSize(size);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.classList.remove('resizing', 'board-layout-main-resizing');
      if (moved) ipcRenderer.send('site:size', size);
    };
    handle.classList.add(handle.matches('.board-layout-main-resize-icon') ? 'board-layout-main-resizing' : 'resizing'); // chess.com's own, keeps it in sight
    handle.setPointerCapture(e.pointerId);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', end, { once: true });
  }, true);

  // ---------------------------------------------------------------- faster page changes

  // Tells Rook which sidebar page you're about to open, so it can have it ready.
  let heading = 0;
  addEventListener('pointerover', (e) => {
    const link = e.target.closest?.('a.sidebar-link[href]');
    clearTimeout(heading);
    if (link && !/log(in|out)|register/.test(link.pathname)) heading = setTimeout(() => ipcRenderer.send('site:heading', link.href), 40);
  }, { passive: true, capture: true });

  // ---------------------------------------------------------------- keys after a game

  // N: the new-game page. R: review this game. Only once a game is over, and never while you're typing. These
  // open Rook's own things; Rook never presses chess.com's buttons for you.
  let overAt = 0;
  setInterval(() => { overAt = isOver() ? overAt || performance.now() : 0; }, 200);
  addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (!e.isTrusted || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !['n', 'r'].includes(key)) return;
    if (!overAt || performance.now() - overAt < 600 || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    ipcRenderer.send('site:after', key);
  }, true);

  // ---------------------------------------------------------------- the game on this page

  function side(where) {
    const box = `:is(.player-${where}, .player-row-${where}, .board-layout-${where})`;
    const colour = (where === 'top') === whiteBelow() ? 'black' : 'white';
    const row = document.querySelector(`#board-layout-player-${where}`);
    const watch = clocks.get(row);
    return {
      name: text(`${box} :is([data-test-element="user-tagline-username"], .cc-user-username-component)`),
      rating: text(`${box} :is([class*="user-rating"], .rating-score-rating)`).replace(/\D/g, ''),
      time: text(`.clock-${where} [role="timer"], .clock-${where} .clock-time-monospace, ${box} .move-time-content`) || (watch?.watch ? text('.rk-face', watch.face.root) : ''),
      turn: Boolean(document.querySelector(`.clock-${where}.clock-player-turn`)) || (canResign() && !document.querySelector('.clock-component') && turn() === colour),
    };
  }

  /** 64 characters from a8 to h1: a piece letter as in FEN, or a dot. */
  function position(board) {
    const cells = Array(64).fill('.');
    for (const p of board.querySelectorAll('.piece')) {
      const type = p.className.match(/\b([wb])([kqrbnp])\b/);
      const sq = square(p.className);
      if (type && sq) cells[(8 - sq[2]) * 8 + (sq[1] - 1)] = type[1] === 'w' ? type[2].toUpperCase() : type[2];
    }
    return cells.join('');
  }

  function report() {
    const board = mainBoard();
    if (!board) return null;
    return { top: side('top'), bottom: side('bottom'), white: whiteBelow(), resign: canResign(), over: isOver(), result: text('.game-result'), position: position(board) };
  }

  let soon = false;
  function reportSoon() {
    if (soon) return;
    soon = true;
    queueMicrotask(() => { soon = false; ipcRenderer.send('site:game', report()); });
  }

  // Repeats even when nothing changed: Rook counts empty reports to tell when a game has gone.
  setInterval(() => ipcRenderer.send('site:game', report()), 400);
}
