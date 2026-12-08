#!/bin/sh
# Stamp local css/js references in index.html with a content hash so phones can't serve stale files.
cd "$(dirname "$0")/.." || exit 1
v=$(cat css/*.css js/*.js | cksum | cut -d' ' -f1)
sed -i -E "s#((src|href)=\"(js|css)/[^\"?]+\.(js|css))(\?v=[0-9a-z]+)?\"#\1?v=$v\"#g" index.html
echo "stamped v=$v"
