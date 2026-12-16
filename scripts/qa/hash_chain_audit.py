#!/usr/bin/env python3
# Tinh lai hash chain moi batch (chi doc). Ghi de xuat sua vao scripts/qa/hash_fixes.json. Can env QA_SECRET.
import json, os, sys, hashlib, urllib.request

BASE = os.environ.get('BASE', 'http://localhost:5173')
PW = os.environ.get('QA_SECRET') or sys.exit('Thieu env QA_SECRET')

def call(method, path, token=None, body=None):
    h = {'Content-Type': 'application/json'}
    if token: h['Authorization'] = 'Bearer ' + token
    req = urllib.request.Request(BASE + path, data=json.dumps(body).encode() if body else None, method=method, headers=h)
    return json.loads(urllib.request.urlopen(req, timeout=20).read())['result']

sha = lambda prev, data, typ: hashlib.sha256(f"{prev or ''}{data or ''}{typ}".encode('utf-8')).hexdigest()

tok = call('POST', '/api/auth/login', body={'email': 'qa.admin@agritrace.test', 'password': PW})['accessToken']
batches = call('GET', '/api/batches?pageNumber=1&pageSize=100', tok)['items']
fixes = []
for b in batches:
    bid = b.get('batchId') or b.get('id')
    evs = sorted(call('GET', f'/api/batches/{bid}/events?pageNumber=1&pageSize=100', tok)['items'], key=lambda e: e['eventId'])
    prev_stored, new_prev, issues = None, None, []
    for e in evs:
        self_ok = sha(e['previousHash'], e['eventData'], e['eventType']) == e['currentHash']
        link_ok = e['previousHash'] == prev_stored
        if not self_ok: issues.append(f"event {e['eventId']} {e['eventType']}: hash tu tinh khong khop")
        if not link_ok: issues.append(f"event {e['eventId']} {e['eventType']}: previousHash khong noi voi event truoc")
        new_cur = sha(new_prev, e['eventData'], e['eventType'])
        if new_prev != e['previousHash'] or new_cur != e['currentHash']:
            fixes.append({'eventId': e['eventId'], 'batchId': bid, 'previousHash': new_prev, 'currentHash': new_cur,
                          'oldPreviousHash': e['previousHash'], 'oldCurrentHash': e['currentHash']})
        prev_stored, new_prev = e['currentHash'], new_cur
    print(f"batch {bid:>3}: {len(evs)} event, {'OK' if not issues else 'LOI'}")
    for i in issues: print('      - ' + i)

out = os.path.join(os.path.dirname(__file__), 'hash_fixes.json')
json.dump(fixes, open(out, 'w'), indent=1)
print(f'\nSo event can sua: {len(fixes)} -> {out}')
