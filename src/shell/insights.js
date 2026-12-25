/* All stats: two years of games, cut every way that says something about how you play. The side panel stays
   the quick look; this is the long one. Uses helpers from shell.js. */

const insights = { user: null, games: null, reviews: {}, at: 0, timeClass: null, days: 365, colour: 'both' };
const PERIODS = [[30, '30 days'], [90, '90 days'], [365, 'Year'], [0, 'All']];
const TC_NAMES = { rapid: 'Rapid', blitz: 'Blitz', bullet: 'Bullet', daily: 'Daily' };

const pts = (g) => (g.result === 'win' ? 1 : g.result === 'draw' ? 0.5 : 0);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const scoreOf = (gs) => (gs.length ? avg(gs.map(pts)) * 100 : null);
const pc = (v) => (v === null ? '–' : `${Math.round(v)}%`);
const num = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const expected = (g) => 1 / (1 + 10 ** ((g.opp.rating - g.rating) / 400));
const by = (gs, key) => { const m = new Map(); for (const g of gs) { const k = key(g); if (k !== null && k !== undefined) m.set(k, [...(m.get(k) ?? []), g]); } return m; };

function openInsights() {
  if (state.panel) togglePanel(state.panel);
  openPage('insights', (root) => {
    const user = (state.settings.username || '').trim();
    if (!user) {
      root.innerHTML = '<div class="page-in"><h1>All stats</h1><p class="lede">Add your chess.com username in Settings to see your games here.</p></div>';
      return null;
    }
    if (insights.user !== user) Object.assign(insights, { user, games: null, reviews: {}, at: 0, timeClass: null });
    if (insights.games) drawInsights(root);
    else root.innerHTML = `<div class="page-in"><h1>${esc(user)}</h1><p class="lede">Reading your games. The first time takes a few seconds; after that only new ones are fetched.</p></div>`;
    if (!insights.games || Date.now() - insights.at > 60e3) {
      rook.insights(user).then(({ games, reviews }) => {
        if (insights.user !== user) return;
        Object.assign(insights, { games, reviews, at: Date.now() });
        if (state.page === 'insights') drawInsights(root);
      }, (err) => { if (insights.user === user && !insights.games) root.innerHTML = `<div class="page-in"><h1>All stats</h1><p class="error">${esc(cleanError(err))}</p></div>`; });
    }
    let w = 0;
    const size = new ResizeObserver(() => { if (insights.games && Math.abs(root.clientWidth - w) > 20) { w = root.clientWidth; drawInsights(root); } });
    size.observe(root);
    return () => size.disconnect();
  });
}

const cleanError = (err) => String(err.message || err).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');

// ------------------------------------------------------------ findings in words

/** Compare two groups; only speaks up when both are big enough and clearly apart. */
function gap(a, b, least = 12, apart = 9) {
  const x = scoreOf(a), y = scoreOf(b);
  return a.length >= least && b.length >= least && Math.abs(x - y) >= apart ? { x, y, d: x - y } : null;
}

