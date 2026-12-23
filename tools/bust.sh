#!/bin/sh
# Stamp local css/js references in index.html with a content hash so phones can't serve stale files.
cd "$(dirname "$0")/.." || exit 1
export LC_ALL=C   # the same file order on every machine, so the hash is reproducible
v=$(cat css/*.css js/*.js assets/lines/*.js blackjack/css/*.css blackjack/js/*.js blackjack/vendor/*.js bigtwo/css/*.css bigtwo/js/*.js 2>/dev/null | cksum | cut -d' ' -f1)
sed -i -E "s#((src|href)=\"(js|css)/[^\"?]+\.(js|css))(\?v=[0-9a-z]+)?\"#\1?v=$v\"#g" index.html poker.html learn.html
sed -i -E "s#((src|href)=\"blackjack/(js|vendor)/[^\"?]+\.js)(\?v=[0-9a-z]+)?\"#\1?v=$v\"#g" poker.html
sed -i -E "s#((src|href)=\"blackjack/(js|css|vendor)/[^\"?]+\.(js|css))(\?v=[0-9a-z]+)?\"#\1?v=$v\"#g" blackjack/index.html
sed -i -E "s#((src|href)=\"(js|css)/[^\"?]+\.(js|css))(\?v=[0-9a-z]+)?\"#\1?v=$v\"#g" blackjack/index.html
sed -i -E "s#((src|href)=\"blackjack/(js|vendor)/[^\"?]+\.js)(\?v=[0-9a-z]+)?\"#\\1?v=$v\"#g" bigtwo/index.html
sed -i -E "s#((src|href)=\"bigtwo/(js|css)/[^\"?]+\.(js|css))(\?v=[0-9a-z]+)?\"#\\1?v=$v\"#g" bigtwo/index.html
sed -i -E "s#((src|href)=\"(js|css)/[^\"?]+\.(js|css))(\?v=[0-9a-z]+)?\"#\\1?v=$v\"#g" bigtwo/index.html
sed -i -E "s#var B='[0-9a-z]*'#var B='$v'#" index.html poker.html learn.html blackjack/index.html bigtwo/index.html
t=$(TZ=America/Chicago date +"%d %b %H:%M %Z")
sed -i -E "s#var T='[^']*'#var T='$t'#" index.html poker.html learn.html blackjack/index.html bigtwo/index.html
printf '{"v":"%s","t":"%s"}\n' "$v" "$t" > version.json
# the offline cache list: what to keep for use without a connection (voice packs are cached only once used)
{
  printf '{"core":["index.html","poker.html","learn.html"'
  for f in css/*.css js/*.js assets/lines/*.js; do printf ',"%s?v=%s"' "$f" "$v"; done
  for f in blackjack/css/*.css blackjack/js/*.js blackjack/vendor/*.js; do printf ',"%s?v=%s"' "$f" "$v"; done
  for f in bigtwo/css/*.css bigtwo/js/*.js; do printf ',"%s?v=%s"' "$f" "$v"; done
  printf ',"blackjack/index.html","bigtwo/index.html"'
  for f in fonts/*.woff2 assets/icons/*.png manifest.webmanifest; do printf ',"%s"' "$f"; done
  printf '],"assets":['
  first=1; for f in assets/avatars/* assets/gfx/* assets/relics/* assets/sfx/*.mp3; do [ -f "$f" ] || continue; [ $first = 1 ] || printf ','; first=0; printf '"%s"' "$f"; done
  printf ']}\n'
} > precache.json
echo "stamped v=$v"
