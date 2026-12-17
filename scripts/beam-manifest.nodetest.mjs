import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseDeployment, groupActive, hourly, analyze, costRows, changedServices, idleReport } from './beam-manifest.mjs';

const manifest = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../deploy/beam-manifest.json', import.meta.url)), 'utf8'));

const rec = (name, version, active, over = {}) => ({
  external_id: `dep-${name}-${version}`, stub_id: `stub-${name}-${version}`, name, version, active, created_at: '2026-12-01T00:00:00Z',
  stub: { config: JSON.stringify({ cpu_tier: over.tier ?? 'performance', keep_warm_seconds: over.keepWarm ?? 120, ports: [8080], disks: [],
    runtime: { cpu: (over.cpu ?? 1) * 1000, memory: (over.mem ?? 1) * 1024, gpu: over.gpu ?? '' },
    autoscaler: { min_containers: over.min ?? 0, max_containers: 1 } }) },
});

test('parseDeployment converts units and tolerates a broken config', () => {
  const p = parseDeployment(rec('x', 2, true, { cpu: 2, mem: 4, tier: 'shared' }));
  assert.deepEqual([p.cpu, p.memoryGiB, p.tier, p.minContainers, p.port], [2, 4, 'shared', 0, 8080]);
  const bad = parseDeployment({ external_id: 'a', name: 'n', version: 1, active: true, stub: { config: '{nope' } });
  assert.equal(bad.tier, null);
});

test('groupActive takes the newest active version and lists the older ones', () => {
  const g = groupActive([rec('gate', 1, true), rec('gate', 5, true), rec('gate', 3, true), rec('gate', 4, false)].map(parseDeployment));
  assert.equal(g.length, 1);
  assert.equal(g[0].current.version, 5);
  assert.deepEqual(g[0].older.map((o) => o.version), [3, 1]);
});

test('hourly uses the tier rates and returns null for unknown input', () => {
  assert.ok(Math.abs(hourly(manifest.rates, 'shared', 2, 8) - 0.066) < 1e-9);
  assert.ok(Math.abs(hourly(manifest.rates, 'performance', 2, 4) - 0.14) < 1e-9);
  assert.equal(hourly(manifest.rates, 'shared', null, 4), null);
});

test('analyze flags always-on, old versions, drift and GPUs, and proposes (never runs) stop commands', () => {
  const live = [rec('openchatcut', 5, true, { min: 1, cpu: 2, mem: 8, tier: 'shared' }), rec('agentsdr', 3, true, { tier: 'shared', cpu: 2, mem: 4, keepWarm: 1800 }),
    rec('smartvid-vidbee-gate', 5, true), rec('smartvid-vidbee-gate', 1, true), rec('smartvid-downloader', 11, true, { cpu: 2, mem: 4, keepWarm: 600 }), rec('mystery', 1, true, { gpu: 'A10' })].map(parseDeployment);
  const f = analyze(manifest, live);
  const codes = (svc) => f.filter((x) => x.service === svc).map((x) => x.code);
  assert.ok(codes('openchatcut').includes('always-on'));
  assert.ok(codes('openchatcut').includes('retire-candidate'));
  assert.ok(codes('agentsdr').includes('long-keep-warm') && !codes('agentsdr').includes('drift'), 'no desired keep-warm is set, so only the long value is flagged');
  assert.ok(codes('smartvid-downloader').includes('drift'));
  assert.ok(codes('smartvid-vidbee-gate').includes('old-active-version'));
  assert.ok(codes('mystery').includes('gpu') && codes('mystery').includes('not-in-manifest'));
  assert.equal(f[0].severity, 'high');
  assert.ok(f.filter((x) => x.command).every((x) => x.command.includes('needs')), 'every stop command carries its approval note');
});

test('costRows marks always-on and gives ratios only when both prices exist', () => {
  const rows = costRows(manifest, [rec('openchatcut', 5, true, { min: 1, cpu: 2, mem: 8, tier: 'shared' }), rec('director-db', 1, true, { cpu: 1, mem: 0.5 })].map(parseDeployment));
  assert.equal(rows.find((r) => r.name === 'openchatcut').alwaysOn, true);
  assert.ok(Math.abs(rows.find((r) => r.name === 'director-db').ratio - 4) < 0.01);
});

test('changedServices matches backend paths only, so frontend-only changes deploy nothing', () => {
  assert.deepEqual(changedServices(manifest, ['src/components/ChatCutPage.js', 'README.md', 'public/_redirects']).map((s) => s.name), []);
  assert.deepEqual(changedServices(manifest, ['backend/beam-gate/app.py']).map((s) => s.name), ['smartvid-vidbee-gate']);
  assert.deepEqual(changedServices(manifest, ['services/scrapling-worker/app.py']).map((s) => s.name), ['smartvideo-personalization-discovery']);
  assert.deepEqual(changedServices(manifest, ['services/opengrab-worker/start.sh']).map((s) => s.name), [], 'a non-deployable service is never selected');
});

test('manifest never marks the database deployable', () => {
  assert.equal(manifest.services.find((s) => s.name === 'director-db').deployable, false);
});

test('idleReport maps containers to deployments and flags always-on', () => {
  const parsed = [rec('openchatcut', 5, true, { min: 1 }), rec('agentsdr', 3, true)].map(parseDeployment);
  const r = idleReport(parsed, [{ container_id: 'c1', stub_id: 'stub-openchatcut-5', status: 'RUNNING', cpu: 2000, memory: 8192, started_at: 1 }, { container_id: 'c2', stub_id: 'zzz', status: 'RUNNING', cpu: 1000, memory: 1024, started_at: 2 }]);
  assert.equal(r[0].alwaysOn, true);
  assert.equal(r[1].name, 'unknown');
});
