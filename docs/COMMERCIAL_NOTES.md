# Commercial / App Store notes (parked)

Status: **parked for later.** The game needs more polish first. Nothing here is built.
Source: an outside LLM review of the repo (Dec 2026), triaged by us. Its prices, conversion rates and
revenue figures are estimates, not research. Treat every "verify" item as unchecked.

## Bottom line
- PokerMania is a strong free web project. As a bundled "Poker + Blackjack" store app it would be
  invisible in a saturated category and at risk of a Guideline 4.2 (wrapped website) rejection.
- The one plausible paid niche is the **Blackjack card-counting trainer** (`blackjack/`): exact math,
  clear search intent, no moderation or live-ops burden. A second option is an offline, no-ads
  "character poker" game, pitched as practice with training wheels and never as a solver-grade coach.
- Both engines (`js/holdem.js`, `blackjack/js/engine.js`) are DOM-free and tested. Keep them as they are.

## Agreed with the review
- Validate before building: demo video, post to r/blackjack / r/poker / r/iosgaming, and a fake-door
  "iOS version" waitlist button. Roughly 14 days. Kill if there is little interest.
- iOS has no `navigator.vibrate`, so a native build needs a haptics plugin (Capacitor).
- To get past 4.2, add native value: haptics, Game Center, StoreKit (RevenueCat), native storage.
- A native build must drop `sw.js` and the `version.json` reloader (Guideline 2.5.2, remote code).
- Cut multiplayer and the QR camera scanner for a v1 store build. iOS suspends a backgrounded host,
  and free-text names in multiplayer raise UGC rules (Guideline 1.2).
- Banter and dealer commentary are off by default (`js/app.js`). If they are the headline feature, they
  need to be curated and turned back on, or be cut from the pitch.
- Dialog volume is a QA and localization problem. Curate to a few hundred reviewed lines per persona.
- Human work that can't be delegated: icon and screenshots (hire a designer), age-rating and privacy
  questionnaires, trademark search for "PokerMania", checking vendor commercial terms for the
  generated voice, image and text assets, and visually checking portraits for real-person likeness.

## Corrections to the review
- Asset size: only about 58 MB of `assets/` is tracked in git. The "136 MB / 78 MB raw sources" figure
  came from untracked local files. Voice clips are still the biggest shipped chunk worth making optional.
- TURN relay: the review's "open wallet" finding is out of date. `/ice` needs a live room, credentials are
  cached per room, and room creation and `/ice` are rate-limited. The limits are per Worker isolate, so
  they are soft. Real hardening: a Cloudflare-side rate-limiting rule or Turnstile on `POST /room`.
- The model name it cites for image generation looks invented. Don't rely on its vendor-terms claims.

## Ideas worth doing when we come back (none started)
1. Blackjack-first landing screen, a waitlist button, privacy-friendly analytics.
2. Cloudflare-side rate limit or Turnstile on the relay.
3. GitHub Actions CI running `npm test`.
4. `PM.platform` / storage adapter so native calls (haptics, preferences) can slot in without
   touching the web build.
5. First-90-seconds onboarding: deal cards within seconds instead of a settings menu.
6. Capacitor TestFlight spike, only if validation passes. Without a Mac this needs a cloud macOS CI.
7. Seeded hand replay, so a bug seen on a phone can be reproduced in Node.

## Decision gates (from the review)
- Phase 0 (about 2 weeks, $0): validate demand. Kill if fewer than about 200 engaged players or few
  waitlist sign-ups.
- Phase 1: one winning product, Capacitor shell, human-made icon and screenshots, one-time unlock.
- Later phases only if it earns. Avoid rewrites, public multiplayer, paid ads, and marketing the
  poker coach as solver-grade.

## Open questions for the owner
Goal (side income, learning to ship, or a business), tolerance for losing money, weekly hours,
whether to buy a used Mac, and whether to put a real name or address on the App Store (EU trader rules).
