#!/usr/bin/env node
/**
 * Deploy a service to Beam and register its new address, so the apps keep finding it.
 *
 * Beam gives a service a new address on every deploy. This runs `beam deploy`, reads the address Beam prints, waits until the
 * service answers /health, then writes the address to public.service_endpoints (the apps read it at runtime). Nothing else
 * has to be updated after a deploy: no environment variables, no site rebuild.
 *
 *   node scripts/beam-deploy-registered.mjs --name opengrab-worker --port 8000 --cwd services/opengrab-worker \
 *        --env-file ~/.opengrab-worker.env -- --dockerfile Dockerfile.beam --cpu 1 --memory 2Gi ...
 *
 *   --name        service name (also the registry name and the Beam deployment name)
 *   --port        the port Beam exposes
 *   --cwd         folder to deploy from (default: current folder)
 *   --env-file    KEY=VALUE lines passed to the service as `--env KEY=VALUE` (keeps secrets out of the shell history)
 *   --health      health path (default /health)
 *   --skip-health register without waiting for /health (for networks that cannot reach new Beam addresses)
 *   --dry-run     print the beam command and stop
 *   everything after `--` goes to `beam deploy` unchanged
 *
 * Needs SUPABASE_URL and SUPABASE_SERVICE_KEY in the environment (the service key is only used to write the registry row).
 * BEAM_BIN overrides the beam executable.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BEAM_URL = /^https:\/\/[a-z0-9-]+\.app\.beam\.cloud$/;
const NAME = /^[a-z0-9-]{1,64}$/;

/** The address Beam prints for a port, e.g. "Port 8000: https://<id>-8000.app.beam.cloud". */
export function parseBeamUrl(output, port) {
  const m = new RegExp(`Port\\s+${Number(port)}:\\s+(https://[a-z0-9-]+\\.app\\.beam\\.cloud)\\b`).exec(String(output));
  return m ? m[1] : null;
}

/** KEY=VALUE lines (comments and blanks ignored) -> ['--env', 'KEY=VALUE', ...]. */
export function envFileToArgs(text) {
  const args = [];
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    const key = line.slice(0, i).replace(/^export\s+/, '').trim();
    let value = line.slice(i + 1).trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) args.push('--env', `${key}=${value}`);
  }
  return args;
}

export async function waitHealthy(url, { path = '/health', timeoutMs = 300_000, intervalMs = 5000, fetchImpl = globalThis.fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last;
  for (;;) {
    try {
      const res = await fetchImpl(`${url}${path}`, { signal: globalThis.AbortSignal.timeout(60_000) });
      if (res.ok) return true;
      last = `HTTP ${res.status}`;
    } catch (e) {
      last = e?.message || 'unreachable';
    }
    if (Date.now() + intervalMs > deadline) throw new Error(`${url}${path} did not become healthy: ${last || 'no answer'}`);
    await sleep(intervalMs);
  }
}

export async function register({ supabaseUrl, serviceKey, name, url, fetchImpl = globalThis.fetch }) {
  if (!NAME.test(name)) throw new Error(`bad service name: ${name}`);
  if (!BEAM_URL.test(url)) throw new Error(`not a Beam address: ${url}`);
  const base = `${String(supabaseUrl).replace(/\/$/, '')}/rest/v1/service_endpoints`;
  const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
  const res = await fetchImpl(base, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({ name, url, updated_at: new Date().toISOString() }),
  });
  if (!res.ok) throw new Error(`registry write failed: HTTP ${res.status}`);
  const rows = await res.json().catch(() => []);
  if (rows?.[0]?.url !== url) throw new Error('registry write did not stick');
  return rows[0];
}

function run(bin, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const take = (d) => { out += d; process.stdout.write(d); };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`beam deploy exited with ${code}`))));
  });
}

export function parseArgs(argv) {
  const dash = argv.indexOf('--');
  const own = dash === -1 ? argv : argv.slice(0, dash);
  const beamArgs = dash === -1 ? [] : argv.slice(dash + 1);
  const o = { health: '/health', cwd: process.cwd(), beamArgs };
  for (let i = 0; i < own.length; i += 1) {
    const a = own[i];
    if (a === '--dry-run') o.dryRun = true;
    else if (a === '--skip-health') o.skipHealth = true;
    else if (['--name', '--port', '--cwd', '--env-file', '--health'].includes(a)) o[a.slice(2).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = own[(i += 1)];
    else throw new Error(`unknown option ${a}`);
  }
  if (!o.name || !NAME.test(o.name)) throw new Error('--name is required (lowercase letters, digits, dashes)');
  if (!o.port || !/^\d+$/.test(o.port)) throw new Error('--port is required');
  return o;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const envArgs = o.envFile ? envFileToArgs(readFileSync(o.envFile, 'utf8')) : [];
  const args = ['--no-input', 'deploy', '--name', o.name, '--port', o.port, ...o.beamArgs, ...envArgs];
  const bin = process.env.BEAM_BIN || 'beam';
  if (o.dryRun) {
    console.log(`${bin} ${args.map((a, i) => (args[i - 1] === '--env' ? a.replace(/=.*/, '=<hidden>') : a)).join(' ')}`);
    return;
  }
  const { SUPABASE_URL: supabaseUrl, SUPABASE_SERVICE_KEY: serviceKey } = process.env;
  if (!supabaseUrl || !serviceKey) throw new Error('set SUPABASE_URL and SUPABASE_SERVICE_KEY (used only to write the registry row)');

  const output = await run(bin, args, o.cwd);
  const url = parseBeamUrl(output, o.port);
  if (!url) throw new Error(`could not find "Port ${o.port}: https://…app.beam.cloud" in the beam output`);
  if (o.skipHealth) console.log(`\nDeployed ${o.name} at ${url} (health check skipped)`);
  else {
    console.log(`\nDeployed ${o.name} at ${url}; waiting for ${o.health} …`);
    await waitHealthy(url, { path: o.health });
  }
  await register({ supabaseUrl, serviceKey, name: o.name, url });
  console.log(`Registered ${o.name} -> ${url}\nThe apps pick the new address up within a minute; nothing else to update.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(`\n${e.message}`); process.exit(1); });
}
