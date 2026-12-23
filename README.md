# PokerMania

> A silly experiment by one person who is, by his own admission, bad at poker and only marginally better at software. Please don't take anything here seriously, least of all the coach.

A play-money casino practice room that runs entirely in the browser, with no backend and no build step. It's built for getting comfortable before you sit down at a real low-stakes cash game, and it's meant to be useful *and* funny.

**Play:** open `index.html` (the lobby) in a modern browser, or run `npm run serve` and visit http://localhost:8080. On an iPhone, open the site in Safari and choose Share → *Add to Home Screen* for a full-screen app that works offline.

## What's in it
- **Texas Hold'em** (`poker.html`): $1/$2 up to $25/$50, 2-10 handed, side pots, straddles, optional rake and run-it-twice.
  - **Modes:** a 12-hand session with goals and an end summary, free play, or a tournament with blind levels (each level changes the room and dealer).
  - **Opponents:** 54 illustrated characters (fish, nits, maniacs, sharks…) and six dealers. Every character blinks, talks, wins, loses and reacts with extra moods (smirk, side-eye, gasp, glare, yawn…) as the hand plays out. Opponent stats and profiles are hidden unless you turn them on.
  - **Coach:** live equity, outs, pot odds, hand ranges implied by betting, a raise-vs-call comparison and a plain-English recommendation, with levels from full coach down to "Vegas mode" (no help). Review tools include a hand log, graded decisions and a leaks report.
  - **Pre-action queue:** tap check/fold, call, or call-any ahead of your turn; it fires on your turn unless the action changes. Bots that fold can peek at what they would have had.
  - **Drills (opt-in):** preflop, pot-odds, outs and equity questions.
  - **Feel:** win-streak "on fire" effects, card and chip physics, all-in face-offs, sound effects, optional dealer voices and table banter.
- **Blackjack** (`blackjack/`): Vegas rules, basic-strategy feedback and a card-counting trainer.
- **Big Two** (`bigtwo/`): the climbing card game with Hong Kong, Singapore, Pusoy Dos and Taiwan-bomb rule sets (each rule tweakable), 15 trash-talking opponents, three table themes, Rank/Suit/Smart hand sorting and a coach. The engine (`bigtwo/js/engine.js`) and bot (`bigtwo/js/ai.js`) are DOM-free and tested (`tests/bt_*.test.js`). It plays together too (👥): the host's browser runs the real game, up to three friends take bots' seats over the same invite-link relay, and each guest only ever receives their own hand plus the public table (`bigtwo/js/mp.js`; the mirror logic is `Game.viewFor`/`loadView` in the engine, covered by `tests/bt_mp.test.js`; `tests/e2e/bt_mp*.e2e.js` drive two real browsers).
- **Play together:** host a table and share a link or QR code with friends, with bots filling empty seats. Cards and bets travel directly between browsers (WebRTC). A small Cloudflare Worker (`worker/relay.js`) only passes the connection handshake and keeps anonymous daily totals of rooms created and joins (a date and two numbers, nothing about people). To use your own relay, deploy it (see `worker/README.md`) and set `window.PM_RELAY`.

## Learn Hold'em

`learn.html` is an interactive tutorial for people new to poker, taught by Nana Pearl. It runs on the real table with the real game engine, using a rigged deck and scripted opponents so each lesson plays out the same way every time.

- 17 chapters in two tracks: the hands, then Hold'em itself. A short placement quiz picks the starting point.
- Quizzes, a hand ladder, pot-odds sliders, "who wins?" picks, and guided hands with spotlight rings and questions.
- Leave any time and resume (progress lives in `localStorage`), jump to any chapter from the menu, with a cheat sheet, glossary tooltips and optional read-aloud.
- Content is in `js/learn_content.js`; `tests/learn.test.js` plays every scene through the real engine.

## Fair dealing
Every hand is a Fisher-Yates shuffle of all 52 cards using `crypto.getRandomValues` with rejection sampling. Opponents' hole cards never enter the page until showdown (or the opt-in reveal), and the bots only see what a person at the table could. The evaluator is checked against all 2,598,960 five-card hands, and the engine has side-pot, chop and chip-conservation tests.

## How the opponents think
Each persona is a set of traits (looseness, aggression, bluffing, stubbornness, tilt…). Decisions combine position-based ranges with Monte-Carlo equity against a range narrowed by your betting, with mistakes that grow as skill drops. They are strong heuristics, not a solver, and the coach is a teaching aid, not gospel.

## Development
Plain scripts on global namespaces (`PM` for poker, `BJ` for blackjack); the engines (`js/holdem.js`, `blackjack/js/engine.js`) are DOM-free and tested.

```
npm test             # engines, coach, tournament, multiplayer relay, secret scan…
npm run simulate     # bot-vs-bot run: chip conservation and per-persona stats
npm run check:layout # overlap check across phone and desktop layouts
npm run bust         # stamp asset hashes and version.json (run before publishing)
```
Hosting is any static host, such as GitHub Pages. The tools in `tools/` that generate art, dialog and sound effects are optional and need your own API keys, which must never be committed (`npm test` fails if a key-like string is found).

## Credits
Written with Claude (Anthropic). Avatars and art are AI-generated, dialog lines were written by LLMs, and the sound effects and dealer voices are synthetic. Fonts (Cinzel, Inter, Playfair Display) are bundled under the SIL Open Font License 1.1 (`fonts/LICENSE.md`). Every character and bio is fictional satire. This is a play-money practice tool, not real-money gambling, and nothing here is financial or gambling advice.

Copyright © 2026 SimcoeHops. All rights reserved.
