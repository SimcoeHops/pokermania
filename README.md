# PokerMania — Texas Hold'em Practice Room

> **Disclaimer:** this is a silly experiment by one person who is, by his own admission, bad at poker and only marginally better at software; please do not take anything here seriously, least of all the coach.

A fully local, no-backend **No-Limit Hold'em cash-game simulator** for getting comfortable before you sit down in a real card room.
You play against 1–9 AI opponents with distinct, human-like styles and a dealer with a personality, while a coach panel shows
live odds and plain-English advice. It's meant to be useful *and* funny.

**Play:** open `index.html` (the lobby; poker is `poker.html`, blackjack is `blackjack/`) in a modern browser (works from disk), or run `npm run serve` and visit http://localhost:8080.

**Install it like an app:** open the GitHub Pages link in Safari on an iPhone, tap Share → *Add to Home Screen*. It then opens full-screen and works offline (`sw.js` keeps the newest build, pictures and sounds; the optional dealer voice packs are kept once used). An installed copy has its own storage, so move a game over with *Download save* / *Load save file*. Icons are drawn by `tools/make_icons.js`; `tools/bust.sh` also rebuilds the offline file list (`precache.json`).
Works on desktop and phones. No dependencies; fonts are bundled.

## Features
- **Table:** 2–10 handed, $1/$2 up to $25/$50, side pots, short all-ins (a short big blind still costs the full blind to enter; several short shoves that add up to a full raise re-open the betting), min-raise rules, uncalled-bet refunds, burn cards, a dealer who deals. Fold and a **Skip to next hand** button plays the rest of the hand out instantly.
  Room themes (green, neon blue, noir, burgundy) and 6 dealers drawn as Las Vegas dealer archetypes in uniform (veteran, sunny Strip dealer, gentle giant, lounge glamour, too-perfect concierge, grandma). Portraits come from `tools/dealer_jobs.json`.
- **Opponents:** 24 illustrated personas (fish, nits, maniacs, tilt-prone kids, trappers, solver-trained sharks…). Pick a mix or hand-pick every seat.
  Tap any opponent for a bio; turn on *Reveal opponent play-styles* in Settings to see how they actually play.
- **Odds & coach:**
  - Equity (exact vs one hand, Monte-Carlo vs many, and vs the *likely range* their betting implies), outs, pot odds, EV of calling.
  - Hand-type odds by the river and a 52-card tracker.
  - A coach recommendation plus a one-sentence plain-English "do this, because…". An equity badge sits on your hand;
    **long-press your cards** (or tap the badge) for the coach pop-up.
  - Coach levels: full coach, odds only, or *Vegas mode* (no help; peek if you must).
- **Review:** hand log, bankroll chart, graded decisions (calls, folds, bets, raises, checks), a **leaks report** (VPIP, PFR, 3-bet, c-bet,
  fold-to-bet…) against solid low-stakes ranges, and a chi-square shuffle audit.
