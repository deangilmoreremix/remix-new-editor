#!/usr/bin/env node
// Beam cost and deployment tooling, driven by deploy/beam-manifest.json.
//
//   node scripts/beam-manifest.mjs <status|audit|cost|optimize|idle|changed|deploy|rollback> [flags]
//
// Reads Beam's control plane (deployment and container records). It never calls an application endpoint, so it never
// wakes a container. Nothing here changes Beam unless you pass --apply, and --apply only ever deploys or starts: it
// never stops, scales down, deletes or touches a disk or a database.
//
// Data source, in order: --from-file <dir> (deployments.json + containers.json), else Beam's REST API at
// https://app.beam.cloud/api/v1. Sign-in for REST: BEAM_TOKEN (a workspace token) when set. In the cloud sandbox the
// proxy adds it for you.
//
// Flags: --json  --from-file <dir>  --service <name>  --since <git ref>  --all  --apply  --help
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://app.beam.cloud/api/v1';

// ---------------------------------------------------------------- pure helpers (tested in beam-manifest.nodetest.mjs)

export function parseDeployment(rec) {
  let cfg = {};
  try { cfg = JSON.parse(rec.stub?.config || '{}'); } catch { /* an unreadable config is reported as unknown values */ }
  const rt = cfg.runtime || {};
  const as = cfg.autoscaler || {};
  return {
    id: rec.external_id || rec.id,
    stubId: rec.stub_id,
    name: rec.name,
    version: rec.version,
    active: !!rec.active,
    tier: cfg.cpu_tier ?? null,
    cpu: typeof rt.cpu === 'number' ? rt.cpu / 1000 : null,
    memoryGiB: typeof rt.memory === 'number' ? rt.memory / 1024 : null,
    gpu: rt.gpu || '',
    keepWarm: cfg.keep_warm_seconds ?? null,
    minContainers: as.min_containers ?? null,
    maxContainers: as.max_containers ?? null,
    port: Array.isArray(cfg.ports) ? cfg.ports[0] : null,
    disks: (cfg.disks || []).map((d) => `${d.name} ${d.size}`),
    createdAt: rec.created_at,
  };
}

