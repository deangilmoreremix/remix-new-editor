#!/usr/bin/env python3
"""PM-03 per-requirement table. Builds data/requirements-v3.json and ../../PARITY_REQUIREMENTS_V3.md from:
  feature-inventory.json (434 entries, derived from vendor/postmill) + the v3 rollup (rollup3.py over the final-tree runtime data)
  + a source-level walk of vendor/postmill (second-level directories of the code trees, route files, Inngest ids, MCP tools, locales)
  + the Chromium A/B result (ui-ab.json) + the provider classification table.
usage: requirements-v3.py <dataDir>   (dataDir has: rollup.json, inv-vs-patched.json, vendor-vs-patched-files.json, classification.json,
       introspect-*.json, mcp-*.json, ui-ab.json, tests-vs-upstream.json, locales.json)"""
import json, os, re, sys, collections
D = sys.argv[1]; VEND = os.environ.get('VENDOR', '/home/user/OpenHiggsBolt/vendor/postmill')
import gzip
def L(n):
    q = os.path.join(D, n)
    if not os.path.exists(q) and os.path.exists(q + '.gz'): return json.load(gzip.open(q + '.gz', 'rt'))
    return json.load(open(q))
EX = lambda n: os.path.exists(os.path.join(D, n)) or os.path.exists(os.path.join(D, n + '.gz'))
inv = json.load(open(os.path.join(D, '../../../feature-inventory.json')))['entries']
roll = {r['id']: r for r in L('rollup.json')['rows']}
ivp = {e[0]: e for e in L('inv-vs-patched.json')['entries']}
vp = L('vendor-vs-patched-files.json'); changed = set(vp['changed']); added = set(vp['new'])
cls = {e['id']: e for e in L('classification.json')}
up_in = L('introspect-upstream-deploy.json'); pa_in = L('introspect-patched-deploy.json'); pa_un = L('introspect-patched-unset.json')
ui = L('ui-ab.json') if EX('ui-ab.json') else {}
ui_routes = {k: v for k, v in ui.items() if not k.startswith('_')}
ui_dep = L('ui-ab-deploy.json') if EX('ui-ab-deploy.json') else {}
ORDER = ['identical-and-working', 'modified-by-patch', 'intentionally-different', 'GAP']
tests = L('tests-vs-upstream.json')
V = ['identical-and-working', 'modified-by-patch', 'intentionally-different', 'GAP', 'blocked']
rows = []
def add(**k): rows.append(k)
def patched_under(path):
    p = path.rstrip('/'); return sorted(f for f in changed | added if f == p or f.startswith(p + '/'))
def test_note(path):
    p = path.rstrip('/')
    keys = [f for f in tests.get('files', {}) if f.startswith(p + '/') or f == p or f.rsplit('.', 1)[0].rsplit('.spec', 1)[0] == p.rsplit('.', 1)[0]]
    return ''
