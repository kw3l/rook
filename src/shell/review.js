/* A finished game, reviewed: board, winning chances, and every move graded. Uses helpers from shell.js. */

const MARKS = { blunder: ['??', 'Blunder'], mistake: ['?', 'Mistake'], inaccuracy: ['?!', 'Inaccuracy'], good: ['', 'Good'], best: ['', 'Best move'] };

function openReview(url, from = null) {
  openPage('review', (root) => {
    const rv = { url, from, game: null, data: null, ply: 0, flipped: false, board: null, living: null, off: null, film: null };
    root.innerHTML = '<p class="loading">Opening the game…</p>';
    const keys = (e) => {
      if (!rv.data || e.target.closest?.('input, textarea')) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key.toLowerCase() === 'p') { e.preventDefault(); return playFilm(rv, root); }
      if (e.key === ' ') { e.preventDefault(); return $('[data-do=turning]', root).click(); }
      if (e.key.toLowerCase() === 'c') { rook.copyPgn(rv.url).then((ok) => ok && toast('PGN copied')); return; }
      const to = { ArrowLeft: rv.ply - 1, ArrowRight: rv.ply + 1, Home: 0, End: rv.data.moves.length }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      goPly(rv, root, to);
    };
    addEventListener('keydown', keys);
    startReviewPage(rv, root);
    return () => { removeEventListener('keydown', keys); rv.film?.end(); rv.off?.(); rv.living?.destroy(); rv.gone = true; };
  });
}

async function startReviewPage(rv, root) {
  let { game, review, busy } = await rook.review(rv.url).catch((err) => { root.innerHTML = `<p class="loading">${esc(cleanError(err))}</p>`; return {}; });
  if (rv.gone || busy === undefined) return;
  if (!game && rv.from === 'game') { // it ended a moment ago, so chess.com may still have to publish it
    root.innerHTML = '<p class="loading">Waiting for chess.com to publish this game…</p>';
    for (const s of [0, 3, 8, 20]) {
      await new Promise((r) => setTimeout(r, s * 1000));
      if (rv.gone) return;
      if (await rook.findGame(rv.url)) { ({ game, review, busy } = await rook.review(rv.url)); break; }
    }
    if (rv.gone) return;
    if (!game) { root.innerHTML = '<p class="loading">chess.com hasn’t published this game yet. You’ll find it in Stats later.</p>'; return; }
  }
  if (!game) { root.innerHTML = '<p class="loading">That game isn’t in your history yet.</p>'; return; }
  rv.game = game;
  rv.flipped = game.color === 'black';
  if (!review) {
    if (busy) rook.stopReview();
    root.innerHTML = `<div class="working"><p><b>${esc(game.opp.name)}</b>, ${esc(game.opening || 'your game')}</p><i class="meter"><i style="width:0"></i></i><p class="aside">Starting Stockfish…</p></div>`;
    const fill = $('.meter i', root), note = $('.aside', root);
    rv.off = rook.onReview((p) => {
      if (p.url !== rv.url) return;
      fill.style.width = `${p.done * 100}%`;
      note.textContent = p.stage === 'engine' ? 'Getting Stockfish. This happens once, about 80 MB.' : 'Going through the moves…';
    });
    try {
      if (busy) await new Promise((r) => setTimeout(r, 400));
      const r = await rook.startReview([rv.url]);
      if (rv.gone) return;
      if (r.stopped) { note.textContent = r.playing ? 'Stopped, because a live game is open. Come back when it’s finished.' : 'Stopped.'; return; }
    } catch (err) { if (!rv.gone) note.textContent = cleanError(err); return; }
    ({ review } = await rook.review(rv.url));
    if (rv.gone || !review) return;
  }
  rv.data = review;
  drawReview(rv, root);
}

