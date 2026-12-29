// "Chess" on your Discord profile, with what you're doing and where Rook comes from, when you switch it on. Talks to the Discord app on this PC over its own pipe;
// nothing goes through a server of Rook's. It says what you're doing, never who you play or how you stand.
const net = require('node:net');
const { REPO } = require('./updates');

// The application Discord shows, from discord.com/developers. It's a public number. Without one there's no switch.
const APP_ID = process.env.ROOK_DISCORD_ID || '1587225907725078831';
const PIPE = process.env.ROOK_DISCORD_PIPE || '\\\\?\\pipe\\discord-ipc-';
const RETRY = 30e3; // Discord isn't open
const GAP = 4500; // it takes five changes in twenty seconds
const HOME = `https://github.com/${REPO}`;
const HELLO = 0, FRAME = 1, CLOSE = 2, PING = 3, PONG = 4;

function frame(op, data) {
  const body = Buffer.from(JSON.stringify(data)), head = Buffer.alloc(8);
  head.writeInt32LE(op, 0); head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

/**
 * What Discord shows for { what, since? }. Everything a friend can see says it's chess: in the list of members (that's `details`, by
 * status_display_type 2) and on the card. The address is on the card as text too, because Discord never shows you your own buttons.
 * `plain` leaves out what an older Discord doesn't know.
 */
const activityOf = ({ what, since }, plain = false) => ({
  ...(plain ? {} : { name: 'Chess in Rook', status_display_type: 2, state_url: HOME, details_url: HOME }),
  details: `Chess: ${what}`, state: HOME.replace('https://', ''), ...(since ? { timestamps: { start: since } } : {}),
  assets: { large_image: `https://raw.githubusercontent.com/${REPO}/main/assets/icon.png`, large_text: 'Rook, a desktop app for chess.com', ...(plain ? {} : { large_url: HOME }) },
  buttons: [{ label: 'Get Rook on GitHub', url: HOME }],
});

/** `doing()` gives { what, since? }, or null for nothing to show. */
function createDiscord({ enabled, doing }) {
  let socket = null, open = false, triedAt = -RETRY, sentAt = -GAP, shown = null, refused = false, plain = false;

  function drop() { socket?.destroy(); socket = null; open = false; shown = null; }

  function connect(n = 0) {
    triedAt = Date.now();
    if (n > 9) { socket = null; return; }
    const s = socket = net.connect(`${PIPE}${n}`);
    let got = Buffer.alloc(0), there = false;
    s.on('connect', () => { there = true; s.write(frame(HELLO, { v: 1, client_id: APP_ID })); });
    s.on('error', () => {}); // close follows
    s.on('close', () => { if (socket !== s) return; if (there) drop(); else connect(n + 1); });
    s.on('data', (d) => {
      got = Buffer.concat([got, d]);
      while (got.length >= 8) {
        const op = got.readInt32LE(0), len = got.readInt32LE(4);
        if (len < 0 || len > 65536) return drop();
        if (got.length < 8 + len) return;
        const body = got.subarray(8, 8 + len);
        got = got.subarray(8 + len);
        if (op === PING) s.write(Buffer.concat([Buffer.from([PONG, 0, 0, 0]), Buffer.from(Uint32Array.of(len).buffer), body]));
        else if (op === CLOSE) { refused = true; return drop(); } // it doesn't know this application: asking again won't help
        else if (op === FRAME && !open) { let m = null; try { m = JSON.parse(body); } catch { /* not for us */ } if (m?.evt === 'READY') { open = true; tick(); } }
        else if (op === FRAME && !plain) { let m = null; try { m = JSON.parse(body); } catch { /* not for us */ } if (m?.evt === 'ERROR' && m.cmd === 'SET_ACTIVITY') { plain = true; shown = null; } } // an older Discord: the next time with less
      }
    });
  }

  function tick() {
    if (!enabled()) { if (socket) drop(); return; } // closing the pipe clears it
    const now = Date.now();
    if (!socket) { if (!refused && now - triedAt >= RETRY) connect(); return; }
    if (!open || now - sentAt < GAP) return;
    const d = doing();
    const activity = d && activityOf(d, plain);
    const key = JSON.stringify(activity);
    if (key === shown) return;
    shown = key; sentAt = now;
    socket.write(frame(FRAME, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, ...(activity ? { activity } : {}) }, nonce: String(now) }));
  }

  return {
    start: () => { if (APP_ID) setInterval(tick, 1000).unref?.(); },
    /** Switched on or off: right away. */
    changed: () => { triedAt = -RETRY; refused = false; if (APP_ID) tick(); },
  };
}

module.exports = { createDiscord, activityOf, available: Boolean(APP_ID) };
