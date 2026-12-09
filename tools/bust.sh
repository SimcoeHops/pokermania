#!/bin/sh
# Stamp local css/js references in index.html with a content hash so phones can't serve stale files.
cd "$(dirname "$0")/.." || exit 1
v=$(cat css/*.css js/*.js assets/lines/*.js 2>/dev/null | cksum | cut -d' ' -f1)
sed -i -E "s#((src|href)=\"(js|css)/[^\"?]+\.(js|css))(\?v=[0-9a-z]+)?\"#\1?v=$v\"#g" index.html
sed -i -E "s#var B='[0-9a-z]*'#var B='$v'#" index.html
t=$(date -u +"%d %b %H:%M UTC")
sed -i -E "s#var T='[^']*'#var T='$t'#" index.html
printf '{"v":"%s","t":"%s"}\n' "$v" "$t" > version.json
echo "stamped v=$v"
