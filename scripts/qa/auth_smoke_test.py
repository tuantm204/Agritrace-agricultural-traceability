#!/usr/bin/env python3
# Smoke test phan quyen theo role. Can env QA_SECRET; BASE mac dinh qua proxy frontend.
import json, os, sys, urllib.request, urllib.error

BASE = os.environ.get('BASE', 'http://localhost:5173')
SECRET = os.environ['QA_SECRET']
ALL = {'ADMIN', 'ORGADMIN', 'FARMER', 'OPERATOR', 'INSPECTOR'}
USERS = {
    'ADMIN': ('qa.admin@agritrace.test', None),
    'ORGADMIN': ('qa.orgadmin@agritrace.test', 1),
    'FARMER': ('qa.farmer@agritrace.test', 1),
    'OPERATOR': ('qa.operator@agritrace.test', 2),
    'INSPECTOR': ('qa.inspector@agritrace.test', None),
}

def call(method, path, token=None, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header('Content-Type', 'application/json')
    if token: req.add_header('Authorization', 'Bearer ' + token)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            code, raw, ctype = r.status, r.read(), r.headers.get('Content-Type', '')
    except urllib.error.HTTPError as e:
        code, raw, ctype = e.code, e.read(), e.headers.get('Content-Type', '')
    j = None
    if 'json' in ctype:
        try: j = json.loads(raw)
        except ValueError: pass
    return code, j, ctype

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
    code, j, _ = call('POST', '/api/auth/login', body={'email': email, 'password': SECRET})
    return code, find(j, 'accessToken'), find(j, 'refreshToken'), j

print(f'BASE = {BASE}')
code, admin_tok, admin_rt, j = login(USERS['ADMIN'][0])
print(f'login ADMIN: {code}; result keys: {list((j or {}).get("result", {}) or {})}')
if not admin_tok: sys.exit('Khong lay duoc access token ADMIN')

print('\n== Tao tai khoan QA qua POST /api/users (ADMIN)')
for role, (email, org) in USERS.items():
    if role == 'ADMIN': continue
    code, j, _ = call('POST', '/api/users', admin_tok, {'organizationId': org, 'role': role, 'fullName': f'QA {role.title()}', 'email': email, 'password': SECRET})
    msg = '' if code in (200, 201) else (find(j, 'errorMessages') or '')
    print(f'  {role:<10} {email:<30} -> {code} {msg}')

tokens = {'ADMIN': admin_tok}
print('\n== Dang nhap tung role')
for role, (email, _) in USERS.items():
    if role == 'ADMIN': continue
    code, tok, _, j = login(email)
    tokens[role] = tok
    print(f'  {role:<10} -> {code}' + ('' if tok else f' {find(j, "errorMessages")}'))

ME = {}
for role, tok in tokens.items():
    if tok:
        _, j, _ = call('GET', '/api/auth/me', tok)
        ME[role] = find(j, 'userId') or find(j, 'id')

def lower_keys(d): return {k.lower(): v for k, v in d.items()} if isinstance(d, dict) else {}

ORG = USERS['ORGADMIN'][1]
_, j, _ = call('GET', '/api/batches?pageNumber=1&pageSize=100', admin_tok)
own = foreign = None
for b in (find(j, 'items') or []):
    lk = lower_keys(b)
    bid = lk.get('batchid') or lk.get('id')
    if 'currentorganizationid' in lk: borg = lk['currentorganizationid']
    else:
        _, dj, _ = call('GET', f'/api/batches/{bid}', admin_tok); borg = find(dj, 'currentOrganizationId')
    if borg == ORG and own is None: own = bid
    elif borg != ORG and foreign is None: foreign = bid

def first_inspection(bid):
    if bid is None: return None
    _, ij, _ = call('GET', f'/api/batches/{bid}/inspections', admin_tok)
    return find(ij, 'inspectionId')

SUBS = {'own': own, 'foreign': foreign, 'own_insp': first_inspection(own), 'foreign_insp': first_inspection(foreign)}
print(f'\n== Batch cho ORGADMIN (org {ORG}): {SUBS}')

# (path, roles duoc phep; None = chi ghi nhan)
MATRIX = [
    ('/api/batches/{own}/inspections', {'ADMIN', 'ORGADMIN', 'INSPECTOR'}),
    ('/api/batches/{foreign}/inspections', {'ADMIN', 'INSPECTOR'}),
    ('/api/inspections/{own_insp}', {'ADMIN', 'ORGADMIN', 'INSPECTOR'}),
    ('/api/inspections/{foreign_insp}', {'ADMIN', 'INSPECTOR'}),
    ('/api/batches/{own}/certificates', {'ADMIN', 'ORGADMIN', 'INSPECTOR'}),
    ('/api/batches/{foreign}/certificates', {'ADMIN', 'INSPECTOR'}),
    ('/api/auth/me', ALL),
    ('/api/users', {'ADMIN', 'ORGADMIN'}),
    ('/api/users/{me}', ALL),
    ('/api/organizations', None),
    ('/api/products', None),
    ('/api/batches', ALL),
    ('/api/batches/1', ALL),
    ('/api/batches/1/events', ALL),
    ('/api/batches/1/events/verify-integrity', {'ADMIN', 'INSPECTOR'}),
    ('/api/batches/1/qr-code', ALL),
    ('/api/analytics/overview', None),
    ('/api/analytics/batch-distribution', None),
    ('/api/analytics/processing-time', None),
    ('/api/analytics/traceback/1', None),
    ('/api/recalls', None),
    ('/api/recalls/1', None),
    ('/api/notifications', ALL),
    ('/api/notifications/unread-count', ALL),
    ('/api/Farms', None),
    ('/api/Crops', None),
]
roles = list(USERS)
fails = 0
print('\n== Ma tran GET (code; x = sai ky vong 200/403)')
print(f'{"path":<42}' + ''.join(f'{r:>11}' for r in roles))
for path, allowed in MATRIX:
    line = f'{path:<42}'
    miss = [k for k, v in SUBS.items() if '{%s}' % k in path and v is None]
    if miss: print(line + f'  (bo qua: khong co {", ".join(miss)})'); continue
    for r in roles:
        tok = tokens.get(r)
        if not tok: line += f'{"-":>11}'; continue
        p = path.replace('{me}', str(ME.get(r)))
        for k, v in SUBS.items(): p = p.replace('{%s}' % k, str(v))
        code, _, _ = call('GET', p, tok)
        mark = ''
        if allowed is not None:
            exp = 200 if r in allowed else 403
            if code != exp: mark = 'x'; fails += 1
        line += f'{str(code) + mark:>11}'
    print(line)

print('\n== Luong token (ADMIN)')
c, _, _ = call('GET', '/api/auth/me', 'invalid.token.value'); print(f'  token sai -> {c} (ky vong 401)')
c, j, _ = call('POST', '/api/auth/refresh-token', body={'refreshToken': admin_rt})
new_rt = find(j, 'refreshToken'); print(f'  refresh -> {c}, token moi: {bool(find(j, "accessToken"))}')
c, _, _ = call('POST', '/api/auth/refresh-token', body={'refreshToken': admin_rt}); print(f'  dung lai refresh cu -> {c} (ky vong 401 neu co rotation)')
c, _, _ = call('POST', '/api/auth/logout', admin_tok, {'refreshToken': new_rt}); print(f'  logout -> {c}')
c, _, _ = call('POST', '/api/auth/refresh-token', body={'refreshToken': new_rt}); print(f'  refresh sau logout -> {c} (ky vong 401)')
print(f'\nSai ky vong: {fails}')