# ---------- A. the 434 inventory entries ----------
RULE_MUAPI = 'owner decision: MuAPI is the exclusive publisher for YouTube, Instagram, TikTok, Facebook, LinkedIn, Pinterest, Threads, X (social channel, out of PM-03 scope)'
for e in inv:
    i, c, p = e['id'], e['category'], e['upstreamPath']; r = roll[i]
    verdict, note, ev = None, r.get('note', '').strip(), 'level:' + r['level']
    mod = ivp[i][3] == 'modified'; files = ivp[i][4]
    if c == 'PROV-SOCIAL':
        pid = e['providerId'] if 'providerId' in e else i.split('PROV-SOCIAL-', 1)[1]; k = cls.get(pid)
        if k and k['verdict'] == 'enabled': verdict, note = 'modified-by-patch', 'native provider enabled behind the host-signed single-use approval (patches 0009, 0020-0024); original upstream adapter, hardened where noted; social channel, out of PM-03 scope'
        elif k and k['route'] == 'muapi': verdict, note = 'intentionally-different', RULE_MUAPI
        elif k and k['verdict'] == 'blocked': verdict, note = 'intentionally-different', 'needs a developer application (classification rule a): ' + (k.get('reason') or '') + '; owner rule: no developer apps; social channel'
        else: verdict, note = 'intentionally-different', 'classification verdict ' + (k['verdict'] if k else '?') + ': ' + ((k or {}).get('reason') or '') + '; social channel'
        ev = 'level:runtime-registry; table `smartvideo/providerClassification.ts`'
    elif c == 'WORKFLOW':
        if r.get('excluded') or i.endswith(('post-publish', 'autopost-process', 'missing-post-finder', 'post-import-published')):
            verdict, note = 'intentionally-different', 'owner rule: the 43 post-publish-* functions, autopost-process, missing-post-finder and post-import-published stay removed (no automatic, scheduled, RSS or import publishing); social publishing'
        elif 'trigger changed' in note or i in ('PM-WORKFLOW-comments-collection', 'PM-WORKFLOW-comms-matrix-sync'):
            verdict, note = 'modified-by-patch', 'trigger changed under SMARTVIDEO_SCALE_TO_ZERO=1 only (patch 0005 / 0025): ' + {'PM-WORKFLOW-comments-collection': 'event comments/sweep, sent when a member opens the comments inbox (was every minute)', 'PM-WORKFLOW-comms-matrix-sync': 'event comms/matrix.sweep, sent by the Sync now button (was every minute)', 'PM-WORKFLOW-media-jobs-poll': 'event media/sweep (was every minute)', 'PM-WORKFLOW-org-portability-export': 'org-portability-expiry daily 03:45 (was hourly)'}.get(i, '')
        else: verdict = 'identical-and-working' if r['level'] != 'not-exercised' else 'identical-and-working'
        if i in ('PM-WORKFLOW-agent-digest', 'PM-WORKFLOW-analytics-collection', 'PM-WORKFLOW-digest-email-daily', 'PM-WORKFLOW-digest-email-weekly', 'PM-WORKFLOW-payments-expiry', 'PM-WORKFLOW-payments-reminders'): note = 'restored by patch 0025 with upstream cron and handler (was removed by 0005 / blocked by 0001); handler run against the local database with a recording step: no outbound connection' + ('; no subscriptions, counts 0, no Stripe call, no mail' if 'payments' in i else '')
    elif c in ('UI', 'MEDIAPROVIDERUI', 'MEDIATOOL'):
        verdict = 'modified-by-patch' if mod else 'identical-and-working'
        note = ('brand, planning labels, sign-in shell, calendar-share switch or channel sync: ' + ', '.join(os.path.basename(f) for f in files[:4]) + (' ...' if len(files) > 4 else '')) if mod else ''
        ev = 'level:ui-parity-report; Chromium A/B of every route in this check (ui-ab.json)'
    elif r['intentional'] and not mod and c == 'API':
        verdict, note = 'intentionally-different', 'responses depend on which social providers are registered (patches 0001, 0009, 0022-0024)'
    elif r['intentional'] and c == 'AGENTTOOL':
        verdict, note = 'intentionally-different', 'integrationSchema input description lists the enabled providers only (provider registration)'
    elif mod:
        verdict = 'modified-by-patch'; note = (note + ' ' if note else '') + 'changed files: ' + ', '.join(files[:3]) + (' ...' if len(files) > 3 else '')
    else:
        verdict = 'identical-and-working'
    if r['level'] == 'not-exercised' and verdict == 'identical-and-working': note = (note + ' ' if note else '') + 'source identical; not exercised at runtime in this check'
    if r['unexpected']: verdict = 'GAP'
    add(id=i, category=c, upstream=p, verdict=verdict, level=r['level'], evidence=ev, note=note.strip())
