const { chromium } = require('playwright');
const OUT='/home/user/remix-new-editor/video/project/public/textures/live/';
(async()=>{ const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:4,colorScheme:'dark'}); const p=await ctx.newPage();
 await p.goto('https://smartvid.app/#/templates',{waitUntil:'load',timeout:90000}); const sk=p.getByText('Skip for now'); await sk.first().waitFor({timeout:15000}).catch(()=>{}); if(await sk.count()) await sk.first().click().catch(()=>{}); await p.waitForTimeout(8000); await p.evaluate(()=>document.fonts.ready);
 await p.screenshot({path:OUT+'hero-card-hires.png',clip:{x:820,y:702,width:348,height:212}}); console.log('4x tile ok'); await b.close(); })();
