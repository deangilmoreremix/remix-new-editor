const { launch, shots } = require('./lib.cjs');
(async () => {
  const { browser, ctx } = await launch();
  const host = await ctx.newPage();
  const msgs = [];
  host.on('console', (m) => { if (/frame|Refused/i.test(m.text())) msgs.push(m.text().slice(0, 300)); });
  await host.goto('http://127.0.0.1:5600/'); await host.waitForTimeout(1000);
  await host.evaluate(() => { const f = document.createElement('iframe'); f.id = 'pmframe'; f.src = 'http://localhost:4200/media/designer'; f.style.cssText = 'width:1000px;height:500px'; document.body.appendChild(f); });
  await host.waitForTimeout(4000);
  const frame = host.frames().find((f) => f.url().startsWith('http://localhost:4200'));
  console.log('frames', host.frames().map((f) => f.url()), 'console', msgs);
  await host.screenshot({ path: shots + '/D-iframe-blocked-by-frame-ancestors.png' });
  await browser.close();
})();
