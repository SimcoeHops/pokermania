# Queued changes (built or planned, not yet deployed)

## Poker: allow 6 humans (host + 5 guests)  -- NOT IMPLEMENTED, waiting for go-ahead
Today the cap is host + 3 guests (`Math.min(3, g.seats.length - 1)` in `js/pnet.js`, the 'full' check near the top of the join handler).
To do: raise 3 to 5 there (still bounded by seats - 1), check the lobby UI and the guest seat assignment for >3 guests,
check the 'no open seat' message path, and test a 6-seat table with 5 remote seats. Each extra guest adds upload load on the host's phone.
Blackjack stays at host + 2 guests.

## Animation pass (built locally, deploy on go-ahead)
Fold: random burn / explode / mist / stardust / vortex. Flop, turn and river slam down with dust and a shake.
High cards (J-A) glint now and then. A raise of more than a quarter of the pot throws flames around the chips.