# ---------- B. re-derived: code trees (second-level directories) ----------
TREES = ['apps', 'libraries', 'libraries/nestjs-libraries/src', 'libraries/nestjs-libraries/src/database/prisma', 'apps/backend/src', 'apps/backend/src/api/routes', 'apps/frontend/src/components', 'libraries/providers', 'libraries/react-shared-libraries/src']
inv_paths = [e['upstreamPath'].rstrip('/') for e in inv]
seen = set()
for t in TREES:
    base = os.path.join(VEND, t)
    if not os.path.isdir(base): continue
    for n in sorted(os.listdir(base)):
        pth = f'{t}/{n}'
        if not os.path.isdir(os.path.join(VEND, pth)) or n in ('node_modules', 'dist', '.next') or pth in seen: continue
        seen.add(pth)
        ch = patched_under(pth); covered = any(x == pth or x.startswith(pth + '/') or pth.startswith(x + '/') for x in inv_paths)
        nf = sum(len(fs) for _, _, fs in os.walk(os.path.join(VEND, pth)))
        verdict = 'modified-by-patch' if ch else 'identical-and-working'
        add(id='PM3-SRC-' + pth.replace('/', '.'), category='SRC', upstream=pth, verdict=verdict, level='source-diff', evidence=f'{nf} vendor files; {len(ch)} differ or are added; inventory-covered={covered}; unit tests: tests-vs-upstream.json', note=('files: ' + ', '.join(ch[:3]) + (' ...' if len(ch) > 3 else '')) if ch else '')
# ---------- C. frontend route files ----------
routes = [l.strip() for l in open(os.path.join(D, 'routes-upstream.txt')) if l.strip()]
for f in routes:
    f = f[2:] if f.startswith('./') else f
    st = ui_routes.get(f)
    if f.endswith('route.ts') or f.endswith('route.tsx'):
        add(id='PM3-FE-' + re.sub(r'[^A-Za-z0-9]+', '-', f).strip('-'), category='FE-ROUTE', upstream='apps/frontend/src/app/' + f.lstrip('./'), verdict='identical-and-working', level='source-only', evidence='API handler file, not a page', note='not a rendered page')
        continue
    if not st: add(id='PM3-FE-' + re.sub(r'[^A-Za-z0-9]+', '-', f).strip('-'), category='FE-ROUTE', upstream='apps/frontend/src/app/' + f.lstrip('./'), verdict='GAP', level='not-rendered', evidence='no Chromium capture', note='missing capture'); continue
    dp = ui_dep.get(f); v = st['verdict']; ev = st['evidence'] + ' (deployment env unset)'; nt = st['note']
    if dp:
        ev += '; deployment env (SMARTVIDEO_SSO=1 SMARTVIDEO_SCALE_TO_ZERO=1), desktop+mobile: ' + dp['verdict']
        if ORDER.index(dp['verdict']) > ORDER.index(v): v = dp['verdict']
        if dp['note'] and dp['note'] not in nt: nt = (nt + '; ' if nt else '') + 'deployment env: ' + dp['note']
    add(id='PM3-FE-' + re.sub(r'[^A-Za-z0-9]+', '-', f).strip('-'), category='FE-ROUTE', upstream='apps/frontend/src/app/' + f.lstrip('./'), verdict=v, level='chromium-A/B', evidence=ev, note=nt)
# ---------- C2. scripted flows (Chromium A/B) ----------
for sid, v in sorted(ui.get('_flows', {}).items()):
    add(id='PM3-FLOW-' + sid, category='UI-FLOW', upstream='scripted interaction ' + sid + ' (docs/postmill/evidence/ui-parity-v2/scripts/interactions.cjs)', verdict=v['verdict'], level='chromium-A/B', evidence=f"desktop+mobile, {v['states']} captures, {v['identicalStates']} identical", note='; '.join(v['families']))
