# Portraits for the newer cast

Pick one image per character, crop square, and save it as `assets/avatars/<id>.jpg` (320x320, same as the rest; `tools/process_avatars.py` does the resize). Then add the id to `READY` in `js/cast.js` and run `node tools/build_cast.js && sh tools/bust.sh`. Until an id is in `READY` the character stays out of the roster.

The generation brief used longer file ids; the game ids carry no underscores (an underscore marks an animation frame in `assets/avatars`).

| brief id | game id |   | brief id | game id |
|---|---|---|---|---|
| hexa | hexa | | brock | brock |
| seed | seed | | serena | serena |
| nils | nils | | mr_bell | bell |
| odette | odette | | vlad_tax | vlad |
| sir_aldric | aldric | | june_sketch | june |
| nurse_pat | pat | | kai_guard | kai |
| gabe | gabe | | grimm_dm | grimm |
| pierre | pierre | | actuary_lee | lee |
| pidge | pidge | | magnus_the_amazing | magnus |
| wisp | wisp | | dot | dot |
| unit_7 | unit7 | | ilse | ilse |
| grandma_ruth | ruth | | dr_voss | voss |

Expression frames (`<id>_blink|talk|win|lose.jpg`) are optional; list the ones that exist in `js/avframes.js`.
