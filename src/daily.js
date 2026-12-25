// Your daily (correspondence) games in progress, from chess.com's public API.
const { net } = require('electron');

function expand(fen) {
  return fen.split(' ')[0].replace(/\//g, '').replace(/\d/g, (n) => '.'.repeat(Number(n)));
}

async function dailyGames(username) {
  const res = await net.fetch(`https://api.chess.com/pub/player/${encodeURIComponent(username.toLowerCase())}/games`, { headers: { 'User-Agent': 'Rook desktop client' } });
  if (!res.ok) throw new Error(`chess.com API returned ${res.status}`);
  const nameOf = (url) => String(url).split('/').pop();
  return (await res.json()).games.map((g) => {
    const white = nameOf(g.white).toLowerCase() === username.toLowerCase();
    return {
      url: g.url,
      name: nameOf(white ? g.black : g.white),
      white,
      myTurn: g.turn === (white ? 'white' : 'black'),
      moveBy: g.move_by || null, // unix seconds; 0 when there's no deadline
      position: expand(g.fen),
    };
  });
}

module.exports = { dailyGames };
