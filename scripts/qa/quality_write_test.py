#!/usr/bin/env python3
# Test ghi inspection/certificate va kiem tra pham vi to chuc cua ORGADMIN. Can env QA_SECRET.
import json, os, sys, time, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone

BASE = os.environ.get('BASE', 'http://localhost:5173')
PW = os.environ.get('QA_SECRET') or sys.exit('Thieu env QA_SECRET')
OWN = int(os.environ.get('OWN', 7))
FOREIGN = int(os.environ.get('FOREIGN', 4))
fails = 0

def call(method, path, token=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header('Content-Type', 'application/json')
    if token: req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=20) as r: code, raw = r.status, r.read()
    except urllib.error.HTTPError as e: code, raw = e.code, e.read()
    try: j = json.loads(raw)
    except ValueError: j = None
    return code, j

def find(d, key):
    if isinstance(d, dict):
        for k, v in d.items():
            if k.lower() == key.lower(): return v
            r = find(v, key)
            if r is not None: return r
    elif isinstance(d, list):
        for x in d:
            r = find(x, key)
            if r is not None: return r
    return None

def login(email):
    _, j = call('POST', '/api/auth/login', body={'email': email, 'password': PW})
    return find(j, 'accessToken') or sys.exit(f'Khong dang nhap duoc {email}')

def check(label, code, exp, j=None):
    global fails
    ok = code == exp
    if not ok: fails += 1
    msg = '' if ok else f"  {find(j, 'errorMessages') or ''}"
    print(f"  {label:<58} -> {code} (ky vong {exp}){'' if ok else ' x'}{msg}")

insp = login('qa.inspector@agritrace.test')
org = login('qa.orgadmin@agritrace.test')
admin = login('qa.admin@agritrace.test')

now = datetime.now(timezone.utc)
iso = lambda d: d.strftime('%Y-%m-%dT%H:%M:%SZ')
stamp = int(time.time())
created = {}

print(f'BASE = {BASE}; batch cung to chuc = {OWN}, khac to chuc = {FOREIGN}')
print('\n== INSPECTOR tao kiem dinh + chung nhan')
for bid in (OWN, FOREIGN):
    c, j = call('POST', f'/api/batches/{bid}/inspections', insp, {'result': 'PASS', 'notes': f'QA test {stamp}'})
    check(f'POST /api/batches/{bid}/inspections', c, 201, j)
    iid = find(j, 'inspectionId')
    c, j = call('POST', f'/api/batches/{bid}/certificates', insp, {
        'inspectionId': iid, 'certificateType': 'VIETGAP', 'fileUrl': 'https://example.test/qa-cert.pdf',
        'certificateNumber': f'QA-{stamp}-{bid}', 'effectiveFrom': iso(now), 'expiresAt': iso(now + timedelta(days=365))})
    check(f'POST /api/batches/{bid}/certificates', c, 201, j)
    created[bid] = (iid, find(j, 'certificateId'))
print(f'  da tao (inspectionId, certificateId): {created}')

print('\n== ORGADMIN tren batch cung / khac to chuc')
new_range = {'effectiveFrom': iso(now), 'expiresAt': iso(now + timedelta(days=180))}
for bid, exp in ((OWN, 200), (FOREIGN, 403)):
    iid, cid = created[bid]
    if iid: c, j = call('GET', f'/api/inspections/{iid}', org); check(f'GET /api/inspections/{iid} (batch {bid})', c, exp, j)
    if cid:
        c, j = call('PATCH', f'/api/certificates/{cid}', org, new_range); check(f'PATCH /api/certificates/{cid} sua han (batch {bid})', c, exp, j)
        c, j = call('PATCH', f'/api/certificates/{cid}/revoke', org); check(f'PATCH /api/certificates/{cid}/revoke (batch {bid})', c, exp, j)

print('\n== Kiem tra trang thai sau cung')
for bid in (OWN, FOREIGN):
    _, j = call('GET', f'/api/batches/{bid}/certificates', admin)
    cid = created[bid][1]
    row = next((x for x in (find(j, 'items') or []) if find(x, 'certificateId') == cid), None)
    print(f"  batch {bid} cert {cid}: status={find(row, 'status')}, expiresAt={find(row, 'expiresAt')}")

print('\n== INSPECTOR thu hoi cert batch khac to chuc (don dep)')
cid = created[FOREIGN][1]
if cid: c, j = call('PATCH', f'/api/certificates/{cid}/revoke', insp); check(f'PATCH /api/certificates/{cid}/revoke', c, 200, j)

print('\n== Toan ven chuoi hash (ADMIN)')
for bid in (OWN, FOREIGN):
    c, j = call('GET', f'/api/batches/{bid}/events/verify-integrity', admin)
    print(f"  batch {bid}: {c} {json.dumps(find(j, 'result'), ensure_ascii=False)[:200]}")

print(f'\nSai ky vong: {fails}')
