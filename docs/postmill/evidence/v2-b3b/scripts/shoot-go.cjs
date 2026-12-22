const fs=require('fs');const {chromium}=require('/opt/node22/lib/node_modules/playwright')
const S='/tmp/claude-0/s/590833020237/scratchpad/v2b3b';const acc=JSON.parse(fs.readFileSync(S+'/rt/accounts.json'));const BASE='http://127.0.0.1:4261'
;(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox','--no-proxy-server']})
const c=await b.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1,locale:'en-US',timezoneId:'UTC',reducedMotion:'reduce'})
await c.addCookies([{name:'mode',value:'dark',url:BASE},{name:'auth',value:acc.done.jwt,url:BASE},{name:'ss_brand',value:'go',url:BASE}])
const p=await c.newPage();await p.goto(BASE+'/posts/post',{waitUntil:'networkidle'});await p.waitForTimeout(2500)
await p.addStyleTag({content:'*{animation:none!important;transition:none!important}'})
// dismiss tour
for(const t of ['Skip tour']){const l=p.getByText(t).first(); if(await l.count()) await l.click().catch(()=>{})}
await p.waitForTimeout(800)
await p.screenshot({path:S+'/shots/08-composer-go-brand.png'})
console.log(await p.title(), (await p.locator('link[rel=icon]').evaluateAll(e=>e.map(x=>x.href))).join(' '))
await b.close()})()