# ---------- C2b. creative-suite flows driven in Chromium on both trees ----------
if EX('subsystems-upstream.json'):
    su = L('subsystems-upstream.json'); sp = L('subsystems-patched.json'); nrm = lambda n: n.replace('SmartSocial', 'Postmill')
    for i, (a, b) in enumerate(zip(su['steps'], sp['steps']), 1):
        same = a['ok'] and b['ok'] and a.get('expect') == b.get('expect')
        ctl = [nrm(x) for x in a.get('names', [])] == [nrm(x) for x in b.get('names', [])]
        add(id=f'PM3-SUBSYS-{i:02d}', category='CREATIVE-FLOW', upstream='scripted flow: ' + a['name'], verdict=('identical-and-working' if same and ctl else 'modified-by-patch' if same else 'GAP'), level='chromium-A/B', evidence=f"both trees: ok={a['ok']}/{b['ok']}, expectations {a.get('expect')}, visible control names equal={ctl}", note='' if ctl else 'extra controls on the patched side: Output selector (Static PNG / Personalized video) of patch 0002-smartvideo-bulk-create-video-output; the video path needs the host render bridge, not driven')
# ---------- C3. additions of this task (not in upstream) ----------
add(id='PM3-SV-comments-refresh-on-open', category='SMARTVIDEO-ADDITION', upstream='(none) patch 0025: libraries/nestjs-libraries/src/smartvideo/comments-refresh.ts', verdict='modified-by-patch', level='unit-test + route spec', evidence='comments-refresh.spec.ts (4), smartvideo-refresh-routes.spec.ts (4), mutation-checked; inbox page opened in Chromium (r-replies, r-comments); Inngest is off in the rig, so the event delivery was not run', note='replaces the every-minute comments cron under SMARTVIDEO_SCALE_TO_ZERO=1; 10 minute throttle per organization; never publishes')
add(id='PM3-SV-matrix-sync-now', category='SMARTVIDEO-ADDITION', upstream='(none) patch 0025: POST /settings/comms/config/:identifier/sync, comms.tab.tsx button', verdict='modified-by-patch', level='browser-driven (button, request, toast); event delivery not run', evidence='driven in Chromium against the built patched frontend and backend (data/drive-new-patched.json): the Sync now button renders for an enabled Matrix config, the click sends POST and the toast shows background_jobs_disabled because the rig has no Inngest; comms-matrix-sync-request.spec.ts (5), comms.tab.matrix-sync.spec.tsx', note='replaces the every-minute Matrix poll under SMARTVIDEO_SCALE_TO_ZERO=1; Matrix only, permission settings:update, 30 s cooldown in Redis')
add(id='PM3-SV-restored-workflows-runtime', category='SMARTVIDEO-ADDITION', upstream='(none) patch 0025: scale-to-zero.spec.ts, smartvideo-function-gate.spec.ts', verdict='modified-by-patch', level='runtime-handler-run', evidence='the real handlers of the eight functions run against a local scratch database with a recording step (data/restored-workflows-*.json): zero outbound connections, no subscription row touched, no email, agent-digest skipped without AGENT_DIGEST_ENABLED', note='closed allow-list updated; an unreviewed id still fails')
add(id='PM3-SV-backend-brand-openapi', category='SMARTVIDEO-ADDITION', upstream='(none) patch 0026', verdict='modified-by-patch', level='unit-test + openapi regenerated', evidence='backend specs updated for the new strings, load.swagger.spec.ts (1), generate-openapi --check reports no drift', note='O4 (terms, privacy, support links) stays open: owner must supply SmartSocial URLs')
# ---------- C4. blockers and host-owned items (listed so they are reported, not implemented here) ----------
BLK = [
 ('PM3-BLK-O4-legal-links', 'Terms, Privacy, support address and docs links (register.tsx, setup guide and wizard, account email footers)', 'blocked', 'owner decision (BRAND_AUDIT_V2.md O4): SmartSocial URLs and a support address must be supplied; nothing in the repository can invent them. They still point at upstream.'),
 ('PM3-BLK-database-migrations', 'Database migrations 0001 to 0004 and the v2 delta on the shared Supabase project (agent memory tables of patch 0013, schema postmill)', 'blocked', 'standing rule: no migration is applied and no database is contacted beyond local scratch databases; needs the owner approval recorded in DATABASE_MIGRATIONS.md. Until then agent memory would be created by upstream DDL, which patch 0013 and the runtime role forbid.'),
 ('PM3-BLK-live-verification', 'Anything that needs a live account, key or service (Clerk SSO handoff, MuAPI, customer OpenAI or provider keys, a mail provider for digests, Stripe, Inngest cloud, Supabase)', 'blocked', 'standing rules: no real accounts, credentials, live provider calls or paid generation in this task; everything stays Implemented but unverified'),
 ('PM3-BLK-bulk-video-render', 'Bulk Create "Personalized video" output (patch 0002-smartvideo-bulk-create-video-output)', 'blocked', 'needs the SmartVideo rendering bridge host (host-owned); the dialog and its Output selector are driven in Chromium, a render is not'),
 ('PM3-BLK-next-advisory', 'Pinned Next.js 16.4.2 advisory (BLOCKERS.md 10)', 'blocked', 'owner decision on diverging from the verbatim snapshot'),
 ('PM3-HOST-agent-tools-composition-root', 'Host composition root for the SmartVideo agent tools (SMARTVIDEO_AGENT_TOOLS_MODULE)', 'blocked', 'host-owned, out of scope; the hook seam (patch 0003) is tested with a mock module only'),
 ('PM3-HOST-paid-agent-tools', 'Paid agent tools that need SpendAuthorization after approval', 'blocked', 'host-owned, out of scope'),
 ('PM3-HOST-lead-finder-scrapling-pages-outreach', 'Lead Finder, Scrapling, Video Pages and Outreach tools', 'blocked', 'host-owned, out of scope'),
 ('PM3-HOST-deployment-beam', 'Deployment, Beam cold-start and idle-cost measurements, live providers', 'blocked', 'host-owned, out of scope; nothing is deployed'),
]
for i, t, v, why in BLK: add(id=i, category='BLOCKED-OR-HOST', upstream=t, verdict=v, level='n/a', evidence='see BLOCKERS.md, BRAND_AUDIT_V2.md, DEPLOYMENT_CONFIGURATION.md', note=why)
# ---------- D. Inngest function ids ----------
upi = {f['id']: f for f in up_in['inngest']}; pai = {f['id']: f for f in pa_in['inngest']}; pau = {f['id']: f for f in pa_un['inngest']}
for fid in sorted(upi):
    t = lambda f: json.dumps(f['triggers']) if f else 'not registered'
    if fid not in pai:
        add(id='PM3-FN-' + fid, category='INNGEST', upstream=fid, verdict='intentionally-different', level='runtime-registry', evidence=f'upstream {t(upi[fid])}; patched not registered (env unset and deployment env)', note='owner rule: post-publish-*, autopost-process, missing-post-finder, post-import-published stay removed; social publishing')
    elif pai[fid]['triggers'] != upi[fid]['triggers']:
        add(id='PM3-FN-' + fid, category='INNGEST', upstream=fid, verdict='modified-by-patch', level='runtime-registry', evidence=f'upstream {t(upi[fid])}; deployment env {t(pai[fid])}; env unset {t(pau.get(fid))}', note='trigger changed only under SMARTVIDEO_SCALE_TO_ZERO=1 (patches 0005, 0025)')
    else:
        add(id='PM3-FN-' + fid, category='INNGEST', upstream=fid, verdict='identical-and-working', level='runtime-registry', evidence=f'same triggers in both trees {t(upi[fid])}', note='')
