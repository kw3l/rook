// chess.com Published-Data API (read-only): profile, ratings and recent games, with a small disk cache.
const fs = require('node:fs');
const path = require('node:path');
const { net } = require('electron');

const API = 'https://api.chess.com/pub';
const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

async function api(url) {
  const res = await net.fetch(url, { headers: { 'User-Agent': 'Rook desktop client' } });
  if (res.status === 404) throw new Error('Player not found');
  if (!res.ok) throw new Error(`chess.com API returned ${res.status}`);
  return res.json();
}

function slimGame(g, me) {
  const color = g.white.username.toLowerCase() === me ? 'white' : 'black';
  const mine = g[color];
  const opp = g[color === 'white' ? 'black' : 'white'];
  const result = mine.result === 'win' ? 'win' : DRAWS.has(mine.result) ? 'draw' : 'loss';
  const reason = result === 'win' ? opp.result : mine.result;
  const opening = g.eco ? decodeURIComponent(g.eco.split('/').pop()).replace(/-/g, ' ').replace(/\s*(with\s+)?\.*\d.*$/, '').replace(/\s+(with|and)$/, '') : '';
  return {
    url: g.url, pgn: g.pgn, end: g.end_time, rated: g.rated,
    timeClass: g.time_class, timeControl: g.time_control,
    color, result, reason, opening,
    rating: mine.rating,
    opp: { name: opp.username, rating: opp.rating },
  };
}

/** What the stats page needs to know about a game's moves and clock, read from its PGN. */
function features(g) {
  const { pgn, ...rest } = g;
  const clocks = [...(pgn ?? '').matchAll(/%clk ([\d:.]+)/g)].map((m) => m[1].split(':').reduce((t, p) => t * 60 + Number(p), 0));
  const [base, inc = 0] = String(g.timeControl).includes('/') ? [0] : String(g.timeControl).split('+').map(Number);
  const mine = clocks.filter((_, i) => (i % 2 === 0) === (g.color === 'white'));
  const out = { ...rest, moves: Math.ceil(clocks.length / 2), reviewable: clocks.length > 1 };
  if (base && mine.length > 1) {
    const spent = mine.map((c, i) => Math.max(0, (i ? mine[i - 1] : base) - c + inc));
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    Object.assign(out, { left: mine.at(-1) / base, low: Math.min(...mine) < base * 0.1, pace: [avg(spent.slice(0, 10)), avg(spent.slice(10, 30)), avg(spent.slice(30))], longest: Math.max(...spent) });
  }
  return out;
}

function createStats(cacheFile, historyDir) {
  const known = new Map(); // game url -> game, with its PGN

  /** Every game of the last two years. Finished months never change, so they're fetched once and kept. */
  async function history(username) {
    const me = String(username).trim().toLowerCase();
    if (!/^[a-z0-9_-]{2,40}$/.test(me)) throw new Error('That doesn’t look like a chess.com username');
    const { archives } = await api(`${API}/player/${encodeURIComponent(me)}/games/archives`);
    await fs.promises.mkdir(historyDir, { recursive: true });
    const now = new Date();
    const all = [];
    // One at a time: chess.com asks for no parallel requests.
    for (const url of archives.slice(-24)) {
      const [y, m] = url.split('/').slice(-2).map(Number);
      const file = path.join(historyDir, `${me}-${y}-${String(m).padStart(2, '0')}.json`);
      const closed = Date.UTC(y, m, 2) < now; // a day's grace past the end of the month
      let games = null;
      if (closed) try { games = JSON.parse(await fs.promises.readFile(file, 'utf8')); } catch { /* not saved yet */ }
      if (!games) {
        games = (await api(url)).games.filter((g) => g.rules === 'chess' && g.pgn).map((g) => slimGame(g, me));
        if (closed) await fs.promises.writeFile(file, JSON.stringify(games));
      }
      all.push(...games);
    }
    for (const g of all) known.set(g.url, g);
    return all.sort((a, b) => b.end - a.end).map(features);
  }

  async function fetchStats(username) {
    const me = String(username).trim().toLowerCase();
    if (!/^[a-z0-9_-]{2,40}$/.test(me)) throw new Error('That doesn’t look like a chess.com username');
    const base = `${API}/player/${encodeURIComponent(me)}`;
    const [profile, stats, archives] = await Promise.all([api(base), api(`${base}/stats`), api(`${base}/games/archives`)]);
    const months = await Promise.all(archives.archives.slice(-3).map(api));
    const games = months.flatMap((m) => m.games)
      .filter((g) => g.rules === 'chess')
      .sort((a, b) => b.end_time - a.end_time)
      .slice(0, 100)
      .map((g) => slimGame(g, me));
    for (const g of games) known.set(g.url, g);
    const rating = (k) => stats[k] && { now: stats[k].last?.rating, best: stats[k].best?.rating, record: stats[k].record };
    const data = {
      profile: {
        username: profile.username, name: profile.name, title: profile.title,
        avatar: profile.avatar, url: profile.url, followers: profile.followers, joined: profile.joined,
      },
      ratings: {
        rapid: rating('chess_rapid'), blitz: rating('chess_blitz'),
        bullet: rating('chess_bullet'), daily: rating('chess_daily'),
        puzzles: stats.tactics && { now: stats.tactics.highest?.rating },
      },
      games,
    };
    fs.promises.writeFile(cacheFile, JSON.stringify({ user: me, at: Date.now(), data })).catch(() => {});
    return data;
  }

  function cachedStats(username) {
    try {
      const c = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
      return c.user === String(username).trim().toLowerCase() ? { at: c.at, data: c.data } : null;
    } catch { return null; }
  }

  /** A finished game by its address; only games from the public archive are ever known here. */
  function game(url) {
    if (!known.size) try { for (const g of JSON.parse(fs.readFileSync(cacheFile, 'utf8')).data.games) known.set(g.url, g); } catch { /* nothing cached */ }
    return known.get(url) ?? null;
  }

  return { fetch: fetchStats, cached: cachedStats, history, game };
}

module.exports = { createStats };
