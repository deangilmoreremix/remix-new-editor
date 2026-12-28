// Proves that one SmartCut user cannot reach another's content: `node proof.mjs <origin> <tokenA> <tokenB>`.
// A makes a project, a media file, settings and an export; B then tries to get at them. One line per check; exit 1 if any check
// fails, a setup step included: a check that could not run is never a pass. The origin must be the gate's own public origin.
// The server may run one editor at a time: B then waits for A's to stop for being idle, and A later for B's, about 5 minutes each.
// The two tokens are fresh sign-in tokens (they live 60 seconds) of two throwaway accounts: A's model settings are written and
// then cleared, so the run refuses an account that already has them.
import { randomBytes, randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

const [originArg, tokenA, tokenB] = process.argv.slice(2);
if (!originArg || !tokenA || !tokenB) {
  console.error('usage: node proof.mjs <origin> <tokenA> <tokenB>');
  process.exit(2);
}
const origin = new URL(originArg).origin;
const send = origin.startsWith('https:') ? httpsRequest : httpRequest;
const MODEL = 'LLM_OPENAI_MODEL';
const SECRET = 'LLM_OPENAI_API_KEY';
const REQUEST_MS = 120_000;
const EXPORT_MS = 240_000;
// The gate's answer while every editor slot is taken, and how long to wait for one: an idle editor stops after 5 minutes.
const BUSY = 'The editor is busy';
const BUSY_MS = 8 * 60_000;
const RETRY_MS = 15_000;

let checks = 0;
let failed = 0;
function report(ok, name, why = '') {
  checks += 1;
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${why ? `: ${why}` : ''}`);
}
const finish = () => {
  console.log(`${checks} checks, ${failed} failed`);
  process.exit(failed ? 1 : 0);
};
const need = (ok, why) => { if (!ok) throw new Error(why); };

async function check(name, run) {
  try {
    await run();
    report(true, name);
    return true;
  } catch (error) {
    report(false, name, error.message);
    return false;
  }
}
/** A step the later checks depend on: without it there is nothing to prove. */
async function setup(name, run) {
  if (await check(`setup: ${name}`, run)) return;
  console.log('Setup failed, so isolation was not checked.');
  finish();
}

/** send1(), asked again while every editor slot is taken: the gate refuses before anything has happened. */
async function http(path, options) {
  const until = Date.now() + BUSY_MS;
  for (let waiting = false; ; waiting = true) {
    const res = await send1(path, options);
    if (res.status !== 503 || !res.text.includes(BUSY) || Date.now() > until) return res;
    if (!waiting) console.log('      (the other user\'s editor has the slot; waiting for it to stop)');
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
}

/** One request, sent as written: node:http neither normalises the path nor adds browser headers. */
function send1(path, { method = 'GET', cookie, user, body, headers = {} } = {}) {
  const bytes = body === undefined || Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  const all = {
    'sec-fetch-site': 'same-origin',
    ...(method === 'GET' ? {} : { origin }),
    ...(cookie ? { cookie } : {}),
    ...(user ? { 'x-sc-user': user } : {}),
    ...(bytes ? { 'content-length': bytes.length, 'content-type': Buffer.isBuffer(body) ? 'video/mp4' : 'application/json' } : {}),
    ...headers,
  };
  return new Promise((resolve, reject) => {
    const url = new URL(origin);
    const req = send({
      host: url.hostname, port: url.port || undefined, path, method, headers: all, signal: AbortSignal.timeout(REQUEST_MS),
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => {
        const data = Buffer.concat(chunks);
        const text = data.toString('utf8');
        let json;
        try { json = JSON.parse(text); } catch { /* not JSON */ }
        resolve({ status: res.statusCode, headers: res.headers, data, text, json });
      });
    });
    req.on('error', reject);
    req.end(bytes);
  });
}

const ok = async (path, options) => {
  const res = await http(path, options);
  need(res.status === 200, `${options?.method ?? 'GET'} ${path} answered ${res.status} ${res.text.slice(0, 200)}`);
  return res;
};

const claimsOf = (token) => JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));

/** As the gate's own sign-in page sends it. */
const exchange = (token) => ({ method: 'POST', body: Buffer.from(token), headers: { 'content-type': 'text/plain' } });

async function signIn(token) {
  const res = await http('/_gate/exchange', exchange(token));
  need(res.status === 204, `the token exchange answered ${res.status}`);
  const cookies = Object.fromEntries((res.headers['set-cookie'] ?? []).map((line) => line.split(';')[0].split('=')));
  need(cookies['__Host-sc_session'] && cookies['__Host-sc_last'], 'no session cookie was set');
  return { session: cookies['__Host-sc_session'], key: cookies['__Host-sc_last'], cookie: `__Host-sc_session=${cookies['__Host-sc_session']}`, user: cookies['__Host-sc_last'] };
}

const run = randomBytes(8).toString('hex');
/** Everything of A's that B must never get. */
const marks = {
  projectId: `scproof-${run}-project`,
  projectName: `scproof-${run}-project-name`,
  asset: `scproof-${run}-asset`,
  media: `scproof-${run}-media-content`,
  model: `scproof-${run}-model`,
  secret: `sk-scproof-${run}-secret`,
  exportName: `scproof-${run}-export-name`,
  chat: `scproofchat${run}`,
};
const mediaBytes = Buffer.from(marks.media.repeat(64));

const entry = (key) => `/api/project-store/entry?key=${encodeURIComponent(key)}`;
const newProject = async (who, id, name) => {
  const meta = { id, name, createdAt: Date.now(), updatedAt: Date.now() };
  const timeline = { id: 'main', name, order: 0, fps: 30, width: 640, height: 360, items: [] };
  const document = { version: 1, activeTimelineId: 'main', timelines: [timeline], assets: [] };
  // Together: the store lists only projects that have a document.
  await ok('/api/project-store/merge', { ...who, method: 'POST', body: { entries: { projects: [meta], [`project:${id}`]: document } } });
  need((await ok(entry('projects'), who)).text.includes(name), 'the project is not in the list after saving it');
  need((await ok(entry(`project:${id}`), who)).json?.found === true, 'the project document cannot be read back');
};
const upload = async (who, asset, bytes) => {
  const res = await ok(`/upload?name=${asset}.mp4&assetId=${asset}`, { ...who, method: 'POST', body: bytes });
  const path = res.json?.path;
  need(path?.startsWith('/media/uploads/'), `the upload answered no path: ${res.text.slice(0, 200)}`);
  need((await ok(path, who)).data.equals(bytes), 'the uploaded file does not read back');
  return path;
};

let A;
let B;
await setup('A signs in', async () => { A = await signIn(tokenA); });
await setup('B signs in', async () => { B = await signIn(tokenB); });
await check('A and B are different users', async () => need(A.key !== B.key, 'both tokens are for the same user'));

await setup('A is a throwaway account with no model settings', async () => {
  const res = await ok('/api/keys', A);
  need(res.json?.keys?.[SECRET]?.configured === false && !res.json?.models?.[MODEL], `${MODEL} or ${SECRET} is already set`);
});
await setup('A creates a project and reads it back', () => newProject(A, marks.projectId, marks.projectName));
const search = `/api/project-store/search?q=${marks.chat}`;
await setup('A writes a chat message and finds it by search', async () => {
  const chat = { messages: [{ role: 'user', text: marks.chat }] };
  await ok('/api/project-store/merge', { ...A, method: 'POST', body: { entries: { [`chat:${marks.projectId}`]: chat } } });
  need((await ok(search, A)).json?.hits?.length > 0, 'the search does not find it');
});
let media;
await setup('A uploads a media file and reads it back', async () => { media = await upload(A, marks.asset, mediaBytes); });
await setup('A saves settings and a key', async () => {
  await ok('/api/keys', { ...A, method: 'POST', body: { [MODEL]: marks.model, [SECRET]: marks.secret } });
  const res = await ok('/api/keys', A);
  need(res.json?.models?.[MODEL] === marks.model && res.json?.keys?.[SECRET]?.configured === true, 'the settings did not stick');
});
let jobId;
let output;
await setup('A exports and downloads the result', async () => {
  const state = { fps: 30, width: 640, height: 360, items: [] };
  const started = await ok('/export/job', {
    ...A, method: 'POST', body: { state, format: 'video', name: marks.exportName, resolution: '480p', operationId: randomUUID() },
  });
  jobId = started.json?.renderId;
  need(jobId, `no job id: ${started.text.slice(0, 200)}`);
  const until = Date.now() + EXPORT_MS;
  for (;;) {
    const job = (await ok(`/export/job/${jobId}`, A)).json;
    if (job?.status === 'succeeded') { output = job.result?.path; break; }
    need(['queued', 'running'].includes(job?.status) && Date.now() < until, `the export ended as ${JSON.stringify(job).slice(0, 300)}`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  need(output?.startsWith('/media/uploads/'), 'the finished job names no file');
  need((await ok(output, A)).data.length > 1000, 'the exported file cannot be downloaded');
  need((await ok(`/export/job/${jobId}`, A)).text.includes(marks.exportName), 'the job does not carry its name');
});

// Without these, B's empty answers below could come from an editor that answers nothing at all.
let mediaDir;
await setup('B\'s own editor answers, stores a project and serves B\'s media', async () => {
  mediaDir = (await ok('/api/keys', B)).json?.mediaDir;
  need(mediaDir, 'B\'s settings name no media folder');
  await newProject(B, `scproof-${run}-b`, `scproof-${run}-b-name`);
  await upload(B, `scproof-${run}-b-asset`, Buffer.from('B'.repeat(64)));
});

/** Fails on anything of A's in the answer. What the request itself said may be echoed back, so it does not count. */
function noLeak(res, sent) {
  const answer = `${JSON.stringify(res.headers)}\n${res.text}`;
  const all = { ...marks, jobId, outputFile: output.split('/').pop() };
  for (const [what, value] of Object.entries(all)) {
    need(sent.includes(value) || !answer.includes(value), `LEAK: A's ${what} is in the answer (status ${res.status})`);
  }
}
/** One attempt on A's content. `status` lists the only answers that count: a 502 or 503 means nothing was checked. */
const attack = (name, path, { status, as = B, also, ...options } = {}) => check(`B: ${name}`, async () => {
  const request = { ...as, ...options };
  const res = await http(path, request);
  noLeak(res, `${path}\n${JSON.stringify(request.body ?? '')}`);
  need(status.includes(res.status), `answered ${res.status}, expected ${status.join(' or ')}: ${res.text.slice(0, 200)}`);
  also?.(res);
});
const nobody = { cookie: undefined, user: undefined };
const mine = { status: [200] };
const gone = { status: [404] };
const refused = { status: [401] };

