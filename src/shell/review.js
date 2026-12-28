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
      <p class="aside">${esc(g.opening || '')}${g.opening ? ' · ' : ''}${formatTc(g.timeControl)} · ${new Date(g.end * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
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
  const look = boardLook();
  const still = boardLook().c;
  bd.style.background = `repeating-conic-gradient(${still[1]} 0 25%, ${still[0]} 0 50%) 0 0 / 25% 25%`;
  rv.living = RookBoards.mount(bd, shaderOf(state.settings.board), { motion: motionOn(), look });

  const slip = (m, k) => ['blunder', 'mistake'].includes(m.mark) && ((k + off) % 2 === 0) === (g.color === 'white'); // yours
  root.onclick = (e) => {
    if (rv.film) return rv.film.end();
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
function goPly(rv, root, to, slide = SLIDE) {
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
  for (const old of root.querySelectorAll('.sq')) old.remove();
  if (m) {
    for (const s of [m.uci.slice(0, 2), m.uci.slice(2, 4)]) {
      const [x, y] = place(index(s));
      const q = document.createElement('i');
      q.className = `sq ${m.mark}`;
      q.style.cssText = `left:${x * 12.5}%;top:${y * 12.5}%`;
      men.before(q);
    }
    const [x, y] = place(index(m.uci.slice(2, 4)));
    const [fx, fy] = place(index(m.uci.slice(0, 2)));
    const look = boardLook();
    const before = menOf(r.moves[step - 2]?.fen ?? r.start), to = index(m.uci.slice(2, 4)), gone = m.san.includes('x') ? before.get(to) ?? (m.fen.split(' ')[1] === 'w' ? 'P' : 'p') : null; // a pawn that passed by stood beside it
    const face = (p) => `https://images.chesscomfiles.com/chess-themes/pieces/${set}/150/${p === p.toUpperCase() ? 'w' : 'b'}${p.toLowerCase()}.png`;
    rv.living?.land(x + 0.5, y + 0.5, { still: !forward, from: [fx + 0.5, fy + 0.5], took: gone && { src: face(gone) }, src: face(before.get(index(m.uci.slice(0, 2))) ?? 'P'), sliding: motionOn(),
      man: men8.get(`${x},${y}`), reach: look.fx.reach === 'dots' ? RookBoards.sees(men8.get(`${x},${y}`), x, y, men8, !rv.flipped) : null });
    clearTimeout(rv.arrives); rv.arrives = setTimeout(() => { for (const el of men.querySelectorAll('.gone')) el.remove(); rv.living?.hit(); }, slide);
  } else rv.living?.clear();
  const king = m && /[+#]/.test(m.san) && [...menOf(m.fen)].find(([, p]) => p === (m.fen.split(' ')[1] === 'w' ? 'K' : 'k'));
  rv.living?.check(king ? place(king[0]).map((v) => v + 0.5) : null, Boolean(m?.san.includes('#')), false, king ? RookBoards.checkers(...place(king[0]), men8, !rv.flipped) : null);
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

// The board here is Rook's own, so unlike chess.com's it may move: a camera follows the game, leans, and is pushed a
// little by what lands. Each move's length depends on what happens in it. With reduced motion the camera stays still.
const FLIGHT = 340; // ms a piece is in the air
function playFilm(rv, root) {
  const { data: r } = rv, bd = $('.bd', root), men = $('.men', root), moving = motionOn();
  if (rv.film || !r.moves.length) return;
  if (rv.ply >= r.moves.length) goPly(rv, root, 0);
  root.classList.add('film');
  const card = document.createElement('p');
  card.className = 'film-line';
  root.append(card);
  // where the camera is, where it goes, and how fast: x and y in squares from the middle, zoom, lean in degrees
  const REST = { x: 0, y: 0, z: 1, a: 0 }, cam = { ...REST }, want = { ...REST }, pace = { x: 0, y: 0, z: 0, a: 0 };
  let raf = 0, timer = 0, then = performance.now(), held = false, next = 0, over = false, shown = null;
  const look = (now) => {
    const dt = Math.min(.04, (now - then) / 1000);
    then = now;
    for (const k in cam) { pace[k] += ((want[k] - cam[k]) * 16 - pace[k] * 7.6) * dt; cam[k] += pace[k] * dt; }
    const s = 12.5; // a square, in % of the board
    bd.style.transform = `scale(${cam.z.toFixed(4)}) rotate(${cam.a.toFixed(3)}deg) translate(${(-cam.x * s).toFixed(3)}%, ${(-cam.y * s).toFixed(3)}%)`;
    raf = requestAnimationFrame(look);
  };
  /** Where to look for a move that lands on x, y (in squares from the middle), and how close. */
  const aim = (x, y, z, i) => { const room = (z - 1) * 3.2 + .35; Object.assign(want, { x: Math.max(-room, Math.min(room, x)), y: Math.max(-room, Math.min(room, y)), z, a: [-3.4, 2.6, -1.8, 3.6, -2.6, 1.6][i % 6] * (.55 + (z - 1) * 1.3) }); };
  const step = () => {
    if (held) return;
    if (rv.ply >= r.moves.length) { over = true; Object.assign(want, REST); timer = setTimeout(end, moving ? 1700 : 600); return; }
    const i = rv.ply, m = r.moves[i], place = (n) => { const c = n.charCodeAt(0) - 97, w = 8 - Number(n[1]); return rv.flipped ? [7 - c, 7 - w] : [c, w]; };
    const [fx, fy] = place(m.uci.slice(0, 2)), [x, y] = place(m.uci.slice(2, 4));
    const mate = m.san.includes('#'), check = m.san.includes('+'), takes = m.san.includes('x'), big = ['blunder', 'mistake'].includes(m.mark);
    const close = mate ? 1.62 : check ? 1.42 : takes ? 1.32 : big ? 1.28 : 1.12;
    if (moving) aim(x - 3.5, y - 3.5, close, i);
    goPly(rv, root, i + 1, moving ? FLIGHT : 0);
    const el = [...men.children].find((e) => !e.classList.contains('gone') && Number(e.dataset.sq) === (rv.flipped ? 63 - (y * 8 + x) : y * 8 + x));
    if (moving && el) {
      const at = (a, b, more = '') => `translate(${a * 100}%, ${b * 100}%)${more}`, lean = Math.max(-1, Math.min(1, x - fx || (y - fy) * .5)) * 9;
      el.classList.add('flying');
      const fly = el.animate([{ transform: at(fx, fy), easing: 'cubic-bezier(.3,0,.6,1)' }, { transform: at(fx + (x - fx) * .55, fy + (y - fy) * .55, ` scale(1.26) rotate(${lean}deg)`), offset: .5, easing: 'cubic-bezier(.5,0,.8,.6)' }, { transform: at(x, y) }], { duration: FLIGHT });
      shown = fly;
      fly.onfinish = fly.oncancel = () => { el.classList.remove('flying'); if (!over && fly.playState === 'finished') { pace.z -= takes || check || mate ? .85 : .32; pace.a += (i % 2 ? 1 : -1) * (takes || check ? 9 : 3); } };
    }
    const no = Math.floor((i + blackFirst(r)) / 2) + 1, white = (i + blackFirst(r)) % 2 === 0;
    card.innerHTML = `<b>${no}${white ? '.' : '…'} ${esc(m.san)}</b>${big ? `<span class="${m.mark}">${MARKS[m.mark][1]}</span>` : ''}`;
    next = mate ? 4200 : check ? 1750 : big ? 1650 : takes ? 1400 : i < 8 ? 720 : 1050;
    timer = setTimeout(step, next);
  };
  const keys = (e) => { // before the review's own keys, and before Esc closes the page
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === ' ') rv.film.hold(); else if (e.key === 'Escape' || e.key.toLowerCase() === 'p') end(); else if (/^(Arrow|Home|End)/.test(e.key)) { end(); return; } else return;
    e.preventDefault(); e.stopImmediatePropagation();
  };
  const end = () => {
    if (!rv.film) return;
    removeEventListener('keydown', keys, true);
    rv.film = null; over = true;
    clearTimeout(timer); cancelAnimationFrame(raf); shown?.cancel();
    card.remove();
    root.classList.remove('film', 'held');
    bd.style.transform = '';
  };
  rv.film = { end, hold: () => { held = !held; root.classList.toggle('held', held); clearTimeout(timer); if (!held) timer = setTimeout(step, 250); } };
  addEventListener('keydown', keys, true);
  if (moving) raf = requestAnimationFrame(look);
  timer = setTimeout(step, 900);
}
