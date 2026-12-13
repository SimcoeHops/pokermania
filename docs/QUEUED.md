# Queued changes

Nothing is queued right now. Shipped in the last pass:

- Poker multiplayer: up to 6 humans (host + 5 guests; the cap is `Math.min(5, seats - 1)` in `js/pnet.js`). Blackjack stays at host + 2 guests. Each extra guest adds upload load on the host's phone.
- Animation pass: random fold effects (burn, explode, mist, stardust, vortex), flop/turn/river slam in, glints on J-A, flames on raises over a quarter of the pot.
- Player profile (`js/me.js`): a name and one of twelve painted characters, chosen on the welcome screen, in table settings, and on the host and join screens. The character is sent to the host on join and shown to everyone at the table.

Ideas not started: character picker for Blackjack, a "pick a different look" for bots, more characters.
