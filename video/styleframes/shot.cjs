const { chromium } = require('playwright');
(async()=>{ const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1920,height:1080}});
 await p.goto('file:///home/user/remix-new-editor/video/styleframes/sf.html'); await p.waitForTimeout(500);
 for(const id of ['a','b','c']){ await (await p.$('#'+id)).screenshot({path:`/home/user/remix-new-editor/video/styleframes/styleframe-${id}.png`}); }
 await b.close(); console.log('ok'); })();