- **Save & resume:** your game saves automatically after every hand in this browser (each person's browser keeps its own save). Resume from the start screen,
  or use *Download save* / *Load save file* to back up or move a game between devices.
- **Casino rules (optional):** rake ("no flop, no drop"), bot straddles, and run-it-twice when you're all-in. All off by default.
- **12-hand sessions:** the start screen's main button plays a short session with three goals (one about results, one about habits, one about the table), a progress bar under the header, and an end summary (grade, goals, a final ranking of everyone who sat down with their avatars, how it went, the dramatic moments, a little career history kept on this device). Free play is one tap away.
- **Table talk without an AI service:** every bot and dealer speaks from pre-written banks in `assets/lines/` (about 26,000 lines in each character's voice (bulk generated offline by `tools/gen_lines.js`, plus a hand-written premium layer in `tools/lines_hand/`), loaded lazily per seated character) and from a generative grammar (`js/grammar.js`, `js/grammar_data.js`, plus about 19,000 per-character fragments from `tools/gen_frags.js`) that assembles new sentences on the fly from nested wildcards, live game facts (pot, board, street, time of day, nicknames) and callbacks to things that happened earlier in the session. A director (`js/talk.js`) decides who speaks, how often and who answers whom. Nothing calls a model at play time, so it scales as static files.
- **Bots with signature habits:** floaters, draw-chasers, sticky top-pair callers, bullies, barrelers, overbet merchants, grudge-holders and bots with tells (`HOOKS` in `js/ai.js`).
- **Big-moment staging:** bad beats, coolers, caught bluffs and hero calls are detected (`js/drama.js`), tagged on the winner banner, remembered by the table and given a suspense beat before an all-in river.
- **Dealer commentary:** a dealer with 200+ lines of useful-but-snobby asides (pot odds, board texture, rules). Text, text + voice, or off.
- **Drills (optional):** turn on the Drills tab in Settings for quick preflop, pot-odds, outs and equity questions. Progress stays in your browser.
- **Winner shows when everyone folds (setting, on by default):** the winner flips their two cards when the rest of the table folds, so you can see what they had.
- **Sound effects:** each action sound has up to 8 takes (never the same one twice in a row) with a slight random pitch and volume change; the lose sound is about 30% quieter. `tools/make_sfx_variants.py` rebuilds the variations from the originals in `tools/sfx_orig/`.
- **Illustrated table art:** leather rail, woven felt, carpet background, card backs and chips (1, 5, 25, 100, 500) come from `assets/gfx/`; the drawn versions remain as fallbacks.
- **High-stakes table style (Settings > Table style):** tufted cognac leather rail, deep velvet felt, gold inlay and an art-deco gold-thread carpet.
- **Tidy chips (phones):** on a phone-shaped screen opponents get one small tower hugging their nameplate (height still shows their depth) and folded players show none; you keep your full rack. Settings → Chip stacks: Auto (Tidy on phones, Full elsewhere) / Full / Tidy / Off.
- **Chip stacks & lighting:** every player has a physical stack of chips beside their nameplate, sized to their depth in big blinds (compressed, so 400bb doesn't swallow the table) and drawn in side view with the real edge spots. Tight regulars keep neat columns, nits and old-timers build tall towers, loose/aggressive players leave a messy heap with a few loose chips. Bets slide out of the stack, the pot is a heap, and soft shadows (overhead lamp, contact shadows under plates, cards and chips) make it all sit on the felt. Turn the stacks off in Settings. Logic is in `js/stacks.js` (`tests/stacks.test.js`).
- **Alive table:** the dealer is a big medallion who breathes, blinks and moves their mouth while talking (three portraits per dealer: base, eyes shut, mouth open), flicks a hand as each card goes out, nods or shakes their head after a pot and leans in on all-ins. Cards arc out from the dealer, chips drop onto the felt column by column, and the pot streams to the winner in a few arcs. The winner gets a pool of light and a gentle vignette, their best five cards lift off the table, and gold sparkles scale with the pot. On Android, the phone vibrates on your turn and on wins/losses (Settings → Vibrate); a 🎙 button in the header mutes just the dealer's voice.
- **Your-turn chime with a mood:** with the full coach on, the chime's pitch hints the advice (the same chime at three pitches: a fifth higher = bet or raise, the plain chime = check or call, a fifth lower = fold). Switch it off in Settings; with odds-only or Vegas mode it is always the plain chime, so it never gives the answer away. The sounds are synthesised offline by `tools/make_chimes.py`.
- **Stadium table and action sheet (phones):** the table is a stadium (straight sides, round ends) scaled up about 10%, so the seats get usable lanes instead of curling round an oval; any seat that would land on another, on the dealer, the pot or the board is nudged clear. The action sheet is slimmer: the call price and the break-even percentage sit on the Call button, an unopened pot shows Check plus three one-tap bets (the slider is behind the arrow), and with the full coach on the Fold button grows when folding is right and shrinks when it would be a clear mistake. Only one speech bubble shows at a time on a phone.
- **Steady table, slim controls:** the action bar lives in a fixed slot, so the table never resizes or changes shape when it's your turn. On phones it is one slim row (Fold | Call | Raise ▲); the ▲ opens the size presets and slider as a popover over the table, and the default raise is one tap.
- **Rooms and High stakes:** six rooms (Strip classic, Fremont neon, High-roller noir, Velvet lounge, Royal salon, Jade lounge) change the felt and tint the leather rail and carpet to match. The High stakes table style also swaps in gold-rimmed chips and a gold-foil card back (`tools/hs_premium_jobs.json`; dealer blink/talk frames come from `tools/dealer_anim_jobs.json`).
- **Art pipeline (optional):** `tools/gen_image.js` generates art through OpenRouter from `tools/asset_jobs.json`, and `tools/process_art.py` keys and sizes it. The API key is never stored in the repo: set `OPENROUTER_API_KEY` in your shell or an untracked `.env`. Run with `NODE_USE_ENV_PROXY=1` behind a proxy. `npm test` fails if a key-like string is committed.
- **The read:** after the flop, the coach pop-up shows three short lines: *Their hands* (how strong a hand their betting suggests, e.g. "roughly the best 1 in 6"), *Your odds* (what you win vs what the price needs) and *Your move* (with a few words of why). At most one "💡" idea is added per decision (a set is hidden but trips are shared; how often a bluff has to work; why crowded pots fold more; why one pair is worth less deep), each shown only a few times. The 12-hand summary leads with how you *played* (decisions the coach calls sound) and treats the money as the short-sample noise it is.
- **Bet sizing:** when you are ahead and it is your bet, the coach quotes a size and why ("bet about $115, about two-thirds of the pot: straights, trips and two pair can still pay you") with the range most players would use, and the Bet/Raise button starts at that number. On the river the size comes from where your hand ranks among the hands they could hold and how many strong-but-beaten hands could still call; on earlier streets wet boards get a bigger bet (charge the draws) and dry ones a smaller one.
- **Metal action buttons:** Fold, Call and Raise are pre-rendered casino plates (brushed-steel bezels, brass for Raise, glossy enamel faces) stretched with a nine-slice, so the labels stay live text. Made with `tools/button_jobs.json` and `tools/process_buttons.py`.
- **Breathing portraits:** opponents rise and settle slightly out of step with each other (CSS only; still when folded or with reduced motion).
- **Table sounds:** a card slide on folds, a knock on checks, the showdown reveal, a ka-ching on big pots and a soft dealer bell on each new street (ElevenLabs takes in `assets/sfx/`, picked at random). The winner's chip sweep has its own recordings too (`potpush`).
- **Premium-hand shine:** a strong starting hand (roughly the top 8%: 66 or better, ATs+, AJo+, KQs) gets a gold ring of comets racing around your cards with a shimmer sound; AA, KK and QQ add jewel-coloured comets.
- **Pixel effects:** big plays get chunky, over-engineered particle effects: coins for every pot, fireworks and confetti for monster hands, storm clouds for bad beats, poofs for caught bluffs, a shockwave for all-ins, and folded cards burn away pixel by pixel in the colour of the table (a creeping white-hot edge, embers, then ash that falls and settles). Settings has a Pixel effects control (Auto, Full, Lite, Off): Auto runs a lighter version on touch screens, and a built-in governor steps down (and finally off) if a device can't keep up. Burning cards are drawn straight into a pixel buffer, so a fold costs very little. They also respect your device's reduced-motion setting.
- **All-in river:** when everyone is all-in and the river is still to come, the room dims, a generated snare roll builds, the table leans in a few percent and the last card turns over to a thud. It is short on purpose, and the same Settings switch turns it off. The roll is `assets/sfx/drumroll.mp3`, trimmed from a generated clip (the synth version in `js/audio.js` is the fallback).
- **Highlight reel:** the end-of-session summary shows your best pot and your worst beat as two cards, with the other player's wincing or grinning portrait.
- **Living opponents:** every opponent portrait blinks, moves its mouth while talking, grins when it wins and winces when it loses (four extra frames per portrait, made with `tools/make_avatar_jobs.py` and `tools/process_avatars.py`).
- **Winning hand panel:** after a showdown the best five cards are laid out large with your two hole cards marked. It stays until you tap or click it. In Settings you can switch it off, or let it close itself after 5-30 seconds.
- **Bluff ideas:** when a bluff is the right idea, the coach card offers a short, funny, real-life suggestion for how to sell it.
- **Session critique:** when you bust (or any time from the Stats tab) you get a rule-based read of your style, your biggest leaks and your best moment. It is plain maths on your own hands, no AI, with thousands of phrasing combinations that avoid repeating.
- **Recorded dealer voices (optional):** drop a voice pack in `assets/voice/<dealer>/` (with its `manifest.json`) and the Voice commentary mode plays whole recorded clips: asides, quips, street words, board-texture lines, card names and "X wins the pot". Numbers and amounts stay on screen. Dealers without a pack use the browser voice.
- **Learning aids:** tap or hover any underlined term (e.g. "AQo") for a glossary explanation; a searchable glossary lives under **?**.
- **Atmosphere:** recorded sound effects (with synth fallback), random off-topic table banter (toggle with 💬), four-colour deck option.
- **Shortcuts:** **F** fold · **C** check/call · **R/Enter** raise · **A** all-in · **↑/↓** bet size · **Space** next hand.

## Fair dealing
Every hand is a Fisher–Yates shuffle of all 52 cards using `crypto.getRandomValues` with rejection sampling (no modulo bias).
Opponents' hole cards never enter the page until a showdown (or the opt-in reveal), and the AI only sees what a human at the table could.
The evaluator is checked against all 2,598,960 five-card hands, and the engine has side-pot, chop, short-all-in and 4,000-hand chip-conservation tests.

## How the opponents think
Each persona is a set of traits (looseness, aggression, bluffing, stubbornness, fold-to-pressure, limping, c-betting, slow-playing, tilt, speed).
Decisions use position-based starting ranges, then Monte-Carlo equity against a range narrowed by your betting, with mistakes that grow as skill drops.
They tilt after bad beats, adapt to your tendencies, show timing and sizing tells, and chat. These are strong heuristics, not a solver.

## Share it
It's a static site, so any static host works. With **GitHub Pages**: repo *Settings → Pages → Deploy from a branch →* your default branch, `/ (root)`.
The site is then served at `https://<user>.github.io/pokermania/`.

## Development

Run `npm run bust` before pushing: it stamps asset URLs and `version.json` so phones never serve a stale build.
```
npm test                           # evaluator, odds and engine tests
npm run simulate                   # bot-vs-bot run: chip conservation + stats per persona
node tools/gen_preflop.js 250000   # regenerate js/preflop.js (starting-hand equity table)
node tools/gen_lines.js --speakers all [--premium]   # (offline) write dialog banks to tools/lines_src + assets/lines via OpenRouter; resumable, budgeted
node tools/gen_frags.js --speakers all               # (offline) per-character grammar fragments
node tools/build_lines.js                            # rebuild assets/lines/*.js from tools/lines_src (no network)
ELEVENLABS_API_KEY=… node tools/gen_sfx.js   # regenerate sound effects (see tools/sfx_prompts.json)
```
Code is plain scripts under a global `PM` namespace: `core` (RNG, cards, evaluator) · `odds` · `holdem` (engine) · `ai` · `profiles` ·
`blurts` · `dealers` · `coach_rules` · `coach_insight` · `fx` · `glossary` · `audio` · `cardsvg` · `ui` · `panel` (odds, coach, stats) · `app` (setup and session flow).

## Credits & assets
Written with Claude (Anthropic). Fonts (Cinzel, Inter, Playfair Display) are open-licensed. Avatars are AI-generated (Google Gemini) and
sound effects were generated with ElevenLabs, both made for this project; no license is granted to reuse them without the owner's permission.
Copyright © 2026 SimcoeHops. All rights reserved: the code, art, audio, dialog banks and characters may be viewed, but not copied, redistributed or sold without permission.
Dialog lines were written by LLMs (via OpenRouter) and the dealer voices and sound effects are synthetic; every character and bio is fictional satire. This is a play-money practice tool, not real-money gambling, and nothing here is financial or gambling advice.
Fonts are bundled under the SIL Open Font License 1.1; see `fonts/LICENSE.md`.

## Multiplayer relay (optional)
"Play together" links use a tiny Cloudflare Worker (`worker/relay.js`) that only forwards the two WebRTC handshake messages; cards and bets travel directly between browsers. The public build points at the author's relay. To run your own: deploy `worker/relay.js` (see `worker/README.md`) and set `window.PM_RELAY` to its URL. The relay stores no accounts and no game data, and rooms expire on their own.
