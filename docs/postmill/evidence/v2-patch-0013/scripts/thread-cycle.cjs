// Thread create / read / list / update / delete cycle through the REAL @mastra/memory Memory object and the REAL patched store module
// (apps/backend/dist .../chat/mastra.store.js), connected as postmill_runtime. No LLM is called: only the storage calls the agent uses for memory.
// usage: TREE=<patched tree> ORG=<org id> node thread-cycle.cjs   (env as the backend's .env, plus SMARTVIDEO_MASTRA_SCHEMA)
const path = require('path');
const T = process.env.TREE;
require('module').Module._initPaths();
const req = require('module').createRequire(T + '/apps/backend/package.json');
const dist = T + '/apps/backend/dist/libraries/nestjs-libraries/src/chat';
(async () => {
  const { Memory } = req('@mastra/memory');
  const { pStore } = require(dist + '/mastra.store.js');
  const org = process.env.ORG;
  const memory = new Memory({ storage: pStore, options: { generateTitle: false } });
  const out = [];
  const step = async (name, fn) => { try { const v = await fn(); out.push(`ok   ${name}${v === undefined ? '' : ' -> ' + JSON.stringify(v)}`); return v; } catch (e) { out.push(`FAIL ${name}: ${(e && (e.message || e.id)) || e}`); return undefined; } };
  const id = 'p13-thread-' + Date.now();
  await step('createThread', async () => { const t = await memory.createThread({ threadId: id, resourceId: org, title: 'P13 thread', metadata: { probe: true } }); return { id: t.id, title: t.title }; });
  await step('listThreads (filter resourceId)', async () => (await memory.listThreads({ filter: { resourceId: org }, perPage: 50, page: 0, orderBy: { field: 'createdAt', direction: 'DESC' } })).threads.map((t) => t.title));
  await step('getThreadById', async () => (await memory.getThreadById({ threadId: id, resourceId: org })).title);
  await step('saveMessages (2)', async () => { const r = await memory.saveMessages({ messages: [
    { id: id + '-m1', role: 'user', createdAt: new Date(), threadId: id, resourceId: org, content: { format: 2, parts: [{ type: 'text', text: 'hello' }] } },
    { id: id + '-m2', role: 'assistant', createdAt: new Date(Date.now() + 1), threadId: id, resourceId: org, content: { format: 2, parts: [{ type: 'text', text: 'hi there' }] } }] }); return r.messages.length; });
  await step('recall', async () => (await memory.recall({ resourceId: org, threadId: id, perPage: 100, page: 0 })).messages.map((m) => m.role));
  await step('updateThread (title)', async () => (await memory.updateThread({ id, title: 'P13 renamed', metadata: { probe: true } })).title);
  if (process.env.KEEP !== '1') await step('deleteThread', async () => { await memory.deleteThread(id); return 'deleted'; });
  if (process.env.KEEP !== '1') await step('getThreadById after delete', async () => (await memory.getThreadById({ threadId: id, resourceId: org })) === null ? 'null (gone)' : 'STILL THERE');
  console.log(out.join('\n'));
  console.log('thread id: ' + id);
  await pStore.close();
  process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
})().catch((e) => { console.error('fatal', e); process.exit(2); });
