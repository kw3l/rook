// Runs in every chess.com page before the page itself. It exposes nothing to the page.
//  1. Inserts Rook's styles before anything is painted, so a page never shows its old colours first.
//  2. Puts the chosen clock on chess.com's clocks, and a stopwatch on games that have none.
//  3. Lays Rook's board, or only its effects, around the pieces. Pieces and dragging are never touched. In a live game against a
//     person it shows only what chess.com shows itself.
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
  const boardMotion = () => motion() && (look.fxLive || !live());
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
    if (['clock', 'clockTick', 'clockLow'].some((k) => was[k] !== look[k])) for (const [host, c] of clocks) unmount(host, c);
    if (look.board) living?.redress();
    living?.board.setMotion(boardMotion());
    scan();
    if (JSON.stringify(was.board?.fx) !== JSON.stringify(look.board?.fx)) showAgain();
    stopwatches();
    for (const c of clocks.values()) c.draw();
  });
  // A page kept running in the background still counts as visible to itself, so Rook says when it isn't.
  ipcRenderer.on('site:visible', (_e, v) => { onScreen = v; living?.board.setVisible(v); });

  const text = (sel, root = document) => root.querySelector(sel)?.textContent.trim() ?? '';
  /** What has to be looked at again and again waits until the browser has nothing better to do, so it's never in the way of a press. */
  const every = (ms, fn) => { let waits = false; setInterval(() => { if (waits) return; waits = true; requestIdleCallback(() => { waits = false; fn(); }, { timeout: ms }); }, ms); };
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
  /** Whether something is on the page, looked up once per task however many ask. */
  const there = (sel) => { let known = null; return () => { if (known === null) { known = Boolean(document.querySelector(sel)); queueMicrotask(() => { known = null; }); } return known; }; };
  const canResign = there('[aria-label="Resign"], [data-cy*="resign" i], [class*="resign-button"]');
  const isOver = there('.game-result, .player-game-over-component, [class*="game-over-modal"]');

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
    const face = globalThis.RookClock.create(look.clock, { tick: look.clockTick, low: look.clockLow });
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
    const face = globalThis.RookClock.create(look.clock, { tick: look.clockTick, low: look.clockLow });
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
  const manOf = (cls) => /\b[wb][kqrbnp]\b/.exec(cls)?.[0];

  /** chess.com's boards each mark moves in a colour of their own. Rook's effects take it, made strong enough to see on any square. */
  function marker(host) {
    const [r, g, b] = [...host.querySelectorAll('.highlight[style*="opacity: 0.5"]')].filter((e) => !/rgb\((244, 42, 50|235, 97, 80)\)/.test(e.getAttribute('style'))).map((e) => getComputedStyle(e).backgroundColor.match(/\d+/g)?.slice(0, 3).map((v) => v / 255)).find(Boolean) ?? [1, 1, .2];
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
    let h = !d ? 45 : hi === r ? 60 * (((g - b) / d + 6) % 6) : hi === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
    if (h > 40 && h < 72) h = 43; // yellow disappears on a pale square; amber doesn't
    const s = d ? .92 : 0, l = Math.min(.5, Math.max(.4, (hi + lo) / 2)), a = s * Math.min(l, 1 - l);
    return `#${[0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, '0'); }).join('')}`;
  }
  let marks = null; // that colour, once a move has been marked
  let pressedAt = -1e6;
  for (const type of ['pointerdown', 'pointerup']) addEventListener(type, () => { pressedAt = performance.now(); }, true); // marks and premoves are drawn on release
  const lookNow = () => (look.board.light ? look.board : { ...look.board, light: marks ?? '#f0a800' });

  /** Shows the last move once more, so you see on your own board what you just changed. Not while you're playing someone. */
  let againSoon = 0;
  function showAgain() {
    clearTimeout(againSoon);
    againSoon = setTimeout(() => { if (living && !live()) living.again(); }, 140);
  }

  function dropBoard() {
    living.watch.disconnect();
    living.board.destroy();
    living.host.style.removeProperty('--rk-black');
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
        look: lookNow(),
      });
    } catch (err) { console.warn('Rook board:', err.message); }
    if (!board) undrawable = look.living;
    if (!board) return; // no graphics card: the still version in the stylesheet stays
    // Which square the last move ended on: the highlighted one with a piece on it. The highlights are what
    // chess.com itself shows, so stepping back through a game gives the right square too.
    const squares = (sel) => [...host.querySelectorAll(sel)].map((e) => square(String(e.className))?.[0]).filter(Boolean);
    let timer = 0, marked = null, from = null;
    let men = new Map(), again = null; // square -> piece before the next move | the last move, to show once more
    const faces = new Map(); // a piece's picture, kept for when it's taken
    /** Once the next frame is out: the piece you touched comes first. */
    const afterwards = (fn) => requestAnimationFrame(() => setTimeout(() => { if (living?.board === board) fn(); }));
    /** Learns the picture of a piece from an element that shows it. */
    const learn = (e, man) => { if (faces.has(man)) return; const src = /url\("([^"]+)"\)/.exec(getComputedStyle(e).backgroundImage)?.[1]; if (src) { faces.set(man, src); globalThis.RookBoards.warm(src); } };
    /** Where every piece is now; also learns their pictures. */
    const muster = () => {
      men = new Map();
      const stood = [];
      for (const e of host.querySelectorAll('.piece')) {
        const cls = String(e.className), man = manOf(cls), sq = square(cls)?.[0];
        if (!man || !sq) continue;
        men.set(sq, man);
        learn(e, man);
        if (faces.has(man) && !/\bdragging\b/.test(cls)) stood.push({ man, src: faces.get(man), x: at(sq)[0], y: at(sq)[1] });
      }
      board.men(stood);
    };
    /** Another look: other pieces, or squares that ask for another ink on the black ones. */
    const redress = () => {
      faces.clear();
      board.setLook(lookNow());
      muster();
      ink();
    };
    const ink = () => {
      const [, src] = [...faces].find(([man]) => man[0] === 'b') ?? [];
      if (src && look.board.c) host.style.setProperty('--rk-black', globalThis.RookBoards.inkOf(look.board.c[1], src) || 'brightness(1)'); else host.style.removeProperty('--rk-black');
    };
    /** The piece a move took: what stood on its square, or the pawn beside it when a pawn passed by. */
    const takenBy = (man, was, to) => {
      const there = men.get(to);
      if (there && there[0] !== man[0]) return there;
      const [a, b] = [square(was), square(to)];
      const beside = man[1] === 'p' && a && b && a[1] !== b[1] ? men.get(`square-${b[1]}${a[2]}`) : null;
      return beside && beside[0] !== man[0] ? beside : null;
    };
    // piece -> where it was and is. chess.com can write a dragged piece's square several times, so only the net move counts.
    const shifts = new Map();
    const at = (sq) => { const [, f, r] = square(sq); return host.classList.contains('flipped') ? [8.5 - f, r - 0.5] : [f - 0.5, 8.5 - r]; };
    /** Every piece by its place on the screen, for what a piece covers and who gives check. */
    const standing = () => {
      const now = new Map();
      for (const e of host.querySelectorAll('.piece')) { const cls = String(e.className), man = manOf(cls), sq = square(cls)?.[0]; if (man && sq) now.set(at(sq).map(Math.floor).join(), man); }
      return now;
    };
    const covers = (sq) => { const now = standing(), [x, y] = at(sq).map(Math.floor), man = now.get(`${x},${y}`); return man ? globalThis.RookBoards.sees(man, x, y, now, !host.classList.contains('flipped')) : null; };
    const settle = () => {
      const choice = shifts.size ? host.querySelector('.promotion-window--visible') : null;
      if (choice) { for (const e of choice.querySelectorAll('.promotion-piece')) { const man = manOf(String(e.className)); if (man) learn(e, man); } return; } // a pawn that waits for your choice hasn't moved yet
      for (const e of host.querySelectorAll('.highlight')) e.style.removeProperty('--rk-tone'); // the board's own from here
      const lit = new Set(squares('.highlight')), stand = new Set(squares('.piece'));
      const ends = [...lit].filter((s) => stand.has(s));
      const moved = [...shifts.values()].filter((m) => m.was !== m.sq);
      shifts.clear();
      const king = moved.length === 2 && moved.find((m) => m.king)?.sq; // castling moves two pieces
      const last = king || (moved.length <= 2 ? moved.at(-1)?.sq : null);
      const forward = last && stand.has(last) && (!lit.size || lit.has(last) || Boolean(king));
      marked = forward ? last : ends.length === 1 ? ends[0] : null;
      const left = [...lit].filter((s) => !stand.has(s));
      from = forward ? moved.find((m) => m.sq === marked)?.was ?? null : left.length === 1 ? left[0] : null;
      board.setMotion(boardMotion());
      if (!look.board.light && lit.size) { const c = marker(host); if (c !== marks) { marks = c; board.setLook(lookNow()); } }
      const mover = forward && moved.find((m) => m.sq === marked), taken = mover && mover.man && !king ? takenBy(mover.man, mover.was, marked) : null;
      const now = marked && standing().get(at(marked).map(Math.floor).join()), rose = mover && men.get(mover.was)?.[1] === 'p' && now && now[1] !== 'p' && men.get(mover.was); // a pawn that got to the other side
      const move = { from: from && at(from), took: taken && { src: faces.get(taken), at: mover.man[1] === 'p' && men.get(marked)?.[0] !== taken[0] ? at(`square-${square(marked)[1]}${square(mover.was)[2]}`) : null }, src: mover ? faces.get(rose || mover.man) : null, becomes: rose ? faces.get(now) : null, el: mover?.el, man: now,
        reach: marked && look.board.fx?.reach === 'dots' && isOver() ? covers(marked) : null }; // never while a game is on
      const rook = king && moved.find((m) => !m.king); // castling: the rook goes with him
      if (rook && faces.has(rook.man)) { const [x, y] = at(rook.sq); move.also = { el: rook.el, src: faces.get(rook.man), from: at(rook.was), x, y, man: rook.man }; }
      const sliding = () => mover && mover.el.isConnected && !mover.el.classList.contains('dragging') && mover.el.style.transform !== '';
      if (marked) board.land(...at(marked), { ...move, still: !forward, sliding: Boolean(sliding()) }); else board.clear();
      if (sliding()) { const wait = () => (sliding() ? requestAnimationFrame(wait) : board.hit()); requestAnimationFrame(wait); }
      again = marked ? { sq: marked, was: from, ...move } : null;
      muster();
      afterwards(attention);
      for (const c of clocks.values()) c.draw(); // the other clock starts now, not at the next look
    };
    /** Whether a move is complete: a square it ended on is lit, and nothing is in your hand. */
    const settled = (lit) => { const ends = new Set([...shifts.values()].map((m) => m.sq)); return ![...shifts.keys()].some((e) => e.classList.contains('dragging')) && [...lit].some((e) => ends.has(square(String(e.className))?.[0])); };
    /** What the player should notice besides the move: whose turn it is, short time, a king in check. */
    const attention = (afresh = false) => {
      const on = !isOver() && ['top', 'bottom'].find((w) => side(w).turn);
      board.turn(on || null, Boolean(on) && lowOn(on));
      const { san, white } = shownPly();
      const king = /[+#]/.test(san) && !live() ? square(String(host.querySelector(`.piece.${white ? 'b' : 'w'}k`)?.className))?.[0] : null;
      const by = king && look.board.fx?.check === 'beam' ? globalThis.RookBoards.checkers(...at(king).map(Math.floor), standing(), !host.classList.contains('flipped')) : null;
      board.check(king ? at(king) : null, san.includes('#'), afresh, by, { falls: san.includes('#') && king ? host.querySelector(`.piece.${white ? 'b' : 'w'}k`) : null });
    };
    /** The last move's squares light up with the piece instead of all at once: where it left first, then where it lands. A square you click lights at once. */
    const kindle = (marks) => {
      if (!boardMotion() || !onScreen || (!shifts.size && performance.now() - pressedAt < 90)) return;
      const stand = new Set(squares('.piece'));
      for (const e of marks) {
        const lands = stand.has(square(String(e.className))?.[0]);
        e.animate({ filter: ['opacity(0)', 'opacity(1)'] }, { duration: lands ? 220 : 180, delay: lands && shifts.size ? 90 : 0, easing: 'ease-out', fill: 'backwards' });
      }
    };
    /** With light by piece, the square of a piece you pick up is lit in that piece's colour, as its move will be. */
    const tint = (marks) => {
      if (look.board.fx?.tone !== 'piece') return;
      for (const e of marks) { const man = men.get(square(String(e.className))?.[0]); if (man) e.style.setProperty('--rk-tone', globalThis.RookBoards.TONES[man[1]]); }
    };
    const watch = new MutationObserver((list) => {
      let turned = false, picked = false;
      const lit = new Set();
      for (const m of list) {
        if (m.type === 'childList') { for (const e of m.addedNodes) if (e.classList?.contains('highlight')) lit.add(e); continue; }
        if (m.target === host) { turned = true; continue; }
        const now = m.target.className;
        if (typeof now === 'string' && /\bhighlight\b/.test(now) && square(now)?.[0] !== square(m.oldValue)?.[0]) lit.add(m.target);
        if (typeof now !== 'string' || !/\bpiece\b/.test(now)) continue;
        const [a, b] = [square(m.oldValue), square(now)], had = /\bdragging\b/.test(m.oldValue), has = /\bdragging\b/.test(now);
        if (has && !had && b) board.hold(...at(b[0]), { man: manOf(now), follows: true, el: m.target, src: faces.get(manOf(now)) }); else if (had && !has) board.drop();
        if (has !== had) picked = true;
        if (a && b && a[0] !== b[0]) shifts.set(m.target, { was: shifts.get(m.target)?.was ?? a[0], sq: b[0], king: /\b[wb]k\b/.test(now), man: manOf(now), el: m.target });
      }
      if (lit.size) { tint(lit); kindle(lit); }
      if (shifts.size) { clearTimeout(timer); if (settled(lit)) settle(); else timer = setTimeout(settle, 20); } // at once when the highlights came with it, as they do
      else if (picked) afterwards(muster); // no light on the place of a piece that's in your hand; that can wait until you see it there
      if (!shifts.size && turned) muster();
      if (!shifts.size && turned && marked) { board.land(...at(marked), { still: true, from: from && at(from), man: standing().get(at(marked).map(Math.floor).join()) }); attention(true); }
    });
    watch.observe(host, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
    muster();
    ink();
    if (squares('.highlight').length) settle();
    board.setVisible(onScreen);
    living = { board, host, watch, attention, redress, again: () => { if (again) board.land(...at(again.sq), { ...again, from: again.was && at(again.was) }); attention(true); } };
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

  let queued = false, listed = 0;
  // What Rook has something to do with. The rest of the page changes all the time (an engine's lines, a chat) and isn't looked through for it.
  const OURS = '.rk-board, .clock-component, .move-time-time, .main-line-ply, wc-chess-board, chess-board, #board.board';
  const ours = (list) => list.some((m) => [...m.addedNodes].some((e) => e.nodeType === 1 && (e.matches(OURS) || (e.firstElementChild && e.querySelector(OURS)))) || [...m.removedNodes].some((e) => e.nodeType === 1 && (e.matches(OURS) || (e.firstElementChild && e.querySelector(OURS)))));
  new MutationObserver((list) => {
    // Mutation callbacks run before paint, so a new clock is never seen undressed.
    if (!queued && ours(list)) { queued = true; queueMicrotask(() => { queued = false; scan(); const n = plies(); if (n !== listed) { listed = n; for (const c of clocks.values()) c.draw(); } }); }
  }).observe(document, { subtree: true, childList: true });

  every(250, () => { scan(); timeControl(); stopwatches(); for (const c of clocks.values()) if (!c.watch) c.draw(); });
  every(250, () => living?.attention());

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
    if (link && !/log(in|out)|register/.test(link.pathname)) heading = setTimeout(() => ipcRenderer.send('site:heading', link.href), 25);
  }, { passive: true, capture: true });
  addEventListener('pointerdown', (e) => { // you didn't wait for that: the time until you let go still counts
    const link = e.button === 0 && e.target.closest?.('a.sidebar-link[href]');
    if (link && !/log(in|out)|register/.test(link.pathname)) { clearTimeout(heading); ipcRenderer.send('site:heading', link.href); }
  }, { passive: true, capture: true });

  // ---------------------------------------------------------------- keys after a game

  // N: the new-game page. R: review this game. Only once a game is over, and never while you're typing. These
  // open Rook's own things; Rook never presses chess.com's buttons for you.
  let overAt = 0;
  every(200, () => { overAt = isOver() ? overAt || performance.now() : 0; });
  addEventListener('keydown', (e) => {
    const key = e.key.toLowerCase();
    if (!e.isTrusted || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !['n', 'r'].includes(key)) return;
    if (!overAt || performance.now() - overAt < 600 || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    ipcRenderer.send('site:after', key);
  }, true);

  // ---------------------------------------------------------------- the game on this page

  function side(where) {
    const rows = document.querySelectorAll(`.player-${where}, .player-row-${where}, .board-layout-${where}`), of = (sel) => { for (const r of rows) { const e = r.querySelector(sel); if (e) return e.textContent.trim(); } return ''; }; // only there, not in the whole page
    const colour = (where === 'top') === whiteBelow() ? 'black' : 'white';
    const row = document.querySelector(`#board-layout-player-${where}`);
    const watch = clocks.get(row);
    return {
      name: of('[data-test-element="user-tagline-username"], .cc-user-username-component'),
      rating: of('[class*="user-rating"], .rating-score-rating').replace(/\D/g, ''),
      time: text(`.clock-${where} [role="timer"], .clock-${where} .clock-time-monospace`) || of('.move-time-content') || (watch?.watch ? text('.rk-face', watch.face.root) : ''),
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
  every(400, () => ipcRenderer.send('site:game', report()));
}