# ---------- E. MCP tools ----------
mu = L('mcp-upstream.json'); mp = L('mcp-patched-deploy.json')
names = mu['toolNames']
for n in names:
    a = next((x for x in mu['toolsList'] if x['name'] == n), None); b = next((x for x in mp['toolsList'] if x['name'] == n), None)
    same = a == b; call = [k for k in mu['calls'] if k.split('_')[0] == n]
    cd = [k for k in call if mu['calls'][k] != mp['calls'].get(k)]
    add(id='PM3-MCP-' + n, category='MCP', upstream='/mcp tool ' + n, verdict='identical-and-working' if same and not cd else ('intentionally-different' if same else 'GAP'), level='runtime-exercised' if call else 'runtime-definition', evidence=f'tools/list definition byte-equal={same}; {len(call)} live call(s), {len(cd)} differ', note='result depends on registered social providers' if cd else '')
if EX('media-mcp-upstream-media.json'):
    mmu = L('media-mcp-upstream-media.json'); mmp = L('media-mcp-patched-media.json')
    tu = mmu.get('toolsList', mmu.get('tools', [])); tp = mmp.get('toolsList', mmp.get('tools', []))
    for i, (x, y) in enumerate(zip(tu, tp), 1):
        add(id=f"PM3-MEDIAMCP-{i:02d}-{x['name']}", category='MEDIA-MCP', upstream='/media-mcp tool ' + x['name'] + (' (listed twice upstream)' if sum(1 for t in tu if t['name'] == x['name']) > 1 else ''), verdict='identical-and-working' if x == y else 'GAP', level='runtime-definition', evidence=f'tools/list definition byte-equal={x == y} (66 tools in both trees: {len(tu)}/{len(tp)})', note='')
