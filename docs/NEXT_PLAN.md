# PokerMania: next plan

Written 10 Dec 2026 against `main` at `3d32a02`. Author wore two hats: the engineer who will own this code for years, and the player who has spent twenty years at $1/$2 to big-room tables.

How this was made: read every file in `js/`, `css/style.css`, `index.html`, `tests/`, `tools/`. Ran `npm test` (110 checks, all pass, 3 s), `npm run check:layout` (84 layouts, 0 overlaps), `npm run check:advice` (141 fuzzed decisions, no issues), `tools/simulate.js` (bot-vs-bot, 39,000 hands across four line-ups), and played two full 12-hand sessions in Playwright at 393x760 (one following the coach to the letter, one playing like a loose beginner), plus 9-handed screenshots at 393x760 and 360x640. Quotes and numbers below come from those runs. Where I am guessing, I say so.

---

## 1. Executive summary

PokerMania is in better engineering shape than most hobby projects: the rules engine is correct and well tested (side pots, short all-ins, rake, straddle, run-it-twice all have chip-conservation tests), the phone layout is steady, and the table feels alive. The weak link is the teacher. The coach and the bots share one opponent model that treats a "range" as "the top X% of preflop hands". That model cannot see that a big turn and river bet usually means a made hand, so on later streets the coach overstates the equity of one-pair and ace-high hands and tells you to call. In my second session it advised calling flop, turn and river with A♥J♥ on 2♠2♣7♦7♠6♦, graded all three calls "Good call", and I lost 100 big blinds to Q7. That is the single most expensive leak a beginner brings to a real $1/$2 table, and the app currently trains it in.

**Three biggest opportunities**
1. Make the coach trustworthy after the flop (guard rails now, a real postflop range model next). This turns a good toy into a real teacher.
2. A "card-room ready" track: procedure and etiquette (verbal declarations, string bets, acting in turn, tabling hands, tipping), a "Live $1/$2" table preset (9-handed, limp-heavy, big opens, few bluffs), and the emotional side (variance, tilt, stop-loss).
3. More decisions per session and a review of them. Following the coach, my first session was 12 folds and "Played 0 of 12 hands". Process goals plus a short post-session review of the key spots would make each session teach something.

