// WebDriver helper for the cross-browser runs. Needs `selenium-webdriver` (NOT a repo dependency: `npm i selenium-webdriver` in a scratch dir
// and run with NODE_PATH=<scratch>/node_modules), geckodriver + a real Firefox .deb (Mozilla Team PPA), WebKitWebDriver + MiniBrowser
// (apt: webkit2gtk-driver), and Chromium (CHROMIUM_PATH). WebKit needs a display: run under `xvfb-run -a`.
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
const require = createRequire(import.meta.url)
const sel = require(process.env.SELENIUM_PATH ?? 'selenium-webdriver')
const { Builder } = sel

export async function openBrowser(kind, opts = {}) {
  const w = opts.width ?? 1100, h = opts.height ?? 1400
  if (kind === 'firefox') {
    const ff = require((process.env.SELENIUM_PATH ?? 'selenium-webdriver') + '/firefox')
    const o = new ff.Options().addArguments(...(process.env.FF_HEADED ? [] : ['-headless']), `--width=${w}`, `--height=${h}`).setBinary(process.env.FIREFOX_PATH ?? '/usr/bin/firefox')
    // Prefs that only remove user-gesture friction for the audio run; none of them change codec support.
    for (const [k, v] of Object.entries(opts.prefs ?? {})) o.setPreference(k, v)
    const svc = new ff.ServiceBuilder(process.env.GECKODRIVER ?? '/usr/bin/geckodriver')
    const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(o).setFirefoxService(svc).build()
    return { driver, kind, close: async () => driver.quit() }
  }
  if (kind === 'webkit') {
    const port = opts.port ?? Number(process.env.WK_PORT ?? 4455)
    const proc = spawn('WebKitWebDriver', [`--port=${port}`], { stdio: 'inherit' })
    await new Promise((r) => setTimeout(r, 1500))
    const caps = { browserName: 'MiniBrowser', 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation', ...(process.env.WK_ARGS ? process.env.WK_ARGS.split(' ') : [])] } }
    const driver = await new Builder().usingServer(`http://127.0.0.1:${port}`).withCapabilities(caps).build()
    return { driver, kind, close: async () => { try { await driver.quit() } catch {} proc.kill() } }
  }
  if (kind === 'chromium') {
    // Playwright-driven Chromium behind the same minimal driver surface (chromedriver is not installable here).
    const { chromium } = require('playwright')
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox', ...(opts.args ?? [])] })
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 200)))
    const driver = {
      get: (u) => page.goto(u, { waitUntil: 'load' }),
      executeScript: (src, ...a) => page.evaluate(({ src, a }) => new Function('args', 'return (function(){' + src.replace(/arguments\[(\d+)\]/g, 'args[$1]') + '}).apply(null,args)')(a), { src, a }),
      executeAsyncScript: (src, ...a) => page.evaluate(({ src, a }) => new Promise((res) => { const f = new Function('return function(){' + src + '}')(); f.apply(null, [...a, res]) }), { src, a }),
      findElement: (sel) => ({ takeScreenshot: async () => (await page.locator(sel.css).screenshot()).toString('base64') }),
      getCapabilities: async () => ({ get: () => browser.version() }),
      manage: () => ({ setTimeouts: async () => {} }),
      quit: () => browser.close(),
      page,
    }
    return { driver, kind, close: async () => browser.close() }
  }
  throw new Error('unknown browser ' + kind)
}

/** Run an async function body in the page (it may `await`), return its value. */
export async function evalAsync(driver, fnSource, ...args) {
  const script = `const done = arguments[arguments.length - 1]; const args = Array.prototype.slice.call(arguments, 0, -1);
    (async () => { ${fnSource} })().then((r) => done({ ok: true, value: r }), (e) => done({ ok: false, error: String(e && e.message || e) }));`
  const r = await driver.executeAsyncScript(script, ...args)
  if (!r.ok) throw new Error(r.error)
  return r.value
}