/** The newest active version of each name (the one customers reach), plus every other active version. */
export function groupActive(parsed) {
  const byName = new Map();
  for (const d of parsed.filter((x) => x.active)) {
    if (!byName.has(d.name)) byName.set(d.name, []);
    byName.get(d.name).push(d);
  }
  const out = [];
  for (const [name, list] of byName) {
    list.sort((a, b) => b.version - a.version);
    out.push({ name, current: list[0], older: list.slice(1) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export function hourly(rates, tier, cpu, gib) {
  const r = rates[tier];
  if (!r || cpu == null || gib == null) return null;
  return cpu * r.vcpuHour + gib * r.gibHour;
}

export function analyze(manifest, parsed) {
  const findings = [];
  const add = (severity, service, code, message, command) => findings.push({ severity, service, code, message, ...(command ? { command } : {}) });
  const bySvc = new Map(manifest.services.map((s) => [s.name, s]));
  const retired = new Map((manifest.retiredCandidates || []).map((r) => [r.name, r]));

  for (const g of groupActive(parsed)) {
    const { name, current: c, older } = g;
    const svc = bySvc.get(name);
    if (c.gpu) add('high', name, 'gpu', `Allocates GPU "${c.gpu}". Nothing in the plan needs one.`);
    if (c.minContainers > 0) {
      add('high', name, 'always-on', `Minimum containers is ${c.minContainers}: it runs 24/7 and bills around the clock.`);
    }
    if (retired.has(name)) {
      add('high', name, 'retire-candidate', retired.get(name).reason, `beam deployment stop ${c.id}   # needs owner approval; replacement must be deployed and checked first`);
    } else if (!svc) {
      add('info', name, 'not-in-manifest', 'Active on Beam but not listed in deploy/beam-manifest.json. Add it, or decide whether it should exist.');
    }
    if (older.length && !(svc && svc.allowMultipleActiveVersions)) {
      for (const o of older) {
        add('warn', name, 'old-active-version', `Version ${o.version} is still active next to v${c.version}. Confirm nothing calls it, then stop it.`, `beam deployment stop ${o.id}   # needs owner approval`);
      }
    }
    if (svc) {
      const d = svc.desired || {};
      const drift = [];
      for (const [label, live, want] of [['tier', c.tier, d.tier], ['cpu', c.cpu, d.cpu], ['memoryGiB', c.memoryGiB, d.memoryGiB], ['keepWarm', c.keepWarm, d.keepWarm], ['minContainers', c.minContainers, d.minContainers]]) {
        if (want !== undefined && live !== want) drift.push(`${label}: live ${live}, repo says ${want}`);
      }
      if (drift.length) add('warn', name, 'drift', `Live v${c.version} differs from the repo source (${drift.join('; ')}). The next deploy of the repo source changes it.`);
      if (svc.candidate?.tier && c.tier !== svc.candidate.tier) {
        add('info', name, 'tier-candidate', `On the ${c.tier} tier; ${svc.candidate.tier} is cheaper per hour. ${svc.candidate.note || 'Benchmark before moving.'}`);
      }
    }
    if (c.keepWarm != null && c.keepWarm > 600) add('warn', name, 'long-keep-warm', `Keep-warm is ${c.keepWarm}s: each request bills about ${Math.round(c.keepWarm / 60)} idle minutes.`);
  }
  const order = { high: 0, warn: 1, info: 2 };
  return findings.sort((a, b) => order[a.severity] - order[b.severity] || a.service.localeCompare(b.service));
}

export function costRows(manifest, parsed) {
  return groupActive(parsed).map(({ name, current: c }) => {
    const now = hourly(manifest.rates, c.tier, c.cpu, c.memoryGiB);
    const shared = hourly(manifest.rates, 'shared', c.cpu, c.memoryGiB);
    return { name, version: c.version, tier: c.tier, cpu: c.cpu, memoryGiB: c.memoryGiB, runningHour: now, sharedHour: shared, ratio: now && shared ? now / shared : null, alwaysOn: c.minContainers > 0 };
  });
}

/** Services whose watched paths intersect the changed files. Frontend-only changes match nothing. */
export function changedServices(manifest, changedFiles) {
  return manifest.services.filter((s) => s.deployable && s.watch.some((w) => changedFiles.some((f) => (w.endsWith('/') ? f.startsWith(w) : f === w))));
}

export function idleReport(parsed, containers) {
  const byStub = new Map(parsed.map((d) => [d.stubId, d]));
  return containers.map((c) => {
    const d = byStub.get(c.stub_id);
    return { containerId: c.container_id, name: d?.name || 'unknown', version: d?.version ?? null, status: c.status, cpu: c.cpu / 1000, memoryGiB: c.memory / 1024, startedAt: c.started_at, alwaysOn: d ? d.minContainers > 0 : null };
  });
}

// ---------------------------------------------------------------- I/O

function curlJson(url) {
  const token = process.env.BEAM_TOKEN;
  // The token goes to curl on stdin (-K -), never into the process list.
  const cfg = token ? `header = "Authorization: Bearer ${token}"\n` : '';
  const out = execFileSync('curl', ['-sS', '--max-time', '60', '-w', '\n%{http_code}', ...(token ? ['-K', '-'] : []), url], { input: cfg, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const i = out.lastIndexOf('\n');
  const code = Number(out.slice(i + 1));
  if (code !== 200) throw new Error(`Beam API ${url.replace(API, '')} answered ${code}${code === 401 ? ' (set BEAM_TOKEN to a workspace token, or use --from-file)' : ''}`);
  return JSON.parse(out.slice(0, i));
}

function loadLive(flags, manifest) {
  if (flags['from-file']) {
    const dir = path.resolve(flags['from-file']);
    return { deployments: JSON.parse(fs.readFileSync(path.join(dir, 'deployments.json'), 'utf8')), containers: JSON.parse(fs.readFileSync(path.join(dir, 'containers.json'), 'utf8')), source: `files in ${dir}` };
  }
  const ws = flags.workspace || process.env.BEAM_WORKSPACE_ID || manifest.workspaceId;
  return { deployments: curlJson(`${API}/deployment/${ws}?limit=100`), containers: curlJson(`${API}/container/${ws}`), source: 'Beam REST API (control plane only)' };
}

const pad = (v, n) => String(v ?? '-').padEnd(n);
const num = (v, d = 3) => (v == null ? 'n/a' : v.toFixed(d));

function print(flags, data, human) {
  if (flags.json) console.log(JSON.stringify(data, null, 2)); else human();
}

// ---------------------------------------------------------------- commands

function cmdStatus(flags, manifest, live) {
  const parsed = live.deployments.map(parseDeployment);
  const groups = groupActive(parsed);
  const running = idleReport(parsed, live.containers);
  print(flags, { source: live.source, active: groups, running }, () => {
    console.log(`Source: ${live.source}. No application endpoint was called.\n`);
    console.log(`${pad('service', 38)}${pad('ver', 5)}${pad('tier', 13)}${pad('cpu', 5)}${pad('GiB', 6)}${pad('warm s', 8)}${pad('min/max', 9)}running`);
    for (const g of groups) {
      const c = g.current;
      const n = running.filter((r) => r.name === g.name).length;
      console.log(`${pad(g.name, 38)}${pad('v' + c.version, 5)}${pad(c.tier, 13)}${pad(c.cpu, 5)}${pad(c.memoryGiB, 6)}${pad(c.keepWarm, 8)}${pad(`${c.minContainers}/${c.maxContainers}`, 9)}${n}${g.older.length ? `   (+${g.older.length} older active: ${g.older.map((o) => 'v' + o.version).join(', ')})` : ''}`);
    }
    console.log(`\n${groups.length} active services, ${running.length} container(s) running now.`);
  });
}

function cmdAudit(flags, manifest, live) {
  const findings = analyze(manifest, live.deployments.map(parseDeployment));
  print(flags, { source: live.source, findings }, () => {
    console.log(`Source: ${live.source}. Read-only.\n`);
    if (!findings.length) console.log('No findings.');
    for (const f of findings) {
      console.log(`[${f.severity.toUpperCase()}] ${f.service}: ${f.message}`);
      if (f.command) console.log(`        ${f.command}`);
    }
    console.log(`\n${findings.filter((f) => f.severity === 'high').length} high, ${findings.filter((f) => f.severity === 'warn').length} warn, ${findings.filter((f) => f.severity === 'info').length} info. Nothing was changed.`);
  });
  return findings.some((f) => f.severity === 'high') ? 1 : 0;
}

function cmdCost(flags, manifest, live) {
  const rows = costRows(manifest, live.deployments.map(parseDeployment));
  print(flags, { source: live.source, ratesNote: manifest.rates._note, rows }, () => {
    console.log('ESTIMATES ONLY. Rates are the owner-quoted reference rates, not verified against this workspace.');
    console.log('Beam does not expose credit balance, charges, billable runtime or request counts to the CLI or REST API:');
    console.log('read those from the Beam dashboard (Billing / Usage). Nothing below is an invoice.\n');
    console.log(`${pad('service', 38)}${pad('tier', 13)}${pad('cpu/GiB', 9)}${pad('$/h now', 10)}${pad('$/h shared', 12)}ratio`);
    for (const r of rows) {
      console.log(`${pad(r.name, 38)}${pad(r.tier, 13)}${pad(`${r.cpu}/${r.memoryGiB}`, 9)}${pad(num(r.runningHour), 10)}${pad(num(r.sharedHour), 12)}${r.ratio ? r.ratio.toFixed(1) + 'x' : 'n/a'}${r.alwaysOn ? '   ALWAYS ON: bills every hour' : ''}`);
    }
    console.log('\n"$/h now" is the price while a container of that size is running. Scale-to-zero services only bill for the hours they run.');
  });
}

function cmdOptimize(flags, manifest, live) {
  const parsed = live.deployments.map(parseDeployment);
  const findings = analyze(manifest, parsed);
  const steps = [];
  for (const f of findings) {
    if (f.code === 'retire-candidate' || f.code === 'old-active-version') steps.push({ approval: 'owner approval, plus proof nothing calls it', ...f });
    else if (f.code === 'tier-candidate') steps.push({ approval: 'benchmark first (cost per completed job), then approval, then a redeploy', ...f });
    else if (f.code === 'drift' || f.code === 'long-keep-warm') steps.push({ approval: 'redeploy of the repo source (`npm run beam:deploy:changed`)', ...f });
  }
  print(flags, { dryRun: true, steps }, () => {
    console.log('DRY RUN. This command never changes Beam. Each step below needs the approval shown, and most need a measurement first.\n');
    steps.forEach((s, i) => {
      console.log(`${i + 1}. [${s.severity}] ${s.service}: ${s.message}`);
      console.log(`   Needs: ${s.approval}`);
      if (s.command) console.log(`   Command: ${s.command}`);
    });
    if (!steps.length) console.log('No optimization steps found.');
  });
}

function cmdIdle(flags, manifest, live) {
  const parsed = live.deployments.map(parseDeployment);
  const rep = idleReport(parsed, live.containers);
  const always = rep.filter((r) => r.alwaysOn);
  const other = rep.filter((r) => !r.alwaysOn);
  print(flags, { running: rep }, () => {
    if (!rep.length) { console.log('PASS: zero containers running. Everything is scaled to zero.'); return; }
    for (const r of rep) console.log(`${r.alwaysOn ? 'FAIL' : 'WARN'}: ${r.name} v${r.version} has a ${r.status} container (${r.cpu} vCPU, ${r.memoryGiB} GiB) started ${new Date(r.startedAt * 1000).toISOString()}${r.alwaysOn ? ' and is configured always-on' : ''}`);
    console.log('\nA WARN may just be inside its keep-warm window. Run this again after the keep-warm time has passed with no traffic.');
  });
  return always.length ? 1 : other.length ? 2 : 0;
}

function gitChanged(since) {
  const out = execFileSync('git', ['diff', '--name-only', `${since}..HEAD`], { cwd: ROOT, encoding: 'utf8' });
  return out.split('\n').filter(Boolean);
}
const RECORD = path.join(ROOT, 'deploy', 'beam-deployed.json');
const readRecord = () => (fs.existsSync(RECORD) ? JSON.parse(fs.readFileSync(RECORD, 'utf8')) : {});

function cmdDeploy(flags, manifest, all) {
  const record = readRecord();
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  let targets;
  const reasons = {};
  if (all) {
    targets = manifest.services.filter((s) => s.deployable);
    targets.forEach((s) => { reasons[s.name] = 'deploy all requested'; });
  } else {
    targets = [];
    for (const s of manifest.services.filter((x) => x.deployable)) {
      const base = flags.since || record[s.name]?.commit;
      if (!base) { reasons[s.name] = 'no recorded deploy commit: pass --since <ref> (or deploy once with --apply to start a record)'; continue; }
      const hit = changedServices(manifest, gitChanged(base)).some((x) => x.name === s.name);
      reasons[s.name] = hit ? `backend files changed since ${base.slice(0, 8)}` : `unchanged since ${base.slice(0, 8)}`;
      if (hit) targets.push(s);
    }
  }
  if (flags.service) targets = targets.filter((s) => s.name === flags.service);
  console.log(`${flags.apply ? 'APPLY' : 'DRY RUN'}: ${targets.length} service(s) to deploy (one at a time). Frontend-only changes never match.\n`);
  for (const s of manifest.services.filter((x) => x.deployable)) console.log(`${targets.includes(s) ? '  DEPLOY' : '  skip  '} ${pad(s.name, 38)} ${reasons[s.name]}`);
  if (!flags.apply) { console.log('\nNothing was deployed. Add --apply to run the deploys. Deploys cost build time and credits.'); return 0; }
  if (!targets.length) return 0;
  for (const s of targets) {
    console.log(`\n== deploying ${s.name}`);
    const parts = s.deployCmd.split(' ');
    const cmd = parts[0].endsWith('.sh') ? path.join(ROOT, parts[0]) : parts[0];
    execFileSync(cmd, parts.slice(1), { cwd: ROOT, stdio: 'inherit' });
    record[s.name] = { commit: head, at: new Date().toISOString() };
    fs.mkdirSync(path.dirname(RECORD), { recursive: true });
    fs.writeFileSync(RECORD, JSON.stringify(record, null, 2) + '\n');
  }
  console.log('\nDone. Update the endpoint references (public/_redirects or service_endpoints) to the new addresses, then run npm run beam:verify.');
  return 0;
}

function cmdRollback(flags, manifest, live) {
  const name = flags.service;
  if (!name) { console.error('Usage: npm run beam:rollback -- --service <name> [--apply]'); return 1; }
  const versions = live.deployments.map(parseDeployment).filter((d) => d.name === name).sort((a, b) => b.version - a.version);
  const current = versions.find((v) => v.active) || versions[0];
  const prev = versions.find((v) => v.version < (current?.version ?? 0));
  if (!current || !prev) { console.error(`No earlier version of ${name} to roll back to.`); return 1; }
  const url = prev.port ? `https://${prev.stubId}-${prev.port}.app.beam.cloud` : '(unknown port)';
  console.log(`${flags.apply ? 'APPLY' : 'PLAN'}: roll ${name} back from v${current.version} to v${prev.version}`);
  console.log(`  previous deployment id ${prev.id}, ${prev.active ? 'still active' : 'inactive'}, address ${url}`);
  console.log(`  1. ${prev.active ? 'already active, nothing to start' : `beam deployment start ${prev.id}`}`);
  console.log('  2. point the endpoint reference at the address above (public/_redirects or public.service_endpoints; see docs/BEAM_ROLLBACK_GUIDE.md)');
  console.log(`  3. run npm run beam:verify, then (with owner approval) stop v${current.version}: beam deployment stop ${current.id}`);
  console.log('  Disks and databases are never touched.');
  if (flags.apply && !prev.active) execFileSync('beam', ['deployment', 'start', prev.id], { stdio: 'inherit' });
  if (!flags.apply) console.log('\nNothing was changed. --apply only starts the previous version; it never stops anything.');
  return 0;
}

// ---------------------------------------------------------------- main

function parseArgs(argv) {
  const flags = {}; const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const k = a.slice(2);
      if (['json', 'apply', 'all', 'help'].includes(k)) flags[k] = true; else flags[k] = argv[++i];
    } else rest.push(a);
  }
  return { cmd: rest[0], flags };
}

const HELP = `Usage: node scripts/beam-manifest.mjs <command> [flags]
  status     active services, sizes, tier, keep-warm, running containers (control plane only)
  audit      findings: always-on, old active versions, drift from the repo, tier candidates (exit 1 if any high)
  cost       per-service hourly estimates at the manifest's reference rates (never an invoice)
  optimize   DRY-RUN plan of cost steps with the approval each needs; never changes Beam
  idle       verify containers scaled to zero (exit 0 none, 1 always-on running, 2 some inside keep-warm)
  changed    which services need a deploy (dry run unless --apply)
  deploy     with --all: every deployable service (dry run unless --apply)
  rollback   --service <name>: plan to restore the previous version (--apply only starts it)
Flags: --json  --from-file <dir>  --service <name>  --since <ref>  --all  --apply
Sign-in: BEAM_TOKEN (workspace token) for REST, or --from-file <dir> with deployments.json and containers.json.`;

function main() {
  const { cmd, flags } = parseArgs(process.argv.slice(2));
  if (!cmd || flags.help || cmd === 'help') { console.log(HELP); return 0; }
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'deploy', 'beam-manifest.json'), 'utf8'));
  if (cmd === 'changed') return cmdDeploy(flags, manifest, false);
  if (cmd === 'deploy') return cmdDeploy(flags, manifest, !!flags.all);
  const live = loadLive(flags, manifest);
  switch (cmd) {
    case 'status': return cmdStatus(flags, manifest, live) ?? 0;
    case 'audit': return cmdAudit(flags, manifest, live);
    case 'cost': return cmdCost(flags, manifest, live) ?? 0;
    case 'optimize': return cmdOptimize(flags, manifest, live) ?? 0;
    case 'idle': return cmdIdle(flags, manifest, live);
    case 'rollback': return cmdRollback(flags, manifest, live);
    default: console.error(HELP); return 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(); } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }
}
