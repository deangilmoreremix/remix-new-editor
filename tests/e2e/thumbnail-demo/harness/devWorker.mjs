// The Vite dev server hands the TypeScript render worker (?worker_file) out unstripped; the production build strips it (engine-prod.mjs runs THAT build).
// WebKit reports a worker script error as a page error, so every context the tests open serves the worker module the way the build does, and the REAL
// worker code runs. Chromium and Firefox quietly fall back to drawing on the page when the dev worker cannot start, so this changes nothing for them.
export const routeDevWorker = (browser) => {
  const open = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const ctx = await open(...args);
    await ctx.route('**/personalized/renderWorker.ts?worker_file*', async (route) => {
      const plain = route.request().url().split('?')[0];
      const res = await ctx.request.get(plain);
      await route.fulfill({ status: 200, contentType: 'text/javascript', body: await res.text() });
    });
    return ctx;
  };
  return browser;
};