**Three biggest risks**
1. The coach endorses calling down. Every session played with it reinforces the wrong habit (see P1).
2. 520 KB of dense JavaScript on one global, no CI, and the coach logic is welded into HTML rendering in `panel.js` with no unit tests. A cheaper model will change advice without any test noticing.
3. Saves live in `localStorage` inside an in-app browser, which can be wiped, and the only backup is a blob download that many iOS in-app web views do not support (I have not tested this on the owner's exact app; it is a known WKWebView limitation).

---

## 2. Software audit

Severity: **High** = a player is misled or loses data, **Med** = visible bug or real maintenance trap, **Low** = tidy-up. Size: S (under an hour for a cheap model), M (half a day), L (multi-session).

| ID | Area | Evidence | Severity | Fix | Size |
|---|---|---|---|---|---|
| S1 | Coach architecture | Advice (`js/panel.js:144-211` `renderAdvice`) and grading (`panel.js:213-247` `gradePre`, `grade`) build HTML and decide actions in the same functions, and read shared state `P.coach`. No test touches them; `tests/critique.test.js` covers only the session critique text. | High | Move the decision rules into a pure file (`js/coach_rules.js`) that returns data; `panel.js` only renders. Start with the rules being changed (tickets T5, T6) rather than a big-bang move. | M |
| S2 | Vegas mode leaks help | `js/ui.js:340` calls `PM.commentary.heroTurn` on every hero turn with no coach-level check; `js/commentary.js:76-84` says "You need about 37% equity to break even". In Vegas mode the action bar correctly hides the number (`app.js` `humanAct`), but the dealer says it out loud. | Med | Skip `heroTurn` when `PM.panel.state.level === 'blind'` and not peeking. | S |
| S3 | Opponent stats shown by default | `panel.js:373` renders the "Table HUD" card (VPIP, PFR, AF per opponent) on the Stats tab regardless of `UI.cfg.hud`. Standing decision: opponent stats hidden by default. | Med | Render that card only when `UI.cfg.hud` is true. | S |
| S4 | Broken dealer line at session end | `js/app.js:177` passes `{ streak: String(PM.session.goalsDone(sess)) }`. Pearl then said "A 1-hand slide to end the night" (1 = goals cleared, not a streak). | Med | Pass the real trailing win/loss run; omit `streak` when it is under 2 so `talk.pick` skips those lines. | S |
| S5 | "You takes down $237" | 356 bank lines start a clause with `{opp} <verb>s` (counted over `assets/lines/*.js`). When the slot resolves to "you" the grammar breaks; seen live in session 2, hand 2. Also `commentary.js:94` third template gives "A Pair of Jacks wins you for $353". | Med | In `talk.js` `pick()`, drop candidates where a slot whose value is "you" is followed by `'s` or a third-person verb (`is/was/has/does` or a word ending in `s`). Reword the commentary template to "… wins it for X: $Y". | S |
| S6 | Lines contradict the table | 58 lines call the dealer "she/her" (three of six dealers, Sal, Chief and Dale 3000, are not drawn as women); `marty` "Her name's Denise", "Four players, a dealer, and me"; `ana` "bad run at hand six"; `hank` "Only three people at this table". | Low | Edit the sources (`tools/lines_src/*.json`, `tools/lines_hand/*.json`), never `assets/lines/*.js` directly, then `node tools/build_lines.js`. Add a lint test so it stays fixed. | S |
| S7 | iPhone zooms on focus | `css/style.css:141` `#rAmt` is 14 px, `select` 12 px, `.gsearch` 14 px. iOS Safari zooms the page when an input under 16 px gets focus, so tapping the raise amount box zooms the table. | Med | `font-size:16px` for `input, select` under `@media (max-width:900px)`. | S |
| S8 | Bubbles collide on phones | Screenshots at 393x760 (hand 5) and 360x640 (9-handed): two or three bot bubbles overlap each other and the dealer line, and bet chips sit on top of the dealer's text. `tools/overlap.js` only checks chip racks against the hero's cards and plates. | Med | On narrow screens allow one bot bubble at a time (queue the rest), hide the dealer line while a bubble covers it, and extend `overlap.js` to fail when `.bubble`, `#dealerSay` and bet chips intersect. | M |
| S9 | Save data fragility | Five storage keys (`pokermania.v1`, `.save.v1`, `.last.v1`, `.career.v1`, `.drills.v1`), no migration code; backup is a blob download only (`app.js` `exportSave`); `resumeSession` copies `d.cfg` from a file without a whitelist; nothing saves on `pagehide`. | Med | Add "Copy save code" / "Paste save code" (base64 JSON, works in any web view), whitelist `cfg` keys on load, and a tiny `PM.store` with a version number and `migrate()`. | M |
| S10 | Stale tool | `tools/play.js:9` clicks `#goBtn`, which no longer exists on the welcome screen (now `#wFast` / `#w12`). | Low | Point it at `#wFast` and the local server, or delete it. | S |
| S11 | No single "verify" command, no CI | `npm test` is fast (3 s); layout (2m40s) and advice fuzz (2m10s) need a server and are run by hand. 50 commits in two days went straight to `main`. | Med | Add `npm run verify` that starts the server, runs all three and stops it. CI is an open question (Q5). | S |
| S12 | Hidden assumption: hero is seat 0 | `ai.js` `onHandEnd` (`a.seat === 0`), `panel.js` `leakFlags` (`r.seat === 0`, `preflopAggressor === 0`), `setBadge` (`seatEl(0)`), `session.js` (`x.id !== 0`), while other code uses `isHuman`. Correct today because `newSession` and `cleanSave` force it. | Low | Add a `PM.HERO = 0` constant and a comment at each use; never add a "choose your seat" feature without fixing these. | S |
| S13 | Dead conditions | `ai.js:214` floater hook tests `info.info !== 0` (always true). `commentary.js:86` `heroFold` "checking was free" branch can never fire because Fold is disabled when checking is free (`app.js` `humanAct`). | Low | Delete the dead test and branch. | S |
| S14 | Repo clutter | `voice_request/` and `voice_request.zip` are tracked at the repo root and ship to Pages. | Low | Move under `tools/voice_request/` (and drop the zip). | S |

**Leave alone (engineer's list):** `js/holdem.js` (correct, heavily tested; any change risks chip conservation), `js/core.js` evaluator (verified against all 2,598,960 hands), the "classic scripts on one `PM` global" architecture (it is what makes `file://` work; converting to modules or adding a bundler costs more than it returns), the exact-equity cost (about 320 ms per flop on a desktop node, async and cached; fine), `blurts.js` and the `ai.js` canned-line fallback (only used when a bank fails to load; cheap insurance), the build label (owner will remove it).

**Things a cheaper model is likely to break:** the script order in `index.html` (a new file must go before its first user and into `tests/load.test.js`'s `order`); editing `assets/lines/*.js` instead of `tools/lines_src` (overwritten by the next build); forgetting `npm run bust` so phones load stale files; changing `cleanSave` / `session.clean` shapes without a migration (old saves silently vanish); and the `my !== sid` / `P.token` guards in `app.js` and `panel.js`, which stop stale async work from writing to a new hand.

---

## 3. Poker audit

| ID | Area | Evidence | Severity | Fix | Size |
|---|---|---|---|---|---|
| P1 | Coach endorses calling down | Session 2, hand 1: A♥J♥ on the button, board 2♠2♣7♦7♠6♦. Coach: flop "Call, ≈53%", turn "Call, ≈52%", river vs all-in "Call, ≈58%". Graded "Good call" three times; lost 100 bb to Q7. Hand 4: A♣Q♦ on 8♥4♠5♣8♠ facing $91 into $70: "Call, ≈59%"; lost to eights full. Root cause: `ai.js:79` `oppLimits` reduces a range to a cap on the preflop percentile, and `odds.equityMC` samples any hand under the cap. In node, A♥J♥ on that river has 0.59 equity vs a random hand and 0.56 vs the "top 25%"; no preflop cap can express "a big river bet is a made hand". | **Critical** | Now: a guard rail for bluff-catchers (T6). Next: a postflop range model that filters opponent hands by their strength on this board, given their actions (R1). | S now, L next |
| P2 | Bots call far too much | `tools/simulate.js`, 12,000 hands 9-handed: WTSD 52-70% for every persona (real low-stakes: regulars 25-32%, loose fish 35-45%). Win rates of +959 bb/100 (Sam) and -407 bb/100 (Linda); real live win rates are single or low double digits. The "sharks" Kaito (+21) and Priya (-87) do not beat a fish-heavy game; in a 6-shark line-up only Plum wins. | High | Same root cause as P1 (bots use `oppLimits` too). After R1, recalibrate traits against a target table and add a simulation regression test with tolerances. | L |
| P3 | Preflop re-raise advice is wrong | `panel.js:168-169` uses `pc < 0.04` as "premium": that includes 88, 99 and AQs (pct 0.029, 0.025, 0.036) but excludes AKo (0.0498). So 88 gets "3-bet / 4-bet for value… among the very best starting hands" (also facing a 4-bet), while AKo only gets "Call". | High | Explicit value tables: 3-bet QQ+ and AK; vs a 3-bet, 4-bet KK+ and AK, call QQ/JJ/AQs in position with depth; vs a 4-bet, continue only KK+ (AK when shallow). | S |
| P4 | No set-mining, BB defence too tight | `panel.js:170` calls a raise only if `pc < 0.2` or (BB, need < 30%, `pc < 0.45`). Session 1 hand 11: BB with 7♥6♦ getting 5.4:1 vs a min-raise was told to fold. 22-66 facing a raise are always folded outside the BB, even 100 bb deep. | Med | Set-mine any pair when the call is at most 1/15 of the effective stack; defend the BB vs raises of 3 bb or less with any pair, suited hand, two broadways or connected cards. | S |
| P5 | Open size inconsistent and online-sized | Coach opens to 2.5 bb + limpers (`panel.js:152`); drills say "about 3x" (`drills.js:29`); bots open 2-4x (`openX`). Live $1/$2 opens are typically $8-15 because live players call too much. | Med | One number everywhere: "3 big blinds, plus 1 for each limper; in a live $1/$2 room most opens are $10-15." | S |
| P6 | 6-max charts at a 9-handed table | `ranges.js:16-22` charts are 6-max; `chartFor` maps 9-handed UTG/UTG+1 to the 6-max UTG chart (66+, KQo, A2s+) and MP/LJ to the HJ chart. Leaks report targets are 6-max (VPIP 20-27%). The owner will sit at 9-handed tables. | Med | Add full-ring early-position charts and pick targets by table size (full ring VPIP about 15-22%). | S |
| P7 | Hand names flatter the player | Session 2 river screenshot: badge "Two Pair, Sevens and Twos 58%" when the player held A-J and was playing the board. Beginners overrate "two pair" and "a pair" that is on the board. | Med | Label relative to the board: "Ace-high (board has two pair)", "Playing the board". | S |
| P8 | Outs overcount | `odds.js:102-116` counts any category improvement. 6♠4♥ on K♥J♥2♥ showed "14 outs" (5 pairing cards + 9 hearts for a four-high flush) and advised "Semi-bluff or check". A♥K♦ on 7♣8♦2♠ shows 6 "outs" without a discount. | Med | Split "clean outs" (likely to make the best hand) from "weak outs" (bottom pair, low flush on a monotone board, a straight on a flush board); only suggest a semi-bluff with 8+ clean outs. | M |
| P9 | Session goals reward results and risky plays | `session.js:11-22` pool: "Finish ahead", "Win a showdown", "Win a pot of 20 bb", "Make a hero call… and be right", "Win a pot with a bluff". All depend on cards; the last two reward the two plays that cost beginners most at $1/$2. "Make 4 sound decisions" was cleared by folding 4-2, 5-3, 8-3. "Raise 3 times in 12 hands" asks for a 25% raise rate. Also `limped` (`session.js:40`) only counts a limp if nobody raised later in the hand. | Med | Process goals only (fold discipline, no limps, open every chart hand, c-bet a dry flop, fold one pair to a big river bet, respect a stop-loss). | M |
| P10 | "Bad beat" and "cooler" mislabel normal outcomes | `drama.js:37-39`: bad beat = loser was ahead on the flop or turn; cooler = trips or better lost in a 20 bb pot. Live banners: "BAD BEAT" for a pair of sevens losing to a flush on a 9♥8♥2♥ board; "COOLER" for ace-high calling down on a double-paired board, and for trips losing to a flush on a monotone flop. | Med | Label a bad beat only when the loser had at least 70% equity when the last chips went in (exact for two players); a cooler only when both hands were strong before the river. Teaching "that was normal variance" is part of the job. | S-M |
| P11 | "Bluff ideas" teach acting | `bluff.js:9-37`: "Look bored", "Sigh heavily", "Stack the chips neatly… Tidy people never bluff". In a real room, acting is the tell. Regulars read theatre. | Low | Keep the jokes, flip the lesson: same routine every time, chips in one motion, silence; jokes about tells to avoid. | S |
| P12 | Dealer as coach | The dealer reads break-even equity aloud every turn and says "Quick tip from the help: you did not need to fold there". Real dealers never advise; players advising during a hand breaks "one player to a hand". | Low | Give numbers to the coach only; make the dealer the voice of procedure ("Verbal is binding", "That's a string bet, it plays as a call"). | S |

**What is right and should stay:** fold-heavy preflop advice (the first session's 12 folds were all correct), "limping is a leak", pot-odds arithmetic (`callPot` correctly removes chips you cannot match), the rule-of-2-and-4 teaching, the run-it-twice explanation, rake as an option, the glossary tooltips, and the critique's tone.

### Concepts a beginner most needs, in teaching order

1. Fold most hands; position decides how many you play (taught; keep).
2. Raise or fold preflop, sized for a live room (P5).
3. Live procedure and etiquette: buy-in, posting, acting in turn, verbal declarations, string bet and one-chip rule, protecting your hand, tabling and "cards speak", the muck, tipping, straddle and button rules, calling "time" (not taught at all; the glossary has no etiquette section).
4. Big turn and river bets from unknowns at $1/$2 are strong; one pair is a bluff-catcher (P1).
5. Value-bet the people who cannot fold; do not bluff them.
6. Multiway pots need stronger hands; isolate limpers.
7. Implied odds and set-mining; reverse implied odds of weak aces (P4).
8. Stack depth and simple SPR: when one pair is good enough to stack off.
9. Reading the table in the first twenty minutes.
10. Variance, bankroll, tilt and leaving.

### What I wish I had known

1. Fold more. Three hands in four go in the muck before the flop. That is not boredom, that is the job.
2. When a stranger at $1/$2 bets big on the turn and again on the river, he has it. Your one pair is a bluff-catcher, and there are not enough bluffs at that table to catch.
3. Raise or fold before the flop, and raise bigger than the internet tells you: $10 to $15 at a $1/$2 table, a dollar or two more for each limper.
4. Do not bluff people who cannot fold. Bet your good hands bigger into the people who cannot fold.
5. The button is the best seat at the table. Play more hands there and fewer up front.
6. Say it out loud: "raise", "call", "all in". Then put the chips in, in one motion. Verbal is binding; a string bet costs you your raise.
7. Act in turn, keep a chip on your cards, and never throw a winner away. Table both cards and let the dealer read them. Tip a dollar or two when you win a pot.
8. A bad beat is when you got the money in as a big favourite. Losing to a flush draw that had 35% is a normal Tuesday. Buy in for the max and bring enough to lose it twice without caring.
9. Spend the first twenty minutes watching. Who limps? Who raises everything? What did they show down? Seat changes are free; ask for one.
10. Tilt is the most expensive hand you will ever play. Set a stop-loss, walk after a big pot, and leave when it stops being fun.

---

## 4. Roadmap

### Now (next one to two sessions)

| # | Item | Rationale | Who benefits | Effort | Risk |
|---|---|---|---|---|---|
| N1 | Text and flag fixes (S2, S3, S4, S5, S13) | Cheap, visible bugs; two of them break standing decisions | Owner, every player | S | Low |
| N2 | iPhone input zoom (S7) | The owner's main device zooms the table when the bet box is tapped | Owner | S | Low |
| N3 | Board-relative hand names (P7) | Stops the badge flattering "two pair" on the board | Beginners | S | Low |
| N4 | Fix `play.js`, add `npm run verify` (S10, S11) | Every later ticket is checked with one command | Whoever ships | S | Low |
| N5 | Pure `coach_rules.js` plus a bluff-catcher guard rail (S1, P1 part one) | Stops the coach endorsing call-downs; first tested coach logic | Beginners, the owner most | M | Med: changes advice; tests pin it |
| N6 | Preflop rules: value 3-bets, set-mining, BB defence, one open size (P3, P4, P5) | The most common decision in poker should be right | Beginners | S-M | Low |
| N7 | Process goals and a fold-friendly session summary (P9) | Goals stop rewarding luck and hero calls | Owner | M | Low-Med: save migration |
| N8 | Dealer line lint and fixes (S6) | Stops lines contradicting the dealer and table | Everyone | S | Low |

### Next

| # | Item | Rationale | Who benefits | Effort | Risk |
|---|---|---|---|---|---|
| R1 | Postflop range model shared by bots and coach | Fixes P1 at the root and P2 (bots calling too much) | Everyone | L | High: touches bots and coach; needs sim targets first |
| R2 | Bot recalibration with a simulation regression test | Sharks should win, fish should lose at believable rates, WTSD in real ranges | Realism | M | Med |
| R3 | "Card-room ready" track: 8-10 short procedure scenes at the table (buy-in, string bet, verbal, acting out of turn, tabling, tipping, straddle, missed blinds) plus an etiquette glossary section | The biggest gap between this app and a real room | Owner before his first casino trip | M | Low |
| R4 | "Live $1/$2" preset: 9-handed, $1/$2, rake on, straddle sometimes, limp-heavy bots, $10-15 opens, few river bluffs | Practise in the room he will sit in | Owner | M | Med (needs R1/R2 to feel right) |
| R5 | Post-session review: two or three key decisions replayed with the coach's take, and what happened after your folds | Turns 12 hands into a lesson | Everyone | M | Low |
| R6 | Clean outs (P8), drama labels by equity (P10), full-ring charts (P6) | Correct numbers and correct emotional framing | Beginners | M | Low |
| R7 | Bubble collision management on phones (S8) | Text over chips and over other text is unreadable | Owner | M | Low |
| R8 | Save code copy/paste, `PM.store` with migrations (S9) | Protects career data in an in-app browser | Owner | M | Low |
| R9 | Bluff ideas become "no-acting" lessons; dealer voice moves to procedure (P11, P12) | Same humour, right habits | Everyone | S | Low |

### Later

| # | Item | Rationale | Who benefits | Effort | Risk |
|---|---|---|---|---|---|
| L1 | Postflop spot trainer: real engine spots, graded by the coach, 20 decisions in five minutes | Decision volume without 30 minutes of folding | Owner | L | Med (needs R1) |
| L2 | Tilt and bankroll tools: stop-loss setting, "take a walk" prompt after a big loss, bankroll line in the career history | The emotional half of the game | Owner | M | Low |
| L3 | "Read the table" quiz after 20 hands: who is loosest, who never bluffs | Trains the first-twenty-minutes habit | Owner | M | Low |
| L4 | Accessibility: `aria-live` announcements for actions and your turn (none exist today), larger-text setting | Premium feel, other players via the public link | Others | M | Low |
| L5 | Split `app.js` (52 KB), `ui.js` (43 KB), `panel.js` (46 KB) into smaller classic scripts, only when touching them | Fewer collisions for cheap models | Maintainers | M | Med |

---

## 5. Execution tickets (Now horizon)

Rules for every ticket:

- Work on a branch, run `npm test` before and after. For UI tickets also run the Playwright check named in the ticket against `python3 -m http.server 8123` started from the repo root.
- Classic scripts on the global `PM` namespace only. No modules, no build step, no dependencies, no network calls at runtime.
- Nothing may overflow or overlap at 360-393 px wide.
- Never edit `assets/lines/*.js` by hand; edit `tools/lines_src/*.json` or `tools/lines_hand/*.json` and run `node tools/build_lines.js`.
- A new `js/*.js` file must be added to `index.html` before its first user and to the `order` list in `tests/load.test.js`.
- Ship procedure: `npm run bust`, commit, push the work branch, then push the same commit to `main`. Do not open a pull request, do not touch repo settings, do not add a licence, do not remove the build label.
- Opponent profiles, stats and drills stay hidden by default.

Tickets are ordered so each can ship alone. T5 must land before T6 and T7 only because they add to the file T5 creates; if T5 has not shipped, T6/T7 create the file themselves using T5's skeleton.

### T1. Small text and flag fixes

- **Goal:** fix five visible bugs without changing game behaviour.
- **Files:** `js/ui.js`, `js/panel.js`, `js/app.js`, `js/talk.js`, `js/commentary.js`, `js/ai.js`, `tests/talk.test.js`.
- **Steps:**
  1. `js/ui.js:340`: only call `dsay(PM.commentary.heroTurn(...))` when `!(PM.panel && PM.panel.state.level === 'blind' && !PM.panel.state.peek)`.
  2. `js/panel.js:373`: wrap the "Table HUD" `card-b` in `${UI.cfg.hud ? ... : ''}`.
  3. `js/app.js:177`: compute the trailing run from `sess.hands` (count from the end while `net < 0` for a losing session, `net > 0` for a winning one). Pass `{ streak: String(run) }` only when `run >= 2`, else pass `{}`.
  4. `js/talk.js` `pick()` (line 32): after building `ok`, filter out entries where any slot `k` with `String(ctx[k]).toLowerCase() === 'you'` matches `new RegExp('\\{' + k + '\\}(\'s|\\s+(is|was|has|does|\\w+s)\\b)')` on `e.t`. If nothing is left, return `null`.
  5. `js/commentary.js:94` third template: change to `` `${hand} wins it for ${w.isHuman ? 'you' : w.name}: ${fmt(...)}.` ``
  6. `js/ai.js:214`: delete `info.info !== 0 &&`. `js/commentary.js:86`: delete the `toCall === 0` branch of `heroFold` (keep the `aside(0.15, 'hero_folds', …)` return).
  7. `tests/talk.test.js`: register a fake bank with `"{opp} takes down {pot}"` and `"Nice pot, {opp}."` for one moment; assert that with `opp: 'you'` the first line is never returned across 50 picks.
- **Acceptance:** `npm test` passes, including the new talk test. Playwright: with `coach: 'blind'` in `localStorage['pokermania.v1']`, play 3 hands with `#wFast` and assert `#dealerSay` never contains "equity"; with default settings, open the panel Stats tab and assert no `.opptbl` element exists.
- **Do not touch:** `js/holdem.js`, the line banks, any CSS.
- **Model:** Haiku.

### T2. iPhone input zoom

- **Goal:** stop iOS from zooming when the raise box, glossary search or seat pickers get focus.
- **Files:** `css/style.css`.
- **Steps:** add at the end: `@media (max-width:900px){input,select,textarea{font-size:16px!important}}`. Check `#rAmt` (width 92 px) still fits the action bar; if the number clips, widen to 100 px in the same media query.
- **Acceptance:** `npm run check:layout` reports 0 overlaps. Playwright at 393x760 and 360x640: open the sizer (`#aSize`), assert `getComputedStyle(#rAmt).fontSize === '16px'` and that `#actionBar` bottom is within the viewport. Screenshot for the owner.
- **Do not touch:** desktop styles, JS.
- **Model:** Haiku.

### T3. Board-relative hand names

- **Goal:** the badge and the odds header say what the player's own cards are doing.
- **Files:** `js/odds.js`, `js/panel.js` (`setBadge` at line 120, `oddsSkeleton` at line 37), `tests/odds.test.js`.
- **Steps:**
  1. In `odds.js`, export the existing `boardCat` and add `handLabel(hole, board)`: if `board.length < 3` return `null`. Compute `s = evalCards(hole.concat(board))`. If `board.length === 5 && s === evalCards(board)` return `'Playing the board'`. If `catOf(s) > boardCat(board)` return `describe(s)` (unchanged behaviour). Otherwise return `RANK_NAME[highest hole rank] + '-high (board has ' + CAT_NAMES[boardCat(board)].toLowerCase() + ')'`.
  2. Use `PM.odds.handLabel` in `setBadge` and `oddsSkeleton` instead of `PM.eval.describe(...)`, keeping the `^a ` trimming.
- **Acceptance:** new asserts in `tests/odds.test.js`: AhJh on `2s 2c 7d 7s 6d` gives `"Ace-high (board has two pair)"`; 7h7c on `2s 2c 7d 9s Kd` gives a full house description; AhKd on `2s 3c 4d 5s 6d` gives `"Playing the board"`; KhQh on `Kd 7c 2s` gives `"a Pair of Kings"`. `npm test` passes.
- **Do not touch:** the evaluator in `core.js`, drama or talk text.
- **Model:** Haiku (Sonnet if the label logic gets fiddly).

### T4. Fix `play.js` and add `npm run verify`

- **Goal:** one command runs everything before a ship.
- **Files:** `tools/play.js`, new `tools/verify.sh`, `package.json`.
- **Steps:** in `play.js` load `http://localhost:8123/` and click `#wFast` instead of `#goBtn`. Write `tools/verify.sh`: run `npm test`; start `python3 -m http.server 8123` in the background from the repo root; wait until `curl -s localhost:8123/index.html` succeeds; run `node tools/overlap.js` and `node tools/fuzz.js turbo 2 30`; kill the server with a `trap`; exit non-zero if any step failed. Add `"verify": "sh tools/verify.sh"`.
- **Acceptance:** `npm run verify` exits 0 on current `main`; deliberately break a test locally and confirm it exits non-zero.
- **Do not touch:** the checks themselves.
- **Model:** Haiku.

### T5. Create `js/coach_rules.js` (pure, tested)

- **Goal:** start moving coach decisions out of the HTML code, with no change in behaviour.
- **Files:** new `js/coach_rules.js`, `index.html`, `js/panel.js`, `tests/load.test.js`, new `tests/coach_rules.test.js`, `package.json`.
- **Steps:**
  1. Create the file as a classic script: `(function(root){ 'use strict'; const PM = root.PM; ... PM.coachRules = { madeTier, betFrac }; })(typeof window !== 'undefined' ? window : globalThis);`
  2. `madeTier(hole, board)`: returns `'nothing'` if the player's cards add no category over the board (use `PM.odds.boardCat`, export it if T3 has not), `'one-pair'` if they make exactly one pair of their own (including a pair on a board pair: two pair where one pair is the board's), `'two-pair+'` otherwise.
  3. `betFrac(toCall, callPot)`: `toCall / Math.max(1, callPot - toCall)` (the bet as a fraction of the pot before it).
  4. Add `<script src="js/coach_rules.js">` after `ranges.js` and before `panel.js`; add `'coach_rules'` to `tests/load.test.js` `order` after `'ranges'`.
  5. `tests/coach_rules.test.js` with at least 8 table cases for `madeTier` (ace-high on a double-paired board is `'nothing'`, top pair is `'one-pair'`, a set is `'two-pair+'`, a pair of sevens on 7-7-x board with no seven in hand is `'nothing'`). Add it to the `test` script in `package.json`.
- **Acceptance:** `npm test` passes; `npm run check:advice` reports no issues; the app plays a hand in Playwright with no console errors.
- **Do not touch:** any advice text or thresholds (this ticket changes no behaviour).
- **Model:** Sonnet.

### T6. Bluff-catcher guard rail

- **Goal:** the coach stops recommending, and stops praising, calls with weak hands against big turn and river bets.
- **Files:** `js/coach_rules.js`, `js/panel.js` (`renderAdvice` postflop `toCall > 0` branch at line 177, `grade` at line 223), `tests/coach_rules.test.js`.
- **Constraints:** do not use hidden opponent profiles; only what a player at the table could know.
- **Steps:**
  1. Add `bluffCatch({ street, hole, board, toCall, callPot, outsClean })` to `coach_rules.js`. Return `true` when: street is `turn` or `river`, and `betFrac >= 0.5`, and `madeTier` is `'nothing'`; or street is `river`, `betFrac >= 0.66` and `madeTier` is `'one-pair'`; or street is `turn`, `betFrac >= 0.66`, `madeTier` is `'one-pair'` and the hand is not top pair. Exception: on the turn, return `false` if the player has 8 or more outs (until clean outs exist, use `PM.odds.outs(...).byCat` counts for flush and straight only).
  2. In `renderAdvice`, before the existing `eq > 0.7` test, if `bluffCatch(...)` is true: `cls = 'fold'`, `head = 'Fold (bluff-catcher)'`, plain text: "A bet this big on the {street} at a low-stakes table is usually a real hand. Your {label} only beats a bluff, and most players here don't bluff often enough to make this call pay. Fold, unless you've watched this player bluff before." Body: show the equity estimate with "(this estimate counts too many bluffs against big bets)". Store `P.coach.bluffCatch = true`.
  3. In `grade`, when `P.coach.bluffCatch` is true: a call records `verdict(true, 'That was a bluff-catch.', 'Big turn and river bets at low stakes are rarely bluffs. Calling here loses over time even when it wins this pot.')`; a fold records `verdict(false, 'Disciplined fold.', 'You let a one-pair hand go to a big bet. That fold saves more money than any bluff wins.')`. Never record "Good call" in this spot.
  4. Tests: the two hands from section 3 (P1) return `true`; top set facing a river shove returns `false`; a flush draw on the turn facing half pot returns `false`; a half-pot river bet against top pair returns `false`.
- **Acceptance:** `npm test` passes; `npm run check:advice` reports no issues; a Playwright script that seeds a hand with `PM.game.makeDeck` is optional (the unit tests are the gate).
- **Do not touch:** `ai.js` bot logic (bots change in R1), equity numbers shown elsewhere.
- **Model:** Sonnet.

### T7. Preflop rules: value 3-bets, set-mining, BB defence, one open size

- **Goal:** correct preflop advice for the spots that come up every orbit.
- **Files:** `js/coach_rules.js`, `js/panel.js` (lines 152-172), `js/drills.js:29`, `js/glossary.js` (open-raise entry if it states a size), `tests/coach_rules.test.js`.
- **Steps:**
  1. Add `preVsRaise({ cls, pos, raises, toCall, effStack, bb, need, canRaise })` returning `{ act: 'raise'|'call'|'fold', why: 'value'|'setmine'|'defend'|'position'|'weak' }`. Rules: `raises === 1`: raise QQ+, AKs, AKo; call any pair when `toCall * 15 <= effStack` (`setmine`); call AQs-ATs, KQs, KJs, QJs, JTs, T9s, 98s, AQo, JJ-77 when `pos` is BTN, CO or BB (`position`); in the BB call when `need <= 0.3` and the hand is a pair, suited, two cards T or higher, or connected with a gap of at most one and the low card 5 or higher (`defend`); else fold. `raises === 2`: raise KK+, AKs, AKo; call QQ, JJ, AQs when `pos` is BTN/CO/BB and `toCall * 10 <= effStack`; else fold. `raises >= 3`: raise (all-in) KK+, AK only when `effStack <= 40 * bb`; else fold. When `!canRaise`, keep the existing `eq >= need` call/fold rule.
  2. Replace the branches at `panel.js:168-171` with a call to `preVsRaise`, keeping one plain-English sentence per `why` (write them in the same voice as the existing text).
  3. Open size: `panel.js:152` becomes `(3 + info.limpers) * bb`. Drills text at `drills.js:29`: "Raise to about 3 big blinds, plus one for each limper." Add one sentence to the coach's open advice: "In a live $1/$2 room most opens are $10-15."
  4. Tests: 88 facing one raise from the HJ, 100 bb deep, gives `call/setmine`, never `raise`; AKo gives `raise/value`; 22 facing a raise of 10% of the stack gives `fold`; 76o in the BB facing a min-raise with `need 0.16` gives `call/defend`; 88 facing a 4-bet gives `fold`.
- **Acceptance:** `npm test` passes; `npm run check:advice` passes.
- **Do not touch:** the RFI charts in `ranges.js` (full-ring charts are R6), bot preflop logic.
- **Model:** Sonnet.

### T8. Process goals and a fold-friendly summary

- **Goal:** session goals reward habits, not luck.
- **Files:** `js/session.js`, `tests/standings.test.js` or a new `tests/session.test.js`, `package.json` if a new test file.
- **Steps:**
  1. Pool (keep the slot numbers): slot 0: `floor` (keep), new `fold8` ("Fold at least 8 hands before the flop", `need: 8`). Slot 1: `nolimp` (keep), `raise3` becomes `open2` ("Raise first in at least twice", `need: 2`), `sound` counts only graded decisions after the flop: pass `ctx.soundPost` from `app.js` as the count of `Pn.state.decisions` with `!d.bad && d.street !== 'preflop'`. Slot 2: `uncontested` (keep), `rival` (keep), new `cbet` ("Bet the flop after raising before it", true when hero was `game.preflopAggressor` and has a flop `raise` in `game.log`). Remove `ahead`, `showdown`, `bigpot`, `herocall`, `bluff`.
  2. In `clean()`, map old ids before validation so saved sessions survive: `ahead→floor`, `showdown→uncontested`, `bigpot→uncontested`, `herocall→cbet`, `bluff→cbet`, `raise3→open2`, `fold5→fold8`, resetting `have` to 0 for mapped goals.
  3. Fix `limped` (line 40): drop `&& game.raisesPreflop === 0`; `a.to <= game.bb` already means nobody had raised when you called.
  4. `summaryHtml`: after "Played X of Y hands", add "A solid player folds about three hands in four before the flop." when `vp <= 3`.
- **Acceptance:** tests: an old save with goals `['ahead','raise3','herocall']` cleans to `['floor','open2','cbet']` with `have: 0`; a hand log with a limp followed by a raise sets `limped: true`; `npm test` passes. Playwright: start `#w12`, assert the goals sheet shows three goals none of which contains "hero call", "bluff" or "ahead".
- **Do not touch:** standings code, career storage key.
- **Model:** Sonnet.

### T9. Dealer and table facts in the dialog

- **Goal:** no line contradicts the dealer or the table.
- **Files:** `tools/lines_src/*.json`, `tools/lines_hand/*.json`, new `tests/lines.test.js`, `package.json`, then rebuilt `assets/lines/*.js`.
- **Steps:**
  1. Write `tests/lines.test.js` that loads every `assets/lines/*.js` (same trick as the node snippet in this plan: define `PM.talk.reg` to collect banks) and fails on: `/dealer[^.!?]{0,40}\b(she|her|he|him|his)\b/i` in non-dealer banks; `/\b(three|four|five|six|seven|eight|nine) (players|of us|people at)\b/i`; `/\bhand (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/i`; `Denise`.
  2. Run it, then fix each hit in the source JSON: replace the pronoun with `{dealer}` where the moment allows that slot (see `js/talk_spec.js` `slots`), else with "the dealer" and neutral wording; remove table counts and hand numbers.
  3. `node tools/build_lines.js`, `node tools/check_hand.js`, `npm test`.
- **Acceptance:** `npm test` (with the new test) passes.
- **Do not touch:** `js/talk.js`, the grammar files, voice packs.
- **Model:** Haiku for the edits; Sonnet if more than 80 lines need rewording.

---

## 6. Asset plan

Image model in the repo's job files: `google/gemini-nano-banana-3` via OpenRouter (`tools/asset_jobs.json`). I could not confirm its current per-image price; I assume $0.05-0.15 per image and plan three takes per kept image. Audio pricing on OpenRouter is a guess; check before running. Each row fits the "about $4 per round" budget unless marked.

| # | Asset | Count (kept / generated) | Prompt-style description | Where used | Rough cost |
|---|---|---|---|---|---|
| G1 | Procedure scene cards | 8 / 24 | Same illustrated casino style as the avatars, warm lounge light, close-up of hands on felt: (1) chips pushed in one motion, (2) a hand stopping halfway with a second trip of chips ("string bet"), (3) a player saying "raise" with a speech mark, (4) a card protector chip on two face-down cards, (5) two cards turned face up at showdown, (6) a dealer tip chip tossed to the dealer, (7) cash handed to a floor person at a table, (8) a player knocking the table to check | R3 procedure track | $1.20-3.60 |
| G2 | Card protector | 1 / 3 | A small round brass-and-enamel card protector, PokerMania spade, top-down, transparent background | Sits on the hero's cards (premium touch); used in scene 4 | $0.15-0.45 |
| G3 | Hero avatar options | 4 / 12 | Four friendly, varied adult players in the same style as the bot avatars, neutral background, chest-up | Replaces the generic drawn hero face | $0.60-1.80 |
| A1 | Table knock (check) | 1 / 4 | Two soft knuckle taps on a padded felt table | Plays when the hero checks; teaches the live gesture | about $0.40 (guess) |
| A2 | Card muck swish | 1 / 4 | Two cards sliding face down across felt into a pile | Folds | about $0.40 (guess) |

**Round 1 (G1 + G2): $1.35-4.05. Round 2 (G3 + A1 + A2): $1.40-2.60.** Two rounds total.

**Does not make the budget:** recorded dealer voice for new procedure lines (6 dealers × about 20 lines = 120 clips); the procedure track ships text-only and uses the browser voice. Animated scenes; achievement medal art (CSS and emoji are enough).

---

## 7. Things to deliberately not do

- **No build step, bundler, framework, TypeScript or ES modules.** They break `file://` play and add a toolchain a cheap model will fight. The one-global design is fine for a solo project of this size.
- **Do not rewrite `holdem.js` or the evaluator.** They are correct and tested; the bugs are in the teaching layer.
- **Do not chase solver accuracy.** The target is "right for a live $1/$2 room", which is more exploitative and simpler than GTO.
- **No more bulk dialog.** 22,000 bank lines plus the grammar is plenty; more volume means more contradictions (S6). Spend writing effort on the procedure track instead.
- **No new personas, rooms, table styles or themes** until the bots are calibrated (R2). More variety of a miscalibrated model teaches the wrong game.
- **No tournament mode.** Different skills; the owner is preparing for cash games.
- **No runtime language model, accounts, leaderboards or analytics.** Standing decision, and right.
- **No HUD or opponent stats by default** (the current Stats tab breaks this; T1 fixes it). Real rooms give no numbers.
- **Do not make the bots "nicer" to let the player win.** Fix their calling (R1/R2); a soft but realistic table is the lesson.
- **Do not delete `blurts.js` or the canned fallback lines for size.** They cost 24 KB and protect against a failed lazy load.

---

## 8. Open questions for the owner

1. **Table size for 12-hand sessions.** Sessions use 6 players now; the room you will play in is 9-handed. Recommended default: keep 6 until the bubble fix (R7) ships, then switch sessions to 9-handed.
2. **Stakes in sessions.** Sessions pick $1/$2, $2/$5 or $5/$10 at random. Recommended default: always $1/$2 for sessions, since that is the game you are preparing for.
3. **Session length.** Following the coach, 12 hands can mean 12 folds. Recommended default: keep 12 hands and add the post-session review (R5); revisit 20 hands after you have tried it.
4. **The dealer's role.** Recommended default: the dealer teaches procedure and etiquette only; all numbers and advice come from the coach (P12).
5. **CI.** Adding a GitHub Actions workflow file that runs `npm test` on every push is a file in the repo, not a settings change, but it is a new moving part. Recommended default: no CI for now; use `npm run verify` (T4) before every ship.
