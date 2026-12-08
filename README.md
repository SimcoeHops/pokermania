# PokerMania — Texas Hold'em Practice Room

A fully local, no-install, no-network **No-Limit Texas Hold'em cash-game simulator**. You sit at a Vegas-style table
(1–9 opponents + a dealer) against AI players that behave like human players of very different skill levels, while a
side panel shows exact odds, outs, pot odds and a live card tracker — built for practising toward real casino play.

**Run it:** open `index.html` in any modern browser (works straight from disk), or `npm run serve` → http://localhost:8080.
Responsive: desktop, tablet and phone (portrait/landscape). No dependencies, fonts are bundled (SIL OFL), all art is SVG/CSS.

## What you get
- **Table:** 2–10 handed, a dealer who burns & deals, dealer button, blinds ($1/$2 … $25/$50), side pots, short all-ins,
  min-raise rules, uncalled-bet returns, odd-chip rule, run-out suspense, showdown highlighting of the best five cards.
- **Opponents (12 personas, 3 tiers):** Calling stations, maniacs, nits, tourists, old-school trappers, tilt-prone kids,
  TAG regulars, LAG pros and solver-style sharks. Choose the mix ("Vegas low-stakes", soft, tough, shark tank) or hand-pick every seat.
- **Live odds panel (updates every street):**
  - starting-hand rank (of 169) and percentile; made hand; how many possible opposing hands you currently beat
  - equity vs 1 random hand (**exact enumeration** post-flop; 250k-run table pre-flop), vs N random hands (Monte-Carlo), vs the *likely range*
    implied by opponents' betting
  - **outs** by category with rule-of-2/4 and exact next-card / by-river odds
  - **final-hand probabilities by the river** (exact post-flop; 40k-run MC pre-flop) — the Hold'em analogue of a video-poker pay table odds panel
  - pot odds, equity needed, EV of calling, and a **coach** recommendation (can be set to *Odds only* or *Vegas mode* = nothing until you "peek")
  - decision review: calls/folds are graded against pot odds
- **Card tracker:** 52-card grid (your cards / board / shown-down cards / unseen), remaining suits & broadway cards, burn count.
- **Hands & Stats:** hand history, bankroll chart, VPIP/PFR/AF, a tracking-style HUD of your opponents, and a **shuffle audit**
  (χ² tests of rank/suit frequencies over every card dealt).
- Synthesized casino sound (no audio files), four-colour deck option, keyboard shortcuts: **F** fold · **C** check/call · **R/Enter** raise ·
  **A** all-in · **↑/↓** adjust bet · **Space** next hand.

## Fair dealing
Each hand shuffles all 52 cards with Fisher–Yates driven by `crypto.getRandomValues`, using rejection sampling (no modulo bias).
Opponents' hole cards are never placed in the page until shown down, and bots only see what a human at the table could see.
The hand evaluator is verified against all 2,598,960 five-card hands (exact category counts), and the engine has side-pot,
chop and 4,000-hand random-chaos (chip-conservation) tests.

## How the opponents "think"
Each persona has numeric traits: looseness, aggression, bluff frequency, call-station tendency, optimism, fold-to-pressure,
limp rate, c-bet frequency, slow-play, tilt susceptibility, and think-speed. Decisions mix:
pre-flop position ranges (from a computed 169-hand ranking) → pot-odds/equity play post-flop using Monte-Carlo equity against a
*narrowed* range (better players narrow ranges from your bet sizes; weak players mostly treat you as random) → noise that grows as skill drops.
Tilt builds after bad beats and loosens/aggravates play; stronger bots adapt to your tendencies (aggression and fold-to-bet) and
bluff you more if you fold a lot. Bet sizing leaks info for weak players, think-time varies (snap-calls, tank-calls), and they chat.
These are strong heuristics, not a GTO solver — use the Stats tab to see how each persona actually plays.

## Dev
```
npm test              # evaluator / odds / engine tests
npm run simulate      # bot-vs-bot run: chip conservation + VPIP/PFR/AF per persona
node tools/gen_preflop.js 250000   # regenerate js/preflop.js
```
Layout: `js/core.js` (RNG, cards, evaluator) · `odds.js` · `holdem.js` (engine) · `ai.js` · `ui.js` · `panel.js` · `app.js` · `cardsvg.js`.

## Credits & assets
- **Code:** written with Claude (Anthropic). Fonts (Cinzel, Inter, Playfair Display) are open-licensed Google Fonts.
- **Avatars** (`assets/avatars/`): AI-generated illustrations (Google Gemini), made for this project.
- **Sound effects** (`assets/sfx/`): generated with ElevenLabs sound generation for this project.
- All people, bios and "blurts" are fictional and satirical; any resemblance to real people is coincidence.
- No license is granted for reuse of the art or audio without the owner's permission. This is a personal practice tool, not real-money gambling.