function standOut(gs, after) {
  const out = [];
  const say = (weight, text) => out.push({ weight: Math.abs(weight), text });
  const w = gs.filter((g) => g.color === 'white'), b = gs.filter((g) => g.color === 'black');
  let d = gap(w, b);
  if (d) say(d.d, `You score <b>${pc(d.x)}</b> with White and <b>${pc(d.y)}</b> with Black.`);
  d = gap(after.loss, after.win);
  if (d) say(d.d, d.d < 0 ? `Right after a loss you score <b>${pc(d.x)}</b>; right after a win, <b>${pc(d.y)}</b>. A short break after losing may be worth points.` : `You bounce back: <b>${pc(d.x)}</b> right after a loss, against <b>${pc(d.y)}</b> right after a win.`);
  const timed = gs.filter((g) => g.low !== undefined);
  d = gap(timed.filter((g) => g.low), timed.filter((g) => !g.low));
  if (d) say(d.d, `Low on time (under a tenth of the clock) you score <b>${pc(d.x)}</b>, otherwise <b>${pc(d.y)}</b>.`);
  const flagged = gs.filter((g) => g.result === 'loss' && g.reason === 'timeout'), lost = gs.filter((g) => g.result === 'loss');
  if (lost.length >= 12 && flagged.length / lost.length >= 0.2) say(flagged.length / lost.length * 60, `<b>${pc((flagged.length / lost.length) * 100)}</b> of your losses are on time.`);
  const quick = lost.filter((g) => g.left > 0.6 && g.reason !== 'abandoned');
  if (lost.length >= 12 && quick.length / lost.length >= 0.3) say(quick.length / lost.length * 50, `In <b>${pc((quick.length / lost.length) * 100)}</b> of your losses you still had more than 60% of your time. You can afford to think longer.`);
  for (const [colour, set] of [['White', w], ['Black', b]]) {
    const lines = [...by(set, (g) => family(g.opening))].filter(([k, v]) => k && v.length >= 10).map(([k, v]) => [k, v.length, scoreOf(v)]);
    const base = scoreOf(set);
    const best = lines.sort((p, q) => q[2] - p[2])[0], worst = lines.at(-1);
    if (best && best[2] - base >= 10) say(best[2] - base, `Your best opening as ${colour} is the <b>${esc(best[0])}</b>: ${pc(best[2])} over ${best[1]} games.`);
    if (worst && base - worst[2] >= 10) say(base - worst[2], `The <b>${esc(worst[0])}</b> costs you as ${colour}: ${pc(worst[2])} over ${worst[1]} games.`);
  }
  return out.sort((p, q) => q.weight - p.weight).slice(0, 4);
}

const family = (name) => (name ? name.split(/ (?:Variation|Defense|Opening|Game|Gambit|Attack|System)\b/)[0] + (name.match(/ (Defense|Opening|Game|Gambit|Attack|System)\b/)?.[0] ?? '') : null);

// ------------------------------------------------------------ drawing

const bar = (v, mark) => `<i class="meter"><i style="width:${v ?? 0}%"></i>${mark === undefined ? '' : `<u style="left:${mark}%"></u>`}</i>`;
/** Rows of label, games, a bar and the score. */
const table = (rows, empty = 'Not enough games yet.') => (rows.length ? `<table class="rows"><tbody>${rows.map(([label, gs, mark]) => `<tr><th>${label}</th><td class="n">${gs.length}</td><td class="m">${bar(scoreOf(gs), mark)}</td><td class="v">${pc(scoreOf(gs))}</td></tr>`).join('')}</tbody></table>` : `<p class="empty">${empty}</p>`);

