const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH);
const fs = require('fs');
function jwt() {
  // DEV-ONLY fixture: signs a session token for the local throwaway DB user with the local throwaway JWT_SECRET (read from the scratch .env, never printed).
  const env = fs.readFileSync('/tmp/postmill-run/postmill/.env', 'utf8');
  const secret = /JWT_SECRET="?([^"\n]+)"?/.exec(env)[1];
  const jsonwebtoken = require('/tmp/postmill-run/postmill/node_modules/jsonwebtoken');
  return jsonwebtoken.sign({ id: '3135cc02-6cd6-43d0-a1d8-f2e20a8537bc' }, secret, { expiresIn: '1d', algorithm: 'HS256' });
}
async function launch() {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--no-proxy-server'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies([{ name: 'auth', value: jwt(), url: 'http://localhost:4200' }]);
  return { browser, ctx };
}
module.exports = { launch, shots: path.join(__dirname, 'shots') };
