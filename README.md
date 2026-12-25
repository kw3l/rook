# Rook

A Windows desktop client for chess.com. It runs the real chess.com site in a window of its own, with your
games as tabs, a quieter look, boards that react to your moves, deep statistics and game reviews.

![Kasparov against Topalov in Rook, with White's rook giving check on e7](docs/game.png)

<sub>Kasparov against Topalov, Wijk aan Zee 1999: 25.Re7+ in the Aurora theme.</sub>

> **Unofficial, and at your own risk.** Rook isn't made, endorsed or supported by Chess.com. Chess.com's
> [user agreement](https://www.chess.com/legal/user-agreement) doesn't allow unauthorized third-party software
> that modifies its service, and Rook restyles the site and adds to it. Chess.com could act against an account
> that uses it. Read [Fair play](#fair-play) before you play rated games in it.

## Get started

**[Download the installer](https://github.com/kw3l/rook/releases/latest)** (`Rook-Setup-….exe`, about 120 MB) and open
it. It installs for your Windows account only, needs no administrator rights, and adds Rook to the Start menu and the
desktop. You need 64-bit Windows 10 or 11.

The installer isn't signed yet, so Windows may show "Windows protected your PC". Choose **More info**, then
**Run anyway**, if you downloaded it from this page.

To remove Rook, use Windows' own Installed apps list. Your settings and reviews stay in `%APPDATA%\Rook` until you
delete that folder.

### Updates

Rook looks for a new version after it starts and every six hours. When there is one, **Update** appears in the top
bar: press it to download, and once more to restart into the new version. Nothing is downloaded or installed until you
press it, and never during a live game. You can also check by hand, or switch it off, in Settings.

### Run it from the source

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm start
```

`npm run dist` builds the installer into `dist/`.

## What it does

### Your games are tabs

Every game you're playing sits in the top bar with its position, your opponent and your time, and lights up
when it's your move. Open puzzles or lessons while your opponent thinks: the game keeps running in its tab.
Daily games show up too. When it's your move and you're elsewhere, Windows notifies you and the taskbar flashes.

### Themes

Each theme is a dark room with one light in it, and brings the board and clock that belong there. One click changes
all of it, in chess.com's pages and in Rook's own.

![Carbon, Midnight, Evergreen, Dusk, Aurora and OLED](docs/themes.png)

| Theme | The light | Board | Clock |
| --- | --- | --- | --- |
| Carbon | A white lamp over black metal | Graphite | Key |
| Midnight | The moon over deep water | Tide | Line |
| Evergreen | Daylight through pines | Facet | Dial |
| Dusk | Copper on the horizon, under a plum sky | Dusk | Glow |
| Aurora | Northern lights, green into violet | Aurora | Line |
| OLED | None: true black, only the board is lit | Club | Key |

One more button gives you chess.com's own look back.

### Make it yours

![A theme being made, with its two lights placed around the window](docs/studio.png)

Every theme is a starting point. Change it in Look and see it at once on the page:

- **Colours**: the page, the buttons, both kinds of squares and the last move, with a picker or a colour code. The page
  takes any hue but stays dark, so chess.com's white text can be read.
- **Light**: drag two lights to where they should shine from, also from outside the window. Set their colour, strength
  and size, how much the board glows, and film grain.
- **Effects**: how strong the board's movement, the last move's trail, the capture burst, the check glow and the turn
  edge are, and how fast they pass. Any of them can be off.

Save the result as a theme of your own, or press **Copy to share** and send it to someone: they copy the text and press
**Paste a theme**. Such a text can only hold colours, numbers and a name.

### Living boards

Five boards are drawn live underneath chess.com's own pieces. They make what's already on the board quicker to
see, and answer each move for under a second:

![Four of the living boards playing the same moves](docs/boards.webp)

| Board | Looks like | What a move does |
| --- | --- | --- |
| Tide | Blue water | Sends rings over the surface |
| Dusk | Copper fading into plum | Makes the colours sway |
| Graphite | Dark metal under a lamp | The light follows the piece |
| Facet | Cut green stone | A glint runs from square to square |
| Aurora | Northern lights | A fold runs through them |

All five also show:

- a streak from the square a piece left to the one it reached
- a burst when something is taken
- a red glow under a king in check
- a lit edge on the side whose turn it is, which turns red when that side is short of time

In a live game against a person the board holds still and the check glow and burst stay off. The movement can be
switched on for live games in Look.

There are seven still boards as well, and fifteen piece sets. Rook never moves or animates the pieces
themselves, so dragging is chess.com's own.

### Clocks

Key, Line, Dial and Glow share one set of large digits that keep their size and place from the first minute to
the last tenth. Both clocks turn red when time is short, and the running one becomes a solid red block when it's
nearly gone.

![The four clocks: waiting, running, low and nearly out of time](docs/clocks.png)

Bot games without a timer get a stopwatch for each side.

### Playing without distractions

While you play a live game against a person, Rook holds back alerts about your daily games, closes its own
panels, hides the second copy of your clock and stops loading pages in the background. Back does nothing, and
reloading takes two presses. When the game ends, N opens a new-game page and R reviews the game.

### Quick pages

Rook opens the new-game page, and the sidebar page you point at, before you ask for them, and keeps the last
pages you visited open. On the PC it was built on, the new-game page shows in about 10 ms instead of 1.3 seconds,
and going back takes under 10 ms.

### Sized to your window

chess.com lets only the board grow with the window. Rook enlarges the text, clocks, menus and its own panels along with
it, so a big screen keeps the proportions of a small one. In a small window, a panel slides over chess.com's side column
and leaves the board whole. Ctrl+= and Ctrl+− make everything bigger or smaller.

### Look

![The Look panel](docs/look.png)

Pick a theme, then change any part of it: the board, clock, pieces (fifteen sets) or icons (five sets). Changes show
at once.
Rook follows Windows' setting for reduced motion.
Prefer the original? Every part can be set back to chess.com's own, and you can add your own CSS.

### Statistics

![All stats](docs/stats.png)

The Stats panel keeps it short: ratings, trend, recent games. **All stats** goes further, over up to two years
of games: score against what the ratings predicted, the level you performed at, openings as White and Black,
results by opponent, game length and time of day, and the things that stand out.

### Game reviews

![A game review](docs/review.png)

Rook reviews your finished games on your own PC with Stockfish: accuracy, best moves, inaccuracies, mistakes
and blunders, a graph of the game, and what would have been better. Review one game, or a batch to see
accuracy across your statistics. Stockfish (about 80 MB) is downloaded from its official release the first
time, and checked against a known fingerprint before it runs.

Accuracy uses the formulas Lichess publishes, so it will differ from chess.com's number.

## Fair play

- Rook gives no help during a game: no evaluation, hints or best moves.
- Only finished games can be reviewed. While a live game against a person is open, all of Rook's reviews and
  full statistics are closed, and a running review stops. A live game page that Rook can't read counts as one.
- Rook never makes a move or presses one of chess.com's buttons for you.

## Signing in

Google refuses to sign in inside apps, so Rook signs in through your default browser.

- **Firefox**: if you're already signed in to chess.com there, Rook brings that over. Firefox keeps every site's
  cookies in one file, so Rook makes a copy of that file, reads only chess.com's rows from it and deletes it
  straight after.
- **Edge, Chrome or Brave**: Rook opens a separate window with its own profile. Your everyday profile is
  never opened.

Rook asks before it does either. You can also sign in on the page itself with an email and password. Settings → Account → Sign out signs out
of Rook only.

## Privacy

Rook has no server, no account and no analytics. Settings, statistics and reviews stay on your PC in
`%APPDATA%\Rook`. It talks to chess.com, and to GitHub to look for updates and to
download them and Stockfish. Common ads and trackers are
blocked by default; you can switch that off in Settings.

To websites, Rook identifies itself as Chrome, the browser engine it runs on.

## Shortcuts

| Keys | Action |
| --- | --- |
| Ctrl+N | New game |
| Ctrl+Tab, Ctrl+Shift+Tab | Next or previous game |
| Ctrl+` | The game where it's your move |
| Ctrl+1, Ctrl+2 to 9 | Browsing, then each game |
| Ctrl+W | Close a finished game |
| N, R | After a game: new game, review |
| Space, C | In a review: your next mistake, copy the PGN |
| Esc | Close Rook's page or panel |
| Alt+←, Alt+→ | Back, forward |
| Ctrl+R | Reload |
| Ctrl+Shift+S | Stats |
| Ctrl+Shift+A | All stats |
| Ctrl+Shift+T | Look |
| Ctrl+, | Settings |
| Ctrl+=, Ctrl+−, Ctrl+0 | Zoom in, out, reset |
| F11 | Full screen |
| Ctrl+Shift+I | Developer tools for the page |

## How it's built

Electron and plain JavaScript, with no build step apart from the installer's.

```
src/main.js           window, pages, game tabs, tray, notifications
src/themes.js         themes: their colours, light, and the board and clock they bring
src/looks.js          clocks, boards, pieces, sizing and the restyle
src/icons.js          icon sets
src/site/             runs in chess.com's pages: clocks, living boards, game state
src/shell/            Rook's own interface: top bar, panels, theme editor, statistics, reviews
src/stats.js          chess.com's public API
src/engine.js         downloads and runs Stockfish
src/review.js         accuracy, mistakes and best moves
src/updates.js        looks for new versions and installs them
src/browser-login.js  sign-in through Edge, Chrome or Brave
src/firefox-login.js  sign-in through Firefox
```

`ROOK_PROFILE=name npm start` runs a second copy with its own settings and sign-in.

Rook restyles the live site, so a change at chess.com can break part of it. If something looks wrong, set
that part back to chess.com's own in Look and open an issue.

## Credits

- [Stockfish](https://stockfishchess.org) (GPL-3.0), downloaded separately and run as its own program
- [electron-builder and electron-updater](https://www.electron.build) (MIT)
- [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause)
- [Phosphor Icons](https://phosphoricons.com) (MIT)
- [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) (SIL Open Font License)
- Accuracy formulas from [Lichess](https://lichess.org/page/accuracy)

Pieces and other artwork come from chess.com as the page loads and belong to Chess.com. None are included here.

## License

[MIT](LICENSE)
