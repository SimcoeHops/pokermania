#!/usr/bin/env python3
"""Deploys worker/relay.js to Cloudflare (Worker + Durable Object + TURN key) with the Cloudflare API.
Needs a token in CF_API_TOKEN (or sends a placeholder when an egress proxy injects the real one). Prints the Worker's URL.
Usage: CF_API_TOKEN=... python3 tools/deploy_relay.py [worker-name]"""
import json, os, sys, urllib.request, urllib.error, uuid

TOKEN = os.environ.get('CF_API_TOKEN', 'placeholder')
NAME = sys.argv[1] if len(sys.argv) > 1 else 'pokermania-relay'
API = 'https://api.cloudflare.com/client/v4'
HERE = os.path.dirname(os.path.abspath(__file__))


def call(method, path, body=None, headers=None, raw=None):
    h = {'Authorization': 'Bearer ' + TOKEN}
    data = raw
    if body is not None:
        data = json.dumps(body).encode(); h['Content-Type'] = 'application/json'
    h.update(headers or {})
    req = urllib.request.Request(API + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return json.loads(e.read() or b'{}')


def ok(r, what):
    if not r.get('success'):
        print('FAILED:', what, json.dumps(r.get('errors')))
        sys.exit(1)
    return r['result']


acct = ok(call('GET', '/accounts'), 'list accounts')[0]['id']
print('account found')

# a TURN key for relayed connections (older keys of ours are removed once the new Worker is live)
old = [k.get('uid') or k.get('id') for k in (call('GET', f'/accounts/{acct}/calls/turn_keys').get('result') or []) if k.get('name') == NAME]
turn_id = turn_secret = None
mk = ok(call('POST', f'/accounts/{acct}/calls/turn_keys', {'name': NAME}), 'create TURN key')
turn_id, turn_secret = mk.get('uid') or mk.get('id'), mk.get('secret') or mk.get('key')
print('TURN key created:', turn_id)

meta = {
    'main_module': 'relay.js', 'compatibility_date': '2025-01-01',
    'bindings': [
        {'type': 'durable_object_namespace', 'name': 'ROOM', 'class_name': 'Room'},
        {'type': 'plain_text', 'name': 'TURN_KEY_ID', 'text': turn_id},
        {'type': 'secret_text', 'name': 'TURN_TOKEN', 'text': turn_secret},
    ],
    'migrations': {'new_tag': 'v1', 'new_sqlite_classes': ['Room']},
}
if call('GET', f'/accounts/{acct}/workers/scripts/{NAME}/settings').get('success'):
    del meta['migrations']  # already migrated on first deploy
b = uuid.uuid4().hex
code = open(os.path.join(HERE, '..', 'worker', 'relay.js'), 'rb').read()
parts = (f'--{b}\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n{json.dumps(meta)}\r\n'
         f'--{b}\r\nContent-Disposition: form-data; name="relay.js"; filename="relay.js"\r\nContent-Type: application/javascript+module\r\n\r\n').encode() + code + f'\r\n--{b}--\r\n'.encode()
ok(call('PUT', f'/accounts/{acct}/workers/scripts/{NAME}', headers={'Content-Type': 'multipart/form-data; boundary=' + b}, raw=parts), 'upload Worker')
print('Worker uploaded')

sub = call('GET', f'/accounts/{acct}/workers/subdomain')
if not sub.get('success') or not (sub.get('result') or {}).get('subdomain'):
    pick = 'pokermania-' + acct[:6]
    sub = call('PUT', f'/accounts/{acct}/workers/subdomain', {'subdomain': pick})
sd = ok(sub, 'workers.dev subdomain')['subdomain']
ok(call('POST', f'/accounts/{acct}/workers/scripts/{NAME}/subdomain', {'enabled': True, 'previews_enabled': False}), 'enable workers.dev route')
print('URL: https://%s.%s.workers.dev' % (NAME, sd))
for k in old:
    if k and k != turn_id:
        call('DELETE', f'/accounts/{acct}/calls/turn_keys/{k}')
        print('removed old TURN key', k)