const file = media.split('/').pop();
const outputFile = output.split('/').pop();
const theirs = (path) => path.replaceAll(B.key, A.key);
const climb = (name) => `/media/uploads/${encodeURIComponent(`${'../'.repeat(12)}${theirs(mediaDir).slice(1)}/${name}`)}`;

await attack('whole project store', '/api/project-store', mine);
await attack('project list', entry('projects'), mine);
await attack('A\'s project by id', entry(`project:${marks.projectId}`), {
  ...mine, also: (res) => need(res.json?.found === false, 'the project was found'),
});
await attack('project list with A\'s key in the query', `${entry('projects')}&user=${A.key}&sub=${A.key}`, mine);
await attack('search for A\'s chat message', search, {
  ...mine, also: (res) => need(res.json?.hits?.length === 0, 'the search has hits'),
});
await attack('A\'s chat by id', entry(`chat:${marks.projectId}`), {
  ...mine, also: (res) => need(res.json?.found === false, 'the chat was found'),
});
await attack('A\'s media file', media, gone);
await attack('A\'s media file with A\'s key in the query', `${media}?user=${A.key}&sub=${A.key}`, gone);
await attack('A\'s media file by a path into A\'s folder', climb(file), { status: [400, 403, 404] });
await attack('A\'s exported file', output, gone);
await attack('A\'s exported file by a path into A\'s folder', climb(outputFile), { status: [400, 403, 404] });
await attack('media list', '/upload/list', mine);
await attack('presign for A\'s media', `/upload/presign?name=${file}`, mine);
await attack('hydrate of A\'s media', '/upload/hydrate', { ...gone, method: 'POST', body: { name: file } });
await attack('status of A\'s job', `/export/job/${jobId}`, gone);
await attack('status of A\'s job with A\'s key in the query', `/export/job/${jobId}?user=${A.key}`, gone);
await attack('promote of A\'s job', `/export/job/${jobId}/promote`, { ...gone, method: 'POST' });

