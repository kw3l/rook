<div align="center">

<img src="assets/icon.png" width="84" alt="">

# Rook

**Chess.com, but yours.**<br>
A Windows app for chess.com with themes, living boards, deep statistics and game reviews.

<a href="https://github.com/kw3l/rook/releases/latest"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/download-dark.png"><img src="docs/download-light.png" width="232" alt="Download for Windows"></picture></a>

<sub>Free and open source · Windows 10 and 11, 64-bit · [What's new](https://github.com/kw3l/rook/releases)</sub>

<br>

<picture><source type="image/avif" srcset="docs/showcase.avif"><img src="docs/showcase.webp" width="960" alt="Rook in 43 seconds: a chess.com page turns into Rook, moves glide over twelve boards, then the effects, game tabs, clocks, statistics, a game review, the lights, hiding buttons, and twelve themes in a row"></picture>

<sub>[Download the video with sound](https://github.com/kw3l/rook/raw/main/docs/showcase.mp4) (43 seconds, 1080p, 10 MB)</sub>

</div>

> [!WARNING]
> **Rook is unofficial, and you use it at your own risk.** It isn't made, endorsed or supported by Chess.com.
> Chess.com's [user agreement](https://www.chess.com/legal/user-agreement) doesn't allow unauthorized third-party
> software that modifies its service, and Rook restyles the site and adds to it. Chess.com could act against an
> account that uses it. Read [Fair play](#fair-play) before you play rated games in it.

Rook runs the real chess.com in a window of its own, so your account, games and friends are all there.

**[Themes](#themes)** · **[Effects](#boards-that-show-the-move)** · **[Make it yours](#make-it-yours)** ·
**[Clocks](#clocks)** · **[Tabs](#made-for-playing)** · **[Statistics](#statistics)** · **[Reviews](#game-reviews)** ·
**[Fair play](#fair-play)** · **[Get started](#get-started)**

## Themes

Thirteen themes. Each is a dark room with one light in it, and brings the board, the clock and the effects that belong there.
One click changes all of it, in chess.com's pages and in Rook's own. One more gives you chess.com's own look back.

![Twelve of the themes on the same game](docs/themes.webp)

<div align="center"><sub>Carbon, Midnight, Aurora, Evergreen, Dusk, Sakura, Ember, Glacier, Royal, Neon, Garnet, and OLED in true black. The thirteenth, Noir, is in the film below.</sub></div>

## Boards that show the move

Pieces leave a soft trail, captures fade or drift off as dust, a king in check lights up, and the room dims at checkmate.
It works on every board, chess.com's own included, where the effects take the colour of that board's highlights.

![Six of the living boards playing the same moves, each with its own effects](docs/boards.webp)

It's all light, shadow and the board's own squares. Everything fades in and out, also when the next move comes early.
Eleven living boards also have a surface that answers each move with one slow breath of light.

![The Effects tab, with a small board that plays each effect as you choose it](docs/effects.webp)

Pick one of seven sets, then change any part of it: the trail, the landing, captures, check, checkmate, whose turn it is and
the last move. Each has its own styles and strength, and a small board plays your choice right away.

A king in check isn't marked while you play a person, and one switch keeps live games free of effects altogether. Rook never
moves or animates chess.com's pieces, so dragging is chess.com's own.

### Cinema

<picture><source type="image/avif" srcset="docs/cinema.avif"><img src="docs/cinema.webp" width="960" alt="The end of Morphy's Opera Game played as a film: each piece lands in a flash of its own colour, sparks rise past the board's edge, a red beam runs to the king, and the board goes dark at checkmate"></picture>

For when soft light isn't enough. Each piece lands in a flash of its own colour, captures throw sparks past the board's
edge, a beam runs from the checking piece to the king, and checkmate turns the board dark red. Choose the **Noir** theme,
or the **Cinema** set on any board.

In a [review](#game-reviews), press **Film** and the game plays by itself, with a camera that follows the moves. The camera
is only there: on chess.com's pages the board stays still.

## Make it yours

![The Page tab: ticks for the parts of chess.com's pages, with most of the menu, the ratings and some buttons hidden](docs/buttons.webp)

- **Buttons**: show or hide nearly forty parts of chess.com's pages, from Flip board to ratings. Point at anything else to
  hide it too, and bring it back whenever you like.
- **Colours**: the page, the buttons, the squares and the effects, with a picker or a colour code.
- **Light**: drag two lights to where they should shine from, and set their colour, strength and size.
- **Parts**: boards, ten clocks, fifteen piece sets and five icon sets, in any combination, and your own CSS.

Save the result as a theme of your own, or press **Copy to share** and send it to someone. They press
**Paste a theme**. Such a text can only hold colours, numbers and a name.

## Clocks

Large digits that keep their size and place from the first minute to the last tenth, and turn red when time is short.
The meters glide instead of jumping, and the turn changes hands the moment the move is made. Bot games without a timer get a
stopwatch for each side.

![The ten clocks: waiting, running and nearly out of time](docs/clocks.webp)

## Made for playing

![Three games as tabs in the top bar, each with its position, opponent and time](docs/tabs.webp)

- **Your games are tabs.** Each shows its position, your opponent and your time, and lights up when it's your move.
  Do puzzles while your opponent thinks: the game keeps running. When it's your move and you're elsewhere, Windows
  notifies you.
- **Nothing gets in the way.** In a live game Rook holds back alerts about daily games and closes its own panels. Back
  does nothing, and reloading takes two presses.
- **Pages are ready before you ask.** On the PC Rook was built on, the new-game page shows in about 10 ms instead of
  1.3 seconds.
- **Everything grows with the window.** Text, clocks and menus keep their proportions on a big screen. Drag the board's
  bottom right corner to make it smaller; double-click the corner for full size.
- **One key to the next game.** After a game, N starts a new one and R reviews it.

## Statistics

![All stats: rating, what stands out, and openings](docs/stats.webp)

Up to two years of your games: score against what the ratings predicted, the level you performed at, openings as White
and Black, results by opponent, game length and time of day, and the things that stand out.

## Game reviews

![A game review with accuracy, a graph of the game and a better move](docs/review.webp)

Stockfish reviews your finished games on your own PC: accuracy, mistakes and blunders, a graph of the game, and what
would have been better. Review one game, or a batch to see accuracy across your statistics. **Film** plays the game back
like a [short movie](#cinema).

Stockfish (about 80 MB) is downloaded from its official release the first time, and checked against a known
fingerprint before it runs. Accuracy uses the formulas Lichess publishes, so it differs from chess.com's number.

## Fair play

- Rook gives no help during a game: no evaluation, hints or best moves. The dots that show which squares a piece reaches
  only appear in finished games and reviews.
- Only finished games can be reviewed. While a live game against a person is open, all of Rook's reviews and
  full statistics are closed, and a running review stops. A live game page that Rook can't read counts as one.
- Rook never makes a move or presses one of chess.com's buttons for you.

## Get started

1. **[Download the installer](https://github.com/kw3l/rook/releases/latest)** (`Rook-Setup-….exe`, about 120 MB) and
   open it. It installs for your Windows account only and needs no administrator rights.
2. The installer isn't signed yet, so Windows may show "Windows protected your PC". Choose **More info**, then
   **Run anyway**, if you downloaded it from this page.
3. Press **Sign in**. Rook signs in through your default browser.

Rook looks for new versions by itself. When there is one, **Update** appears in the top bar. Nothing is downloaded or
installed until you press it, and never during a live game.

## More

<details>
<summary><b>Shortcuts</b></summary>

| Keys | Action |
| --- | --- |
| Ctrl+N | New game |
| Ctrl+Tab, Ctrl+Shift+Tab | Next or previous game |
| Ctrl+` | The game where it's your move |
| Ctrl+1, Ctrl+2 to 9 | Browsing, then each game |
| Ctrl+W | Close a finished game |
| N, R | After a game: new game, review |
| Space, C, P | In a review: your next mistake, copy the PGN, play the film |
| Space, Esc | In the film: pause, stop |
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

</details>

<details>
<summary><b>The themes and living boards</b></summary>

| Theme | The light | Board | Clock |
| --- | --- | --- | --- |
| Carbon | A white lamp over black metal | Graphite | Key |
| Midnight | The moon over deep water | Tide | Line |
| Evergreen | Daylight through pines | Facet | Dial |
| Dusk | Copper on the horizon, under a plum sky | Dusk | Glow |
| Aurora | Northern lights, green into violet | Aurora | Frame |
| Sakura | Blossom at night | Blossom | Outline |
| Ember | Coals in a dark room | Ember | Level |
| Glacier | Cold light through ice | Glass | Seconds |
| Royal | Violet velvet, gold thread | Velvet | Duo |
| Neon | A city after rain | Grid | Frame |
| Garnet | Wine red, plain and quiet | Garnet | Key |
| Noir | A dark stage that every move lights | Noir | Glow |
| OLED | None: true black, only the board is lit | Club | Key |

| Board | Looks like | What a move does |
| --- | --- | --- |
| Tide | Blue water | One wide, soft light spreads outward |
| Dusk | Copper fading into plum | The sky around it warms |
| Graphite | Dark metal under a lamp | The lamp follows the piece |
| Facet | Cut green stone | The stones near it catch the light |
| Aurora | Northern lights | The green drifts toward it |
| Blossom | Pink into violet | A soft light opens |
| Ember | Coals, dark at the top | The square glows and cools |
| Glass | Clear blue glass | One soft reflection crosses it |
| Velvet | Purple cloth | The cushions near it catch a gold light |
| Grid | Neon tubes | The lines around it light up |
| Noir | A dark stage | The lamp follows the piece |

There are nine plain boards as well, chess.com's own among them. Rook follows Windows' setting for reduced motion.

</details>

<details>
<summary><b>How signing in works</b></summary>

Google refuses to sign in inside apps, so Rook signs in through your default browser.

- **Firefox**: if you're already signed in to chess.com there, Rook brings that over. Firefox keeps every site's
  cookies in one file, so Rook makes a copy of that file, reads only chess.com's rows from it and deletes it
  straight after.
- **Edge, Chrome or Brave**: Rook opens a separate window with its own profile. Your everyday profile is
  never opened.

Rook asks before it does either. You can also sign in on the page itself with an email and password.
Settings → Account → Sign out signs out of Rook only.

</details>

<details>
<summary><b>Privacy</b></summary>

Rook has no server, no account and no analytics. Settings, statistics and reviews stay on your PC in
`%APPDATA%\Rook`. It talks to chess.com, and to GitHub to look for updates and to
download them and Stockfish. Common ads and trackers are blocked by default; you can switch that off in Settings.

To websites, Rook identifies itself as Chrome, the browser engine it runs on.

</details>

<details>
<summary><b>Updating and removing Rook</b></summary>

Rook looks for a new version after it starts and every six hours. Press **Update** to download it, and once more to
restart into it. You can also check by hand, or switch it off, in Settings.

To remove Rook, use Windows' own Installed apps list. Your settings and reviews stay in `%APPDATA%\Rook` until you
delete that folder.

</details>

<details>
<summary><b>Run it from the source, and how it is built</b></summary>

You need [Node.js](https://nodejs.org) 22.12 or newer.

```
npm install
npm start
```

`npm run dist` builds the installer into `dist/`.

Electron and plain JavaScript, with no build step apart from the installer's.

```
src/main.js           window, pages, game tabs, tray, notifications
src/themes.js         themes: their colours, light, and the board and clock they bring
src/looks.js          clocks, boards, pieces, sizing and the restyle
src/effects.js        the board's effects: styles, strengths and sets
src/discord.js        what you're doing, on your Discord profile
src/icons.js          icon sets
src/parts.js          the parts of chess.com's pages you can hide
src/site/             runs in chess.com's pages: clocks, boards and effects, game state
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

</details>

## Contributing

Ideas, bug reports and code are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) shows how to run Rook and lists small things
to start with, such as a new board or theme.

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
