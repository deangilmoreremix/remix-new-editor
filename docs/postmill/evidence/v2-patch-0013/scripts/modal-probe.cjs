// Opens "Share with client" on /posts and reports what the modal shows. usage: TREE=upstream|patched2 node modal-probe.cjs
const L=require('/home/user/remix-new-editor/docs/postmill/evidence/v2-patch-0013/scripts/lib13.cjs');
(async()=>{const b=await L.launch();const c=await L.newCtx(b,{});const p=await L.newPage(c);const st=[];p.on('response',async r=>{if(/\/calendar-share/.test(r.url()))st.push(r.status()+' '+r.request().method()+' bodyBytes='+(await r.body()).length)});
await p.goto(L.BASE+'/posts');await L.settle(p,1800);await p.getByRole('button',{name:'Share with client'}).first().click();await p.waitForTimeout(2500);
const t=await p.evaluate(()=>document.body.innerText);console.log(JSON.stringify({tree:L.TREE,api:st,unavailableText:/Client sharing is unavailable/.test(t),enableButton:await p.getByRole('button',{name:'Enable client link'}).count(),clientLink:await p.getByLabel('Client link').count()}));await b.close()})();