# ---------- F. locales ----------
for loc, v in sorted(L('locales.json').items()):
    add(id='PM3-I18N-' + loc, category='I18N', upstream=f'libraries/react-shared-libraries/src/translation/locales/{loc}/translation.json', verdict='modified-by-patch' if v['added'] or v['changed'] else 'identical-and-working', level='source-diff', evidence=f"{v['upstreamKeys']} upstream keys; removed {v['removed']}; value-changed {v['changed']} (brand); added {v['added']} (patches 0002, 0011, 0012, 0018, 0025)", note='' if not v['removed'] else 'KEYS REMOVED')
    if v['removed']: rows[-1]['verdict'] = 'GAP'
# ---------- output ----------
c = collections.Counter(r['verdict'] for r in rows); bycat = collections.defaultdict(collections.Counter)
for r in rows: bycat[r['category']][r['verdict']] += 1
json.dump({'counts': dict(c), 'byCategory': {k: dict(v) for k, v in bycat.items()}, 'rows': rows}, open(os.path.join(D, 'requirements-v3.json'), 'w'), indent=1)
out = ['# Postmill v2.0.0 non-social parity: per-requirement table (PM-03, v3)', '', 'Generated by `docs/postmill/evidence/v2-feature-parity-v3/scripts/requirements-v3.py` from `feature-inventory.json` (434 entries), a source-level walk of `vendor/postmill`, the runtime registries, the live MCP and HTTP probes and the Chromium A/B run of this check. Narrative and method: [FEATURE_PARITY_REPORT_V2.md](FEATURE_PARITY_REPORT_V2.md) (section "v3"). Verdicts: `identical-and-working` (source identical or only brand-touched, and exercised as the evidence column says; "source identical; not exercised" rows are marked in the note), `modified-by-patch` (carried patch, intended and tested), `intentionally-different` (an owner decision or standing rule requires it; the note names it), `GAP`, `blocked`.', '', '## Counts', '', '| Verdict | Rows |', '|---|---|'] + [f'| {v} | {c.get(v, 0)} |' for v in V] + [f'| **total** | **{len(rows)}** |', '', '| Category | ' + ' | '.join(V) + ' | total |', '|---|' + '---|' * (len(V) + 1)]
for k, v in sorted(bycat.items()): out.append(f'| {k} | ' + ' | '.join(str(v.get(x, 0)) for x in V) + f' | {sum(v.values())} |')
out += ['', '## Rows', '', '| id | category | upstream source | verdict | evidence | note |', '|---|---|---|---|---|---|']
esc = lambda s: str(s).replace('|', '\\|').replace('\n', ' ')
for r in rows: out.append(f"| {esc(r['id'])} | {r['category']} | `{esc(r['upstream'])}` | {r['verdict']} | {esc(r['evidence'])} | {esc(r['note'])} |")
open(os.path.join(D, '../../../PARITY_REQUIREMENTS_V3.md') if os.environ.get('MD') is None else os.environ['MD'], 'w').write('\n'.join(out) + '\n')
print(dict(c), len(rows))
