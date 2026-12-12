# Invite-link relay

`relay.js` is a Cloudflare Worker (with one Durable Object class, `Room`) that lets two phones find each other from a shared link.
It passes only the two WebRTC connection messages and hands out short-lived TURN relay credentials. Game traffic never touches it.

- Deploy / redeploy: `CF_API_TOKEN=... python3 tools/deploy_relay.py` (token needs Workers Scripts: Edit, Realtime: Admin, Account Settings: Read). It creates a TURN key and prints the Worker URL.
- The URL is set in `blackjack/js/net.js` (`RELAY`); `window.PM_RELAY` overrides it.
- Local testing without Cloudflare: `node tools/relay_dev.mjs`, then set `window.PM_RELAY = 'http://localhost:8787'`.
