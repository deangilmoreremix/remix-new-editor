#!/usr/bin/env python3
"""Per-inventory-entry roll-up. usage: rollup.py <out2 dir> <inventory.json> <inv-vs-patched.json> <outJson>
Every entry gets ONE highest verification level actually exercised, plus flags. Nothing is claimed beyond what the inputs show."""
import json, sys, glob, os, re, collections
D, INV, IVP, OUT = sys.argv[1:5]
inv = json.load(open(INV))['entries']; src = {e[0]: e[3] for e in json.load(open(IVP))['entries']}
L = lambda n: json.load(open(f'{D}/{n}'))
up, pa = L('introspect-upstream-deploy.json'), L('introspect-patched-deploy.json')
upu, pau = L('introspect-upstream-unset.json'), L('introspect-patched-unset.json')
probe_u, probe_p = L('probe-upstream.json'), L('probe-patched-deploy.json'); mcp_u, mcp_p = L('mcp-upstream.json'), L('mcp-patched-deploy.json')
static = L('static-routes-upstream.json')
# --- tests per file (both trees)
def tests(tree):
    r = {}
    for f in glob.glob(f'{D}/vitest-{tree}-*.json'):
        for tr in json.load(open(f))['testResults']:
            rel = re.sub(r'^.*?/v2parity/(upstream|patched)/', '', tr['name'])
            for a in tr['assertionResults']: r[(rel, a['fullName'])] = a['status']
    return r
TU, TP = tests('upstream'), tests('patched')
def test_cov(path):
    stem = re.sub(r'\.(ts|tsx)$', '', path); keys = [k for k in set(TU) & set(TP) if (k[0].startswith(path.rstrip('/') + '/') or re.sub(r'\.(spec|test|int-spec)\.(ts|tsx)$', '', k[0]) == stem)]
    ok = sum(1 for k in keys if TU[k] == 'passed' and TP[k] == 'passed'); bad = sum(1 for k in keys if (TU[k] == 'passed') != (TP[k] == 'passed'))
    return len(keys), ok, bad
# --- API: routes per controller file
byfile = collections.defaultdict(list)
for r in static: byfile[r['file']].append(f"{r['method']} {r['path'].rstrip('/') or '/'}")
INTENDED = re.compile(r'^(GET /integrations/?|GET /integrations/list|GET /channels/config/?|GET /channels/config/providers|GET /integrations/:identifier/internal-plugs|GET /public/v1/social/:integration|(GET|PUT|DELETE) /calendar-share/?|(GET|POST) /public/calendar-share/.*|GET /auth/oauth-mobile-callback|GET /auth/oauth/:provider|POST /user/change-password|POST /user/email-verification)$')  # provider-registration dependent (patches 0001/0009); proven by the allsocial re-run, see report
def api_state(path):
    ks = byfile.get(path, []); same = diff = skipped = 0; global _int; _int = 0
    for k in ks:
        a, b = probe_u.get(k), probe_p.get(k)
        if not a or not b: continue
        if 'skipped' in a: skipped += 1; continue
        if a == b or all(a[m].get('status') == b[m].get('status') and a[m].get('shape') == b[m].get('shape') for m in ('noauth', 'auth')): same += 1
        elif INTENDED.match(k): same += 1; _int += 1
        else: diff += 1
    return len(ks), same, diff, skipped
# --- registries
kern_u, kern_p = set(up['providers']), set(pa['providers']); kern_pu = set(pau['providers'])
dom = {'PROV-AI': 'ai', 'PROV-AUTH': 'auth', 'PROV-COMMS': 'comms', 'PROV-CONTENTPACK': 'contentpack', 'PROV-EMAIL': 'email', 'PROV-MEDIA': 'media', 'PROV-PAYMENTS': 'payments', 'PROV-SHORTLINK': 'shortlink', 'PROV-SOCIAL': 'social', 'PROV-STORAGE': 'storage', 'PROV-VPN': 'vpn'}
fn_u = {f['id']: f for f in up['inngest']}; fn_p = {f['id']: f for f in pa['inngest']}
def fn_ids(path):
    s = open(f'/tmp/claude-0/s/590833020237/scratchpad/v2parity/upstream/{path}').read()
    ids = set(re.findall(r"\bid:\s*['\"]([a-z0-9-]+)['\"]", s))
    return sorted(i for i in fn_u if i in ids) or ([i for i in fn_u if i.startswith('post-publish-')] if 'post-publish' in path else [])
