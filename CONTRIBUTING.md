# Contributing to Rook

Thanks for looking. Bug reports, ideas and code all help.

## Run it

You need Windows and [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm start
```

There is no build step. Change a file, close Rook (also in the tray) and start it again. `ROOK_PROFILE=dev npm start` uses
settings and a sign-in of its own, so your everyday Rook stays as it is.

## Small things to start with

| What | Where |
| --- | --- |
| A plain board: two square colours and one for the last move | `BOARDS` in `src/looks.js` |
| A theme: its colours, its light, its board, clock and effects | `THEMES` in `src/themes.js` |
| A part of chess.com's pages to show or hide | `GROUPS` in `src/parts.js` |
| A living board: one small WebGL shader | `SHADERS` in `src/site/boards.js`, `LIVING` in `src/looks.js` |
| An effect style | `CHOICES` in `src/effects.js`, drawn in `src/site/boards.js` |
| A set of effects | `SETS` in `src/effects.js` |
| A clock | `src/site/clock.js`, `src/site/clock.css`, `CLOCKS` in `src/looks.js` |

Something on chess.com's pages looks wrong in Rook? They change often. A screenshot and the page's address are already a
useful report.

## What Rook won't do

- Help during a game: no evaluation, hints, best moves or opening book while you play.
- Make moves or press chess.com's buttons for you.
- Move, scale or animate chess.com's own pieces. It puts dragged pieces off the pointer.
- Collect anything about the people who use it.

## Pull requests

Keep each one to a single thing and say what you tried it on. For anything that changes how a page looks, add a picture
before and after. For something large, open an issue first, so nobody works for nothing.