function drawInsights(root) {
  const all = insights.games;
  const classes = Object.keys(TC_NAMES).filter((c) => all.some((g) => g.timeClass === c));
  if (!classes.includes(insights.timeClass)) insights.timeClass = [...classes].sort((a, b) => all.filter((g) => g.timeClass === b).length - all.filter((g) => g.timeClass === a).length)[0] ?? null;
  const since = insights.days ? Date.now() / 1000 - insights.days * 86400 : 0;
  const inClass = all.filter((g) => g.timeClass === insights.timeClass);
  const period = inClass.filter((g) => g.end >= since);
  const gs = period.filter((g) => insights.colour === 'both' || g.color === insights.colour);

  // Played within an hour of the last game's end, by that game's result; and how deep into a sitting.
  const after = { win: [], loss: [] }, sitting = new Map();
  let deep = 0;
  const chosen = new Set(gs);
  const order = [...all].reverse();
  order.forEach((g, i) => {
    const prev = order[i - 1];
    const near = prev && g.end - prev.end < 3600 + (Number(String(g.timeControl).split('+')[0]) || 0) * 2;
    deep = near ? deep + 1 : 1;
    if (!chosen.has(g)) return;
    if (near && after[prev.result]) after[prev.result].push(g);
    const k = deep >= 6 ? 6 : deep >= 4 ? 4 : deep;
    sitting.set(k, [...(sitting.get(k) ?? []), g]);
  });

  const w = gs.filter((g) => g.result === 'win').length, d = gs.filter((g) => g.result === 'draw').length, l = gs.length - w - d;
  const exp = gs.length ? avg(gs.map(expected)) * 100 : null;
  const real = scoreOf(gs);
  const p = Math.min(0.99, Math.max(0.01, (real ?? 50) / 100));
  const perf = gs.length ? Math.round(avg(gs.map((g) => g.opp.rating)) + 400 * Math.log10(p / (1 - p))) : null;
  const reviewed = gs.filter((g) => insights.reviews[g.url]);
  const mine = reviewed.map((g) => insights.reviews[g.url][g.color]);
  const acc = avg(mine.map((m) => m.accuracy).filter((v) => v !== null));
  const next = gs.filter((g) => g.reviewable && !insights.reviews[g.url]).slice(0, 10);

  const seg = (name, opts, now) => `<div class="seg" data-seg="${name}">${opts.map(([v, t]) => `<button data-v="${v}" aria-pressed="${String(v) === String(now)}">${t}</button>`).join('')}</div>`;
  const width = Math.max(300, Math.min(1120, root.clientWidth - 64));
  const TR = { W: width, H: 150, padR: 44, padT: 10, padB: 4, cols: Math.floor((width - 44) / 3) };

  const ends = (result) => { const set = gs.filter((g) => g.result === result); return [...by(set, (g) => g.reason)].sort((a, b) => b[1].length - a[1].length).slice(0, 5).map(([k, v]) => [reasonName(k), v.length, (v.length / set.length) * 100]); };
  const share = (rows) => (rows.length ? `<table class="rows"><tbody>${rows.map(([t, n, v]) => `<tr><th>${esc(t)}</th><td class="n">${n}</td><td class="m">${bar(v)}</td><td class="v">${pc(v)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">None yet.</p>');
  const lines = (colour) => [...by(gs.filter((g) => g.color === colour), (g) => family(g.opening))].filter(([k, v]) => k && v.length >= (gs.length >= 100 ? 5 : 2)).sort((a, b) => b[1].length - a[1].length).slice(0, 7).map(([k, v]) => [esc(k), v, avg(v.map(expected)) * 100]);
  const strength = [['200 or more below you', -9999, -200], ['50 to 200 below', -200, -50], ['About your level', -50, 50], ['50 to 200 above', 50, 200], ['200 or more above', 200, 9999]]
    .map(([t, lo, hi]) => [t, gs.filter((g) => { const x = g.opp.rating - g.rating; return x >= lo && x < hi; })]).filter(([, v]) => v.length).map(([t, v]) => [t, v, avg(v.map(expected)) * 100]);
  const lengths = [['Under 20 moves', 0, 20], ['20 to 40', 20, 40], ['Over 40', 40, 999]].map(([t, lo, hi]) => [t, gs.filter((g) => g.moves >= lo && g.moves < hi)]).filter(([, v]) => v.length);
  const pace = [0, 1, 2].map((i) => avg(gs.map((g) => g.pace?.[i]).filter((v) => v !== null && v !== undefined)));
  const timed = gs.filter((g) => g.low !== undefined);
  const found = standOut(gs, after);
  const phases = ['opening', 'middlegame', 'endgame'].map((k) => [k, avg(mine.map((m) => m.phases[k]).filter((v) => v !== null))]);
  const per = (k) => (mine.length ? avg(mine.map((m) => m[k])).toFixed(1) : '–');

  root.innerHTML = `<div class="page-in">
    <header class="page-head"><h1>${esc(insights.user)}</h1>
      ${seg('timeClass', classes.map((c) => [c, TC_NAMES[c]]), insights.timeClass)}
      ${seg('days', PERIODS, insights.days)}
      ${seg('colour', [['both', 'Both'], ['white', 'White'], ['black', 'Black']], insights.colour)}
      <button class="op" id="ins-close" title="Close" aria-label="Close">${icons.x}</button></header>
    ${!gs.length ? '<p class="lede">No games in this selection. Try a longer period.</p>' : `
    <div class="figures">
      <div><b>${gs[0].rating}</b><span>Rating after your last game</span></div>
      <div><b>${gs.length}</b><span>${w} won, ${d} drawn, ${l} lost</span></div>
      <div><b>${pc(real)}</b><span>Score. Ratings predicted ${pc(exp)}</span></div>
      <div><b>${gs.length >= 5 ? perf : '–'}</b><span>Level you performed at</span></div>
      <div><b>${acc === null ? '–' : acc.toFixed(1)}</b><span>${reviewed.length ? `Accuracy over ${num(reviewed.length, 'review')}` : 'Accuracy, once you review games'}</span></div>
    </div>
    ${trace(gs, TR)}
    ${found.length ? `<section><h2>What stands out</h2><ul class="found">${found.map((f) => `<li>${f.text}</li>`).join('')}</ul></section>` : ''}
    <div class="cols">
      <section><h2>Openings as White</h2>${table(lines('white'))}</section>
      <section><h2>Openings as Black</h2>${table(lines('black'))}</section>
      <section><h2>By opponent</h2>${table(strength)}</section>
      <section><h2>By length</h2>${table(lengths)}</section>
      <section><h2>How you win</h2>${share(ends('win'))}</section>
      <section><h2>How you lose</h2>${share(ends('loss'))}</section>
      <section><h2>In one sitting</h2>${table([[1, '1st game'], [2, '2nd'], [3, '3rd'], [4, '4th and 5th'], [6, '6th or later']].filter(([k]) => sitting.has(k)).map(([k, t]) => [t, sitting.get(k)]))}
        ${table([['After a win', after.win], ['After a loss', after.loss]].filter(([, v]) => v.length), ' ')}</section>
      <section><h2>Your clock</h2>${timed.length ? `<table class="rows"><tbody>
        ${[['Moves 1 to 10', 0], ['Moves 11 to 30', 1], ['After move 30', 2]].map(([t, i]) => `<tr><th>${t}</th><td class="m">${bar(pace[i] === null ? 0 : (pace[i] / Math.max(...pace)) * 100)}</td><td class="v">${pace[i] === null ? '–' : `${pace[i].toFixed(1)}s`}</td></tr>`).join('')}</tbody></table>
        <p class="aside">Average time per move. You ran low in ${num(timed.filter((g) => g.low).length, 'game')} of ${timed.length}, and usually finish with ${pc(avg(timed.map((g) => g.left)) * 100)} of your clock left.</p>` : '<p class="empty">Only timed games have a clock.</p>'}</section>
    </div>
    <p class="aside">The thin line on a bar is the score your ratings predict against those opponents.</p>
    <section><h2>When you play best</h2>${heat(gs)}</section>
    <section><h2>Move quality</h2>
      ${mine.length ? `<div class="figures small">
        ${phases.map(([k, v]) => `<div><b>${v === null ? '–' : v.toFixed(1)}</b><span>${k[0].toUpperCase() + k.slice(1)} accuracy</span></div>`).join('')}
        <div><b>${per('blunder')}</b><span>Blunders a game</span></div><div><b>${per('mistake')}</b><span>Mistakes a game</span></div></div>` : ''}
      <p class="aside">Stockfish goes through finished games on this PC and grades each move. ${next.length ? '' : 'Every game in this selection is reviewed.'}</p>
      ${batch ? `<button class="key" id="ins-review">Stop</button><span class="aside" id="ins-progress">${esc(batch.text)}</span>` : next.length ? `<button class="key" id="ins-review">Review ${next.length === 1 ? 'the last game' : `the last ${next.length} games`}</button><span class="aside" id="ins-progress"></span>` : ''}</section>
    <section><h2>Games</h2><ul class="list">${gs.slice(0, 60).map((g) => reviewRow(g)).join('')}</ul></section>`}
  </div>`;

  $('#ins-close', root).onclick = () => closePage();
  for (const s of root.querySelectorAll('[data-seg]')) for (const b of s.children) b.onclick = () => { insights[s.dataset.seg] = s.dataset.seg === 'days' ? Number(b.dataset.v) : b.dataset.v; drawInsights(root); };
  wireTrace(gs, root.querySelector('.trace'), TR);
  for (const li of root.querySelectorAll('[data-url]')) li.onclick = () => openReview(li.dataset.url, 'insights');
  const go = $('#ins-review', root);
  if (go) go.onclick = () => (batch ? rook.stopReview() : reviewMany(next));
}

const REASONS = { checkmated: 'Checkmate', resigned: 'Resignation', timeout: 'Time', abandoned: 'Left the game', agreed: 'Agreement', repetition: 'Repetition', aborted: 'Called off', stalemate: 'Stalemate', insufficient: 'Too few pieces' };
const reasonName = (r) => REASONS[r] ?? r;

function reviewRow(g) {
  const r = insights.reviews[g.url]?.[g.color];
  return `<li class="game ${g.result}" data-url="${esc(g.url)}"><span class="tick">${g.result === 'win' ? ACT.tick : g.result === 'draw' ? '½' : ''}</span>
    <div><span class="nm">${esc(g.opp.name)}<i>${g.opp.rating}</i></span><span class="ds">${esc(g.opening || 'Unknown opening')}</span></div>
    <span class="at">${r ? `<b>${r.accuracy?.toFixed(1) ?? '–'}</b>` : ''} ${relTime(new Date(g.end * 1000))}</span></li>`;
}

function heat(gs) {
  const cells = by(gs, (g) => { const t = new Date(g.end * 1000); return `${(t.getDay() + 6) % 7}-${Math.floor(t.getHours() / 3)}`; });
  const most = Math.max(...[...cells.values()].map((v) => v.length));
  const head = Array.from({ length: 8 }, (_, h) => `<th>${String(h * 3).padStart(2, '0')}–${String(h * 3 + 3).padStart(2, '0')}</th>`).join('');
  const rows = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => `<tr><th>${day}</th>${Array.from({ length: 8 }, (_, h) => {
    const v = cells.get(`${i}-${h}`);
    if (!v) return '<td></td>';
    const s = scoreOf(v);
    return `<td title="${day}: ${num(v.length, 'game')}, ${pc(s)}"><i style="--a:${(0.12 + 0.88 * (s / 100)).toFixed(2)};--s:${(0.35 + 0.65 * Math.sqrt(v.length / most)).toFixed(2)}"></i><span>${pc(s)}</span></td>`;
  }).join('')}</tr>`).join('');
  return `<table class="heat"><thead><tr><th></th>${head}</tr></thead><tbody>${rows}</tbody></table><p class="aside">Brighter is a better score, bigger is more games.</p>`;
}

let batch = null; // { text } while several games are being reviewed; outlives redraws of the page
async function reviewMany(games) {
  batch = { text: 'Starting Stockfish…' };
  const redraw = () => { if (state.page === 'insights') { const at = $('#page').scrollTop; drawInsights($('#page')); $('#page').scrollTop = at; } };
  redraw();
  const off = rook.onReview((p) => {
    const i = games.findIndex((g) => g.url === p.url);
    batch.text = p.stage === 'engine' ? `Getting Stockfish, once only: ${Math.round(p.done * 100)}%` : `Game ${i + 1} of ${games.length}, ${Math.round(p.done * 100)}%`;
    const note = $('#ins-progress');
    if (note) note.textContent = batch.text;
  });
  let problem = null;
  try { const r = await rook.startReview(games.map((g) => g.url)); if (r.playing) problem = 'Stopped, because a live game is open.'; } catch (err) { problem = cleanError(err); }
  off();
  batch = null;
  if (insights.games) insights.reviews = await rook.reviewTotals(insights.games.map((g) => g.url));
  redraw();
  if (problem) toast(problem);
}
