#!/bin/sh
# One command before a ship: unit tests, then (with a throwaway local server) the layout overlap check and the advice fuzz.
cd "$(dirname "$0")/.." || exit 1
PORT=8123; PIDF=$(mktemp)
npm test || exit 1
if curl -s -o /dev/null "localhost:$PORT/poker.html"; then echo "port $PORT already serving; using it"; else
  python3 -m http.server $PORT >/dev/null 2>&1 & echo $! > "$PIDF"
  i=0; until curl -s -o /dev/null "localhost:$PORT/poker.html"; do i=$((i+1)); [ $i -gt 30 ] && { echo "server did not start"; exit 1; }; sleep 0.3; done
fi
trap 'kill $(cat "$PIDF" 2>/dev/null) 2>/dev/null; rm -f "$PIDF"' EXIT
rc=0
node tools/overlap.js || rc=1
node tools/fuzz.js turbo 2 30 || rc=1
[ $rc = 0 ] && echo "VERIFY OK" || echo "VERIFY FAILED"
exit $rc