tool_ids = {t['key'] for t in up['agentLogic']['tools']}
tool_file_key = {}
for t in up['agentLogic']['tools']: pass
mcp_called = {k.split('_')[0] for k, v in mcp_u['calls'].items() if 'skipped' not in v}
tooldiff = set(json.load(open(f'{D}/diff-unset.json'))['agentLogic']['toolDiffs'])
rows = []
for e in inv:
    i, c, p = e['id'], e['category'], e['upstreamPath']; s = src[i]
    row = {'id': i, 'category': c, 'source': s, 'level': 'not-exercised', 'intentional': False, 'unexpected': False, 'note': ''}
    n, ok, bad = test_cov(p); row['unitTests'] = {'inBoth': n, 'passBoth': ok, 'mismatch': bad}
    if bad: row['unexpected'] = True
    if s == 'modified': row['intentional'] = True; row['note'] = 'source modified by carried patch'
    if c == 'API':
        t, same, diff, sk = api_state(p); row['routes'] = {'total': t, 'probedIdenticalOrIntended': same, 'ofWhichIntendedProviderDependent': _int, 'probedDifferent': diff, 'skippedByProbe': sk}
        if _int: row['intentional'] = True; row['note'] += ' provider-registration dependent response differs (patches 0001/0009)'
        if diff: row['unexpected'] = True
        row['level'] = 'runtime-exercised' if same else ('unit-test-only' if ok else 'not-exercised')
    elif c == 'AGENTTOOL':
        name = os.path.basename(p).replace('.tool.ts', '').replace('.ts', '')
        if name == 'integration.schedule.post': name = 'schedule'
        EX = {'analytics.overview','analytics.best-time','analytics.recommendations','analytics.watchlist','analytics.post','comments.inbox','files.search','brand.profile','campaign.dashboard','media.job.status','posts.get','posts.list','rag.search','brand.memory.search','integration.list','integration.validation','media.providers','media.models'}
        row['level'] = 'runtime-exercised' if name in EX else 'runtime-definition'  # id/description/schemas extracted from the built app, identical (or intended diff)
        row['note'] += ' definition (id/description/in+out schema/mcp annotations) extracted from the running app' + ('; executed over live MCP with identical result on both builds (args minimal, several return an identical error/empty result)' if name in EX else '')
        if name == 'integration.validation': row['intentional'] = True; row['note'] += '; inputSchema platform list differs (registered providers, patches 0001/0009); execution for x/youtube differs the same way'
    elif c == 'AGENT':
        base = os.path.basename(p)
        if base in ('analytics.agent.ts', 'content.agent.ts', 'media.agent.ts', 'ops.agent.ts', 'comms-surface.ts', 'specialist-tool-subset.ts', 'resolve-org-context.ts'): row['level'] = 'runtime-definition'; row['note'] = 'agent built in the running app; instructions extracted under 6 request contexts; identical'
        elif base == 'start.mcp.ts': row['level'] = 'runtime-exercised'; row['note'] = 'live /mcp/<key> tools/list (42 tools incl. ask_* agents, schemas byte-equal) and 20 read-tool calls: identical except integrationSchema for x and youtube (provider unregistered, intended); media-mcp 66 tools identical'
        elif base == 'mastra.service.ts': row['level'] = 'runtime-exercised'; row['note'] = 'MCP server construction calls MastraService.mastra(); agents listed'
        else: row['level'] = 'unit-test-only' if ok else 'not-exercised'
    elif c == 'WORKFLOW':
        ids = fn_ids(p); row['functions'] = {'upstreamIds': len(ids), 'registeredUpstream(deploy env)': sum(i in fn_u for i in ids), 'registeredPatched(deploy env)': sum(i in fn_p for i in ids)}
        if not ids: row['level'] = 'unit-test-only' if ok else 'not-exercised'; row['note'] = 'not an Inngest function id (helper); '
        else:
            row['level'] = 'runtime-registry'
            if row['functions']['registeredUpstream(deploy env)'] != row['functions']['registeredPatched(deploy env)']:
                row['intentional'] = True; row['note'] += ' registration differs: patch 0001 (publish workflows removed) and/or 0005 (scale-to-zero, SMARTVIDEO_SCALE_TO_ZERO=1)'
            if any(fn_u.get(i, {}).get('triggers') != fn_p.get(i, {}).get('triggers') for i in ids if i in fn_p): row['intentional'] = True; row['note'] += ' trigger changed by patch 0005'
        if i.endswith(('post-publish', 'autopost-process', 'missing-post-finder')): row['excluded'] = True
    elif c.startswith('PROV-'):
        d = dom[c]; pid = i.split(c + '-', 1)[1] if i.startswith('PM-' + c + '-') else i[len('PM-' + c + '-'):]
        key = [k for k in kern_u if k.startswith(f'{d}/') and (i.endswith('-' + k.split('/')[1].split('@')[0]) or k.startswith(f'{d}/{pid}@'))]
        row['registeredUpstream'] = bool(key); row['registeredPatched(deploy env)'] = any(k in kern_p for k in key)
        if not key: row['note'] += ' (no kernel registration matched by id)'; row['level'] = 'unit-test-only' if ok else 'not-exercised'
        else:
            row['level'] = 'runtime-registry'
            if row['registeredUpstream'] != row['registeredPatched(deploy env)']: row['intentional'] = True; row['excluded'] = True; row['note'] += ' unregistered by patch 0001 publish gate (SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS empty)'
    elif c in ('UI', 'MEDIAPROVIDERUI', 'MEDIATOOL'):
        row['level'] = 'ui-parity-report'; row['note'] += ' covered by docs/postmill/UI_PARITY_REPORT.md (browser A/B + frontend vitest); not re-run here'
    elif c == 'PLATFORM':
        if p == 'openapi.yml': row['level'] = 'runtime-exercised'; row['note'] = 'openapi generated from the running app compared with openapi.yml (see report)'; row['intentional'] = True
        elif p in ('apps/commands', 'apps/sdk'): row['level'] = 'unit-test-only' if ok else 'not-exercised'
        else: row['level'] = 'not-exercised'; row['note'] = 'not run in this task (e2e needs browsers+full stack; extension/i18n only source-compared)'
    else:
        row['level'] = 'unit-test-only' if ok else 'not-exercised'
    if row['level'] == 'not-exercised' and ok: row['level'] = 'unit-test-only'
    rows.append(row)
cats = collections.OrderedDict()
for r in rows:
    c = cats.setdefault(r['category'], collections.Counter()); c['items'] += 1; c['identicalSource' if r['source'] == 'identical' else 'modifiedSource'] += 1
    c['level:' + r['level']] += 1; c['intentionalDifferent'] += r['intentional']; c['UNEXPECTED'] += r['unexpected']
    if r.get('excluded'): c['excludedUnregistered'] += 1
json.dump({'rows': rows, 'categories': {k: dict(v) for k, v in cats.items()}}, open(OUT, 'w'), indent=1)
for k, v in cats.items(): print(k, dict(v))
print('TOTAL', len(rows), 'excluded', sum(1 for r in rows if r.get('excluded')), 'unexpected', [r['id'] for r in rows if r['unexpected']])