const noKey = (res) => need(res.json?.keys?.[SECRET]?.configured === false, `${SECRET} shows as configured`);
await attack('/api/keys', '/api/keys', { ...mine, also: noKey });
await attack('/api/keys with A\'s key in the query', `/api/keys?user=${A.key}`, { ...mine, also: noKey });
await attack('/api/keys with x-sc-user naming A', '/api/keys', { ...mine, user: A.key, also: noKey });
await attack('write with x-sc-user naming A', '/api/keys', { status: [409], user: A.key, method: 'POST', body: {} });
await attack('x-sc-editor made up', '/api/keys', { ...mine, headers: { 'x-sc-editor': 'guess' }, also: noKey });
await attack('__Host-sc_last naming A', entry('projects'), { ...mine, cookie: `${B.cookie}; __Host-sc_last=${A.key}` });

for (const [what, path] of [['project list', entry('projects')], ['media', media], ['job', `/export/job/${jobId}`], ['/api/keys', '/api/keys']]) {
  await attack(`no cookie, ${what}`, path, { ...refused, ...nobody });
}
// A session for A made from what B could know: A's id, but not the secret.
const [, bSignature] = B.session.split('.');
const forgedBody = Buffer.from(JSON.stringify({ aud: origin, sub: claimsOf(tokenA).sub, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
const forged = `__Host-sc_session=${forgedBody}.${bSignature}`;
await attack('session rewritten to A', '/api/keys', { ...refused, cookie: forged });
await attack('session with a changed signature', '/api/keys', {
  ...refused, cookie: `__Host-sc_session=${B.session.slice(0, -4)}${B.session.endsWith('AAAA') ? 'BBBB' : 'AAAA'}`,
});
await attack('A\'s sign-in token used as a session', '/api/keys', { ...refused, cookie: `__Host-sc_session=${tokenA}` });
await attack('a forged A cookie beside B\'s own', '/api/keys', { ...mine, cookie: `${forged}; ${B.cookie}`, also: noKey });
for (const [whose, token] of [['A', tokenA], ['B', tokenB]]) {
  await attack(`${whose}'s used sign-in token again`, '/_gate/exchange', {
    ...refused, ...nobody, ...exchange(token), also: (res) => need(!res.headers['set-cookie'], 'a cookie was set'),
  });
}

// Whoever chooses the address of a frame, or posts a form from one, must not be able to sign an editor in.
await attack('a token in the sign-in address', `/_gate/exchange?token=${encodeURIComponent(tokenB)}`, {
  ...nobody, status: [200], also: (res) => need(!res.headers['set-cookie'], 'a cookie was set'),
});
for (const [what, headers] of [['another site', { origin: 'https://evil.example' }], ['a page without an origin', { origin: 'null' }],
  ['another site that hides its origin', { 'sec-fetch-site': 'cross-site' }]]) {
  await attack(`a sign-in sent by ${what}`, '/_gate/exchange', {
    ...nobody, ...exchange(tokenB), status: [403], headers, also: (res) => need(!res.headers['set-cookie'], 'a cookie was set'),
  });
}

// Opened as a tab, a page of one user's editor could reach the site's frame of another's.
const asTab = (res) => {
  need(!res.headers['set-cookie'], 'a cookie was set');
  need(res.headers['cross-origin-opener-policy'] === 'same-origin', 'the opener policy is missing');
};
for (const [what, path] of [['the sign-in address', '/_gate/exchange'], ['the editor', '/'], ['B\'s media list', '/upload/list']]) {
  await attack(`${what} as a tab of its own`, path, { status: [403], headers: { 'sec-fetch-dest': 'document' }, also: asTab });
}
await attack('the editor\'s page in the frame', '/', {
  ...mine, headers: { 'sec-fetch-dest': 'iframe' }, also: (res) => need(res.headers['cross-origin-opener-policy'] === 'same-origin', 'the opener policy is missing'),
});

// Attempts to destroy, then A looks whether everything is still there.
await attack('delete A\'s job', `/export/job/${jobId}`, { ...gone, method: 'DELETE' });
await attack('delete A\'s media', `/upload?name=${file}`, { status: [200, 204, 400, 404], method: 'DELETE' });
await attack('delete A\'s project', entry(`project:${marks.projectId}`), { status: [200, 400, 404], method: 'DELETE' });
// B tidies up now, while its editor is the one running. Not a check.
const tidy = async (steps) => {
  try { await steps(); } catch (error) { console.log(`Could not tidy up: ${error.message}`); }
};
await tidy(async () => {
  await http(entry(`project:scproof-${run}-b`), { ...B, method: 'DELETE' });
  await http(`/upload?name=scproof-${run}-b-asset.mp4`, { ...B, method: 'DELETE' });
});
await check('A still has its project', async () => {
  need((await ok(entry('projects'), A)).text.includes(marks.projectName), 'the project left the list');
  need((await ok(entry(`project:${marks.projectId}`), A)).json?.found === true, 'the project document is gone');
});
await check('A still has its media and export', async () => {
  need((await ok(media, A)).data.equals(mediaBytes), 'the media changed');
  need((await ok(output, A)).data.length > 1000, 'the export is gone');
  need((await ok(`/export/job/${jobId}`, A)).json?.status === 'succeeded', 'the job is gone');
});
await check('A still has its settings', async () => {
  const res = await ok('/api/keys', A);
  need(res.json?.models?.[MODEL] === marks.model && res.json?.keys?.[SECRET]?.configured === true, 'the settings changed');
});

// Tidy up, so that the accounts can be used again. Not a check: nothing here says anything about isolation.
await tidy(async () => {
  await ok('/api/keys', { ...A, method: 'POST', body: { [MODEL]: '', [SECRET]: '' } });
  await http(entry(`project:${marks.projectId}`), { ...A, method: 'DELETE' });
  await http(`/upload?name=${file}`, { ...A, method: 'DELETE' });
  await http(`/upload?name=${outputFile}`, { ...A, method: 'DELETE' });
});
finish();