function drawReview(rv, root) {
  const { game: g, data: r } = rv;
  const me = r[g.color], them = r[g.color === 'white' ? 'black' : 'white'];
  const row = (label, k) => `<tr><td>${me[k]}</td><th>${label}</th><td>${them[k]}</td></tr>`;
  root.innerHTML = `
    <div class="rv-board"><div class="evalbar"><i></i><b></b></div><div class="bd"><div class="men"></div><svg class="arrow" viewBox="0 0 8 8"></svg></div></div>
    <div class="rv-side">
      <header class="page-head"><h1>${g.result === 'win' ? 'Won' : g.result === 'draw' ? 'Drew' : 'Lost'} against ${esc(g.opp.name)}</h1><button class="op" data-do="close" title="Close" aria-label="Close">${icons.x}</button></header>
      <p class="aside">${[esc(g.opening || ''), g.timeControl && formatTc(g.timeControl), new Date(g.end * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' · ')}</p>
      <table class="versus"><thead><tr><td>You</td><th></th><td>${esc(g.opp.name)}</td></tr></thead><tbody>
        <tr class="big"><td>${me.accuracy?.toFixed(1) ?? '–'}</td><th>Accuracy</th><td>${them.accuracy?.toFixed(1) ?? '–'}</td></tr>
        ${row('Best moves', 'best')}${row('Inaccuracies', 'inaccuracy')}${row('Mistakes', 'mistake')}${row('Blunders', 'blunder')}</tbody></table>
      <div class="chance"><svg viewBox="0 0 ${Math.max(1, r.moves.length)} 100" preserveAspectRatio="none"><path/><line y1="50" y2="50" x1="0" x2="${r.moves.length}"/></svg><i class="now"></i></div>
      <div class="say"></div>
      <div class="moves" tabindex="-1"></div>
      <div class="rv-keys">
        <button class="op" data-do="first" title="Start (Home)" aria-label="Start">${icons['skip-back']}</button><button class="op" data-do="prev" title="Back (←)" aria-label="Back">${icons['caret-left']}</button>
        <button class="op" data-do="next" title="Next (→)" aria-label="Next">${icons['caret-right']}</button><button class="op" data-do="last" title="End (End)" aria-label="End">${icons['skip-forward']}</button>
        <button class="op" data-do="flip" title="Turn the board" aria-label="Turn the board">${icons['arrows-down-up']}</button>
        <button class="key sm" data-do="film" title="Watch the game as a film (P)">Film</button><button class="key sm" data-do="turning" title="Your next mistake (Space)">Next mistake</button><button class="key sm" data-do="site">Open on chess.com</button>
      </div>
    </div>`;

  const chances = g.color === 'white' ? r.chances : r.chances.map((c) => 100 - c);
  $('.chance path', root).setAttribute('d', `M0 100${chances.map((c, i) => `L${i} ${(100 - c).toFixed(1)}`).join('')}L${chances.length - 1} 100z`);
  $('.chance', root).insertAdjacentHTML('beforeend', r.moves.map((m, i) => (['blunder', 'mistake'].includes(m.mark) ? `<u class="${m.mark}" style="left:${((i + 1) / r.moves.length) * 100}%;top:${100 - chances[i + 1]}%"></u>` : '')).join(''));
  const list = $('.moves', root);
  const off = blackFirst(r);
  list.innerHTML = (off ? '<span class="no">1</span><span></span>' : '') + r.moves.map((m, i) => `${(i + off) % 2 ? '' : `<span class="no">${(i + off) / 2 + 1}</span>`}<button data-ply="${i + 1}" class="${m.mark}">${esc(m.san)}${MARKS[m.mark][0] ? `<em>${MARKS[m.mark][0]}</em>` : ''}</button>`).join('');

  const bd = $('.bd', root);
  let worn = null, set = state.settings.pieces;
  /** The board as it's chosen now. Also called when you change the theme with the review open. */
  const dress = () => {
    if (!bd.isConnected || rv.film) return; // the film dresses itself, and calls this when it ends
    const look = boardLook(), motion = motionOn(), now = JSON.stringify([look, motion, state.settings.pieces]);
    if (now === worn) return;
    worn = now;
    inkOn(bd);
    bd.style.setProperty('--mark', look.fx.color || look.light); // the last move in the board's own light, as on chess.com
    bd.style.background = `repeating-conic-gradient(${look.c[1]} 0 25%, ${look.c[0]} 0 50%) 0 0 / 25% 25%`;
    const first = !rv.living;
    if (first) rv.living = RookBoards.mount(bd, 'flat', { motion, look }); else { rv.living.setMotion(motion); rv.living.setLook(look); }
    if (set !== state.settings.pieces) { set = state.settings.pieces; for (const el of $('.men', root).children) el.src = pieceImg((el.dataset.p === el.dataset.p.toUpperCase() ? 'w' : 'b') + el.dataset.p.toLowerCase()); }
  };
  rv.dress = state.dress = dress;
  dress();

  const slip = (m, k) => ['blunder', 'mistake'].includes(m.mark) && ((k + off) % 2 === 0) === (g.color === 'white'); // yours
  root.onclick = (e) => {
    if (rv.film) return rv.film.leave();
    const b = e.target.closest('[data-ply], [data-do]');
    if (!b) return;
    if (b.dataset.ply) return goPly(rv, root, Number(b.dataset.ply));
    const turning = () => { const i = r.moves.findIndex((m, k) => k >= rv.ply && slip(m, k)); return i < 0 ? rv.ply : i + 1; };
    const act = { first: () => goPly(rv, root, 0), prev: () => goPly(rv, root, rv.ply - 1), next: () => goPly(rv, root, rv.ply + 1), last: () => goPly(rv, root, r.moves.length),
      turning: () => { const to = turning(); if (to === rv.ply) toast('No more mistakes of yours after this move'); else goPly(rv, root, to); },
      film: () => playFilm(rv, root), flip: () => { rv.flipped = !rv.flipped; goPly(rv, root, rv.ply); }, site: () => { closePage(); rook.go(g.url); }, close: () => (rv.from === 'insights' ? openInsights() : closePage()) };
    act[b.dataset.do]();
  };
  $('.chance', root).onpointerdown = (e) => {
    if (rv.film) return; const box = e.currentTarget.getBoundingClientRect(); goPly(rv, root, Math.round(((e.clientX - box.left) / box.width) * r.moves.length)); };
  const first = rv.from === 'game' ? r.moves.findIndex(slip) + 1 : 0; // straight from a game: your first serious mistake
  goPly(rv, root, first);
}

