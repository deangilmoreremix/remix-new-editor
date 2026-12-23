// Runs the INSTALLED @mastra/pg PostgresStore.init() against $URL with schemaName 'postmill' (as postmill_migrator, on a scratch database).
// This is the authoritative source for migration 0004; see derive-0004.mjs. usage: URL=postgresql://... TREE=<built patched tree> node init-mastra.cjs
const { PostgresStore } = require(process.env.TREE + '/node_modules/@mastra/pg');
(async () => {
  const s = new PostgresStore({ id: 'derive', connectionString: process.env.URL, schemaName: 'postmill' });
  await s.init();
  console.log('init() done');
  await s.close();
})().catch((e) => { console.error(e); process.exit(1); });
