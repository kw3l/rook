// Game reviews: replays a finished game's PGN, has Stockfish score every position, and grades each move by
// how much of the winning chance it gave away. Results are kept on disk, so a game is only worked out once.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Chess } = require('chess.js');
const engine = require('./engine');

const VERSION = 2; // of the saved reviews; older ones are worked out again
const whiteMoved = (m) => m.before.split(' ')[1] === 'w';

/** Winning chance (0..100) for White, and a move's accuracy from the chance it lost: Lichess's published formulas. */
const chance = (e) => { const cp = e.mate !== null ? Math.sign(e.mate) * 1000 : e.cp; return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1000, Math.min(1000, cp)))) - 1); };
const moveAccuracy = (lost) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * lost) - 3.1669 + 1));

/** PGN -> [{ san, uci, fen, clock }], with the start position's FEN alongside. */
function replay(pgn) {
  const game = new Chess();
  game.loadPgn(pgn);
  const clocks = new Map(game.getComments().map((c) => [c.fen, c.comment.match(/%clk ([\d:.]+)/)?.[1]]));
  const moves = game.history({ verbose: true }).map((m) => ({ san: m.san, uci: m.lan, fen: m.after, before: m.before, clock: clocks.get(m.after) ?? null }));
  return { start: moves[0]?.before ?? game.fen(), moves };
}

function finished(fen) {
  const g = new Chess(fen);
  if (g.isCheckmate()) return { cp: null, mate: g.turn() === 'w' ? -0.5 : 0.5, best: null, pv: [] };
  if (g.isStalemate() || g.isInsufficientMaterial()) return { cp: 0, mate: null, best: null, pv: [] };
  return null;
}

function sanLine(fen, pv, n = 6) {
  const g = new Chess(fen);
  const out = [];
  for (const u of pv.slice(0, n)) {
    try { out.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
  }
  return out;
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

/** A side's accuracy: Lichess's blend of a mean weighted by how sharp the position was and a harmonic mean. */
function accuracy(moves, chances, colour) {
  const size = Math.max(2, Math.min(8, Math.floor(moves.length / 10)));
  const acc = [], weight = [];
  moves.forEach((m, i) => {
    if (whiteMoved(m) !== (colour === 'white')) return;
    const from = Math.max(0, i - (size - 2)); // the positions leading up to the move
    const w = chances.slice(from, from + size);
    const mid = mean(w);
    acc.push(m.accuracy);
    weight.push(Math.max(0.5, Math.min(12, Math.sqrt(mean(w.map((x) => (x - mid) ** 2))))));
  });
  if (!acc.length) return null;
  const weighted = acc.reduce((s, a, i) => s + a * weight[i], 0) / weight.reduce((s, w) => s + w, 0);
  return (weighted + acc.length / acc.reduce((s, a) => s + 1 / Math.max(a, 1), 0)) / 2;
}

/** opening, middlegame or endgame, from what's left on the board */
function phase(fen, ply) {
  const heavy = (fen.split(' ')[0].match(/[qrbn]/gi) ?? []).length;
  return heavy <= 6 ? 'endgame' : ply < 20 && heavy >= 11 ? 'opening' : 'middlegame';
}

function grade(moves, evals) {
  const chances = evals.map(chance);
  const graded = moves.map((m, i) => {
    const white = whiteMoved(m);
    const lost = Math.max(0, white ? chances[i] - chances[i + 1] : chances[i + 1] - chances[i]);
    const best = evals[i].best === m.uci;
    const mark = best || lost < 2 ? (best ? 'best' : 'good') : lost < 5 ? 'good' : lost < 10 ? 'inaccuracy' : lost < 15 ? 'mistake' : 'blunder';
    return { ...m, lost, mark, accuracy: best ? 100 : moveAccuracy(lost), phase: phase(m.before, i), bestLine: best ? [] : sanLine(m.before, evals[i].pv), cp: evals[i + 1].cp, mate: evals[i + 1].mate, chance: chances[i + 1], bestUci: evals[i].best };
  });
  const side = (colour) => {
    const mine = graded.filter((m) => whiteMoved(m) === (colour === 'white'));
    const count = (k) => mine.filter((m) => m.mark === k).length;
    return {
      accuracy: accuracy(graded, chances, colour),
      best: count('best'), good: count('good'), inaccuracy: count('inaccuracy'), mistake: count('mistake'), blunder: count('blunder'),
      phases: Object.fromEntries(['opening', 'middlegame', 'endgame'].map((p) => [p, mean(mine.filter((m) => m.phase === p).map((m) => m.accuracy))])),
    };
  };
  return { chances, moves: graded, white: side('white'), black: side('black') };
}

function createReviews(dir) {
  const fileOf = (url) => path.join(dir, `${crypto.createHash('sha1').update(url).digest('hex')}.json`);
  const read = (url) => { try { const r = JSON.parse(fs.readFileSync(fileOf(url), 'utf8')); return r.v === VERSION ? r : null; } catch { return null; } };

  /** Review games one after another. onProgress({ url, stage, done }) */
  async function run(games, { signal, onProgress }) {
    const todo = games.filter((g) => !read(g.url));
    let exe = null, sf = null;
    try {
      for (const g of todo) {
        signal.throwIfAborted();
        if (!sf) {
          exe = engine.findExe();
          if (!exe) {
            await engine.install((p) => onProgress({ url: g.url, stage: 'engine', done: p }), signal);
            exe = engine.findExe();
          }
          sf = await engine.start(exe);
          signal.addEventListener('abort', () => sf.quit(), { once: true });
        }
        const { start, moves } = replay(g.pgn);
        if (!moves.length) continue;
        const evals = [];
        const fens = [start, ...moves.map((m) => m.fen)];
        for (const fen of fens) {
          signal.throwIfAborted();
          evals.push(finished(fen) ?? await sf.evaluate(fen));
          onProgress({ url: g.url, stage: 'moves', done: evals.length / fens.length });
        }
        const result = { v: VERSION, url: g.url, start, ...grade(moves, evals) };
        await fs.promises.mkdir(dir, { recursive: true });
        await fs.promises.writeFile(fileOf(g.url), JSON.stringify(result));
        onProgress({ url: g.url, stage: 'done', done: 1 });
      }
    } finally { sf?.quit(); }
  }

  /** Just the totals, for the stats page: { url: { white, black } } */
  function totals(urls) {
    const out = {};
    for (const u of urls) { const r = read(u); if (r) out[u] = { white: r.white, black: r.black }; }
    return out;
  }

  return { run, get: read, totals, replay };
}

module.exports = { createReviews, grade, replay };