/** 1 when the game was set up with Black to move. */
const blackFirst = (r) => Number(r.start.split(' ')[1] === 'b');

/** FEN -> Map(square index from a8 -> piece letter) */
function menOf(fen) {
  const out = new Map();
  let i = 0;
  for (const c of fen.split(' ')[0]) { if (c === '/') continue; if (/\d/.test(c)) i += Number(c); else out.set(i++, c); }
  return out;
}

const SLIDE = 150; // ms until a piece is there, as in pages.css
function goPly(rv, root, to) {
  const { data: r, game: g } = rv;
  const step = Math.max(0, Math.min(r.moves.length, to));
  const forward = step === rv.ply + 1;
  rv.ply = step;
  const m = r.moves[step - 1];
  const fen = m ? m.fen : r.start;
  const place = (sq) => { const s = rv.flipped ? 63 - sq : sq; return [s % 8, Math.floor(s / 8)]; };
  const index = (name) => (8 - Number(name[1])) * 8 + name.charCodeAt(0) - 97;

  // Keep each piece's element where it can be kept, so a move slides.
  const men = $('.men', root);
  const want = menOf(fen);
  for (const el of men.querySelectorAll('.gone')) el.remove();
  const have = [...men.children];
  const free = [];
  for (const el of have) { if (want.get(Number(el.dataset.sq)) === el.dataset.p) want.delete(Number(el.dataset.sq)); else free.push(el); }
  const set = state.settings.pieces === 'site' ? 'neo' : state.settings.pieces;
  for (const [sq, p] of want) {
    let el = free.find((f) => f.dataset.p === p);
    if (el) free.splice(free.indexOf(el), 1);
    else {
      el = document.createElement('img');
      el.alt = '';
      el.draggable = false;
      el.dataset.p = p;
      el.src = `https://images.chesscomfiles.com/chess-themes/pieces/${set}/150/${p === p.toUpperCase() ? 'w' : 'b'}${p.toLowerCase()}.png`;
      men.append(el);
    }
    el.dataset.sq = sq;
  }
  const taking = forward && m?.san.includes('x') && motionOn(); // a captured piece stays until the other one is there, as on chess.com
  for (const el of free) { if (taking) el.className = 'gone'; else el.remove(); }
  men.classList.toggle('slide', motionOn());
  for (const el of men.children) { const [x, y] = place(Number(el.dataset.sq)); el.style.transform = `translate(${x * 100}%, ${y * 100}%)`; }

  const men8 = new Map([...menOf(fen)].map(([sq, p]) => [String(place(sq)), (p === p.toUpperCase() ? 'w' : 'b') + p.toLowerCase()])); // by place on the screen
  rv.living?.men([...men8].map(([at, man]) => { const [x, y] = at.split(',').map(Number); return { man, src: `https://images.chesscomfiles.com/chess-themes/pieces/${set}/150/${man}.png`, x: x + .5, y: y + .5 }; }));
  for (const old of root.querySelectorAll('.sq')) old.remove();
  if (m) {
    for (const s of [m.uci.slice(0, 2), m.uci.slice(2, 4)]) {
      const [x, y] = place(index(s));
      const q = document.createElement('i');
      q.className = `sq ${m.mark}${motionOn() ? ' lit' : ''}`;
      q.style.cssText = `left:${x * 12.5}%;top:${y * 12.5}%`;
      men.before(q);
    }
    const [x, y] = place(index(m.uci.slice(2, 4)));
    const [fx, fy] = place(index(m.uci.slice(0, 2)));
    const look = boardLook();
    const before = menOf(r.moves[step - 2]?.fen ?? r.start), to = index(m.uci.slice(2, 4)), gone = m.san.includes('x') ? before.get(to) ?? (m.fen.split(' ')[1] === 'w' ? 'P' : 'p') : null; // a pawn that passed by stood beside it
    const face = (p) => `https://images.chesscomfiles.com/chess-themes/pieces/${set}/150/${p === p.toUpperCase() ? 'w' : 'b'}${p.toLowerCase()}.png`;
    const at = (sq) => [...men.children].find((e) => e.className !== 'gone' && Number(e.dataset.sq) === sq), side = m.san.startsWith('O-O') && (m.san.startsWith('O-O-O') ? [to - 2, to + 1] : [to + 1, to - 1]), rook = side && at(side[1]); // the rook that castles with him: from, to
    const mid = (sq) => place(sq).map((v) => v + 0.5), also = rook ? { el: rook, src: rook.src, from: mid(side[0]), x: mid(side[1])[0], y: mid(side[1])[1], man: `${rook.dataset.p === 'R' ? 'w' : 'b'}r` } : null;
    rv.living?.land(x + 0.5, y + 0.5, { also, becomes: m.uci.length > 4 ? face(menOf(m.fen).get(to)) : null, still: !forward, from: [fx + 0.5, fy + 0.5], took: gone && { src: face(gone), at: before.get(to) ? null : [x + 0.5, fy + 0.5] }, src: face(before.get(index(m.uci.slice(0, 2))) ?? 'P'), sliding: motionOn(), el: at(to),
      man: men8.get(`${x},${y}`), reach: look.fx.reach === 'dots' ? RookBoards.sees(men8.get(`${x},${y}`), x, y, men8, !rv.flipped) : null });
    clearTimeout(rv.arrives); rv.arrives = setTimeout(() => { for (const el of men.querySelectorAll('.gone')) el.remove(); rv.living?.hit(); }, SLIDE);
  } else rv.living?.clear();
  const king = m && /[+#]/.test(m.san) && [...menOf(m.fen)].find(([, p]) => p === (m.fen.split(' ')[1] === 'w' ? 'K' : 'k'));
  rv.living?.check(king ? place(king[0]).map((v) => v + 0.5) : null, Boolean(m?.san.includes('#')), false, king ? RookBoards.checkers(...place(king[0]), men8, !rv.flipped) : null, { falls: king ? [...men.children].find((e) => e.className !== 'gone' && Number(e.dataset.sq) === king[0]) : null });
  // After a slip, show what was better.
  const slip = m && ['blunder', 'mistake', 'inaccuracy'].includes(m.mark) && m.bestUci;
  $('.arrow', root).innerHTML = slip ? arrow(place(index(m.bestUci.slice(0, 2))), place(index(m.bestUci.slice(2, 4)))) : '';

  const white = r.chances[step];
  const bar = $('.evalbar', root);
  bar.classList.toggle('flip', rv.flipped);
  $('i', bar).style.height = `${white}%`;
  bar.classList.toggle('behind', white < 50);
  $('b', bar).textContent = m ? evalText(m) : '';
  $('.chance .now', root).style.left = `${(step / Math.max(1, r.moves.length)) * 100}%`;
  $('.say', root).innerHTML = saying(m, step + blackFirst(r), g);
  for (const b of root.querySelectorAll('.moves [aria-current]')) b.removeAttribute('aria-current');
  const on = root.querySelector(`[data-ply="${step}"]`);
  on?.setAttribute('aria-current', 'true');
  const list = $('.moves', root);
  if (on) list.scrollTop = on.offsetTop - list.clientHeight / 2; else list.scrollTop = 0;
}

/** From White's side, as chess players write it: +1.8, −0.4, +M3. */
function evalText(m) {
  const v = m.mate ?? Math.round(m.cp / 10) / 10;
  const sign = v > 0 ? '+' : v < 0 ? '−' : '';
  return sign + (m.mate === null ? Math.abs(v).toFixed(1) : Math.abs(v) < 1 ? '#' : `M${Math.abs(v)}`);
}

function saying(m, step, g) {
  if (!m) return '<p>Step through with the arrow keys, or jump straight to the next mistake.</p>';
  const mine = (step % 2 === 1) === (g.color === 'white');
  const who = mine ? 'You' : esc(g.opp.name);
  const [, name] = MARKS[m.mark];
  const lead = `<b class="${m.mark}">${name}</b> ${Math.ceil(step / 2)}${step % 2 ? '.' : '…'} ${esc(m.san)}`;
  const clock = m.clock ? `<span>${esc(m.clock.replace(/^0:0?/, '').replace(/\.\d+$/, ''))} left</span>` : '';
  if (['best', 'good'].includes(m.mark)) return `<p>${lead}${clock}</p>`;
  return `<p>${lead}${clock}</p><p>${mine ? 'Your' : `${who}’s`} winning chances fell by ${Math.round(m.lost)} points.${m.bestLine.length ? ` Better was <b>${esc(m.bestLine[0])}</b>${m.bestLine.length > 1 ? `, then ${esc(m.bestLine.slice(1, 5).join(' '))}` : ''}.` : ''}</p>`;
}

function arrow([x1, y1], [x2, y2]) {
  const a = Math.atan2(y2 - y1, x2 - x1), sx = x1 + 0.5 + Math.cos(a) * 0.3, sy = y1 + 0.5 + Math.sin(a) * 0.3, ex = x2 + 0.5, ey = y2 + 0.5;
  const bx = ex - Math.cos(a) * 0.38, by2 = ey - Math.sin(a) * 0.38, nx = -Math.sin(a), ny = Math.cos(a);
  return `<path d="M${sx} ${sy}L${bx} ${by2}"/><polygon points="${ex},${ey} ${bx + nx * 0.24},${by2 + ny * 0.24} ${bx - nx * 0.24},${by2 - ny * 0.24}"/>`;
}

// ---------------------------------------------------------------- the game as a film

// It plays on this very board, with the lights down and a camera that leans over it (reel.js). Whoever wants to can have it in a 3D scene
// that looks like this board from above, in the room of the theme (stage.js, rooms.js).
const MARKED = { blunder: { sign: '??', color: '#d8432f' }, mistake: { sign: '?', color: '#e8833a' } };
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Every move as a film needs it: squares as [column, row] from the top left, and what else changes on the board. */
function script(rv) {
  const { data: r } = rv, at = (sq) => { const s = rv.flipped ? 63 - sq : sq; return [s % 8, Math.floor(s / 8)]; }, index = (n) => (8 - Number(n[1])) * 8 + n.charCodeAt(0) - 97;
  const man = (p) => (p === p.toUpperCase() ? 'w' : 'b') + p.toLowerCase(), place = (fen) => new Map([...menOf(fen)].map(([sq, p]) => [String(at(sq)), man(p)]));
  const mine = (i) => ((i + blackFirst(r)) % 2 === 0) === (rv.game.color === 'white');
  return r.moves.map((m, i) => {
    const was = menOf(r.moves[i - 1]?.fen ?? r.start), is = menOf(m.fen), a = index(m.uci.slice(0, 2)), b = index(m.uci.slice(2, 4)), who = man(was.get(a) ?? is.get(b)), men = place(m.fen);
    const gone = m.san.includes('x') ? (was.has(b) ? b : Math.floor(a / 8) * 8 + (b % 8)) : null; // a pawn that passed by stood beside it
    const rook = m.san.startsWith('O-O') ? [...is].find(([sq, p]) => p.toLowerCase() === 'r' && !was.has(sq) && sq !== b)?.[0] : null, corner = rook == null ? null : Math.floor(b / 8) * 8 + (b % 8 > 3 ? 7 : 0);
    const king = /[+#]/.test(m.san) ? at([...is].find(([, p]) => p === (m.fen.split(' ')[1] === 'w' ? 'K' : 'k'))[0]) : null;
    const rows = new Float32Array(8), to = at(b);
    for (const [x, y] of RookBoards.sees(men.get(String(to)), ...to, men, !rv.flipped)) rows[y] += 2 ** x;
    return { n: i, from: at(a), to, man: who, becomes: man(is.get(b)), took: gone === null ? null : { at: at(gone), worth: WORTH[was.get(gone)?.toLowerCase()] ?? 1 }, also: rook == null ? null : { from: at(corner), to: at(rook) },
      check: king, by: king ? RookBoards.checkers(...king, men, !rv.flipped) : [], mate: m.san.includes('#'), reach: rows, slip: Boolean(MARKED[m.mark]),
      badge: MARKED[m.mark] ?? (m.mark === 'best' && mine(i) && (m.san.includes('x') || king) ? { sign: 'star' } : null) };
  });
}

/** A theme's room for the stage: its board, and the colour in which things happen there. */
function roomOf(id = state.settings.theme) {
  const yours = id === state.settings.theme, t = state.themes.find((x) => x.id === id), look = yours ? boardLook() : boardLook(t.board, t.look, id), fx = yours ? fxNow() : t.fx;
  return { id: state.settings.mine.find((m) => m.id === id)?.base ?? id, board: { id: yours ? state.settings.board : t.board, c: look.c, light: look.light, own: look.own }, tone: fx.tone === 'piece' ? 'piece' : (fx.color ?? null) };
}
/** From the room you're in through all the others; the last one is black, for the mate. */
const TOUR = ['carbon', 'midnight', 'sakura', 'aurora', 'ember', 'glacier', 'royal', 'dusk', 'forest', 'neon', 'garnet', 'oled', 'noir'];
const roomsFrom = (now) => { const i = TOUR.indexOf(now), round = [...TOUR.slice(i + 1), ...TOUR.slice(0, Math.max(0, i))]; return round.filter((id) => id !== 'noir').concat(now === 'noir' ? [] : 'noir'); };
const TURNS = [2, 4, 6, 8, 11, 14, 18, 20, 22, 25, 28, 30]; // the moves of the opera game that lead into the next room

/** A film to look at when there is no review yet: Morphy at the opera, Paris 1858 (opera.js). In 3D it goes through every room. */
function openSample() {
  openPage('review', (root) => {
    const rv = { url: null, from: null, game: OPERA.game, data: OPERA.data, ply: 0, flipped: false, board: null, living: null, off: null, film: null };
    drawReview(rv, root);
    playFilm(rv, root, () => closePage(), true);
    return () => { rv.film?.end(); rv.living?.destroy(); };
  });
}

/** A film is lit like Cinema, in your own colour if you chose one. The camera is the film's. */
const filmFx = (fx) => ({ ...state.looks.effects.sets.find((s) => s.id === 'cinema').fx, ...(fx.color && { tone: fx.tone, color: fx.color }), lightAmt: 1.2, captureAmt: 1.15, fly: 'glide', flyAmt: 1, speed: 1, camera: 'off', turn: 'off', move: fx.move, surface: fx.surface });
/** The smoke of a film on the board: grey, with a breath of the board's own light. */
function moodOf({ light }) {
  const c = [1, 3, 5].map((i) => parseInt(light.slice(i, i + 2), 16) / 255), top = Math.max(...c, .01), grey = c.reduce((a, v) => a + v, 0) / 3 / top;
  const tint = c.map((v) => .22 * v / top / Math.max(.35, grey) + .78);
  return { dark: tint.map((v, i) => [.022, .022, .028][i] * v), pale: tint.map((v, i) => [.225, .224, .252][i] * v) };
}

async function playFilm(rv, root, done = null, tour = false) {
  const { data: r } = rv, flat = state.settings.film !== 'rooms';
  if (rv.film || !r.moves.length) return;
  if (rv.ply >= r.moves.length) goPly(rv, root, 0);
  const canvas = document.createElement('canvas'), card = document.createElement('p'), moves = script(rv), calm = !motionOn(), first = roomOf();
  canvas.className = 'film-stage';
  card.className = 'film-line';
  let stage = null, held = false, over = false, leaving = false, lastClose = -9;
  const rooms = roomsFrom(first.id), others = rooms.map((id) => () => (id === first.id ? first : roomOf(id)));
  if (tour) TURNS.slice(-rooms.length).forEach((n, i) => { moves[n].room = others[i + Math.max(0, rooms.length - TURNS.length)](); });
  let at = -1; const round = [...others, () => first], another = async () => { if (!stage) return; at = (at + 1) % round.length; const next = round[at](); await stage.prepare(next).catch(() => {}); if (!over) stage.enter(next); };
  const keys = (e) => { // before the review's own keys, and before Esc closes the page
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === ' ') rv.film.hold(); else if (e.key.toLowerCase() === 'r' && !flat) another(); else if (e.key === 'Escape' || e.key.toLowerCase() === 'p') leave(); else if (/^(Arrow|Home|End)/.test(e.key)) { end(); return; } else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  const end = () => {
    if (over) return;
    over = true;
    removeEventListener('keydown', keys, true);
    rv.film = null;
    stage?.destroy();
    canvas.remove(); card.remove();
    root.classList.remove('film', 'flat', 'dark');
    rv.living?.setVisible(true);
    rv.dress?.();
    done?.();
  };
  /** The lights come back on, and the board goes back to its place. */
  const leave = () => {
    if (!flat || !stage || leaving) return end();
    leaving = true; card.innerHTML = '';
    if (held) rv.film.hold();
    stage.close(); setTimeout(end, 1700);
  };
  rv.film = { end, leave, hold: () => { held = !held; card.classList.toggle('held', held); stage?.pause(held); }, get stage() { return stage; } };
  addEventListener('keydown', keys, true);
  root.classList.add('film'); root.classList.toggle('flat', flat);
  if (flat) document.body.append(card); else root.append(canvas, card);
  rv.living?.setVisible(false);
  const slow = setTimeout(() => { if (!flat) card.innerHTML = '<em>Setting the stage…</em>'; }, 600); // only the first time takes this long
  try {
    const set = state.settings.pieces === 'site' ? 'neo' : state.settings.pieces, face = (m) => `https://images.chesscomfiles.com/chess-themes/pieces/${set}/300/${m}.png`;
    const men = new Map([...menOf(r.moves[rv.ply - 1]?.fen ?? r.start)].map(([sq, p]) => { const s = rv.flipped ? 63 - sq : sq; return [`${s % 8},${Math.floor(s / 8)}`, (p === p.toUpperCase() ? 'w' : 'b') + p.toLowerCase()]; }));
    if (over) return;
    const filmed = () => { const look = boardLook(), fx = look.fx; return { id: 'flat', look: { ...look, fx: filmFx(fx) } }; };
    const made = flat ? await (await import('./reel.js')).openReel(document.body, { onclick: leave, script: moves.slice(rv.ply), before: moves[rv.ply - 1], home: $('.bd', root).getBoundingClientRect(), men, calm, face, tones: RookBoards.TONES, board: filmed(), ink: RookBoards.inkOf(boardLook().c[1], pieceImg('bk')), mood: moodOf(boardLook()) })
      : await (await import('./stage.js')).openStage(canvas, { men, calm, tones: RookBoards.TONES, room: first, surface: RookBoards.surface, face });
    if (over) return made.destroy();
    if (tour && !flat) await Promise.all(moves.map((m) => m.room && made.prepare(m.room).catch(() => {})));
    if (over) return made.destroy();
    stage = made; card.innerHTML = flat ? '' : '<em>R for another room, Space to pause</em>'; root.classList.add('dark');
  } catch (err) { console.error(err); end(); return toast('The film can’t play on this PC'); } finally { clearTimeout(slow); }

  if (flat) return stage.run({ onmove: (m) => goPly(rv, root, m.n + 1), done: () => leaving || leave() });

  /** A close-up before a move that decides something, but not one after another. */
  const deserves = (m) => !calm && m.n - lastClose >= 5 && (m.mate || (m.took && m.took.worth >= 5 && !'kp'.includes(m.man[1])) || (m.check && 'qr'.includes(m.man[1])) || (m.took && m.check));
  const step = () => {
    if (over || leaving) return;
    if (rv.ply >= moves.length) { stage.overview(); if (flat) return stage.later(calm ? .8 : 2.2, () => leaving || leave()); stage.later(calm ? .8 : 1.6, stage.close); return stage.later(calm ? 1.2 : 2.4, end); }
    const m = moves[rv.ply], close = !flat && deserves(m) ? (m.mate ? 1.55 : 1.25) : 0;
    const go = () => {
      const x = r.moves[m.n], no = Math.floor((m.n + blackFirst(r)) / 2) + 1, white = (m.n + blackFirst(r)) % 2 === 0;
      const turns = m.check && !moves[m.n + 1]?.mate, hold = flat ? (m.mate ? 9 : m.check ? 1.15 : m.took ? .92 : m.slip ? .75 : m.n < 8 ? .30 : .52) : m.mate ? 9 : turns ? 2.05 : m.took ? 1.05 : m.slip ? 1.35 : m.n < 8 ? .42 : .62;
      const long = stage.play(m, { hold, turns }) ?? 0;
      goPly(rv, root, m.n + 1);
      if (!flat) card.innerHTML = `<b>${no}${white ? '.' : '…'} ${esc(x.san)}</b>${m.slip ? `<span class="${x.mark}">${MARKS[x.mark][1]}</span>` : ''}`;
      if (m.mate) stage.later(long + .1, () => stage.finale(m, () => leaving || leave())); else stage.later(long + hold, step);
    };
    if (close) { lastClose = m.n; card.innerHTML = ''; stage.closeUp(m, close); stage.later(close + .12, go); } else go();
  };
  stage.begin();
  stage.later(calm ? .5 : flat ? 1.5 : 1.7, step);
}
