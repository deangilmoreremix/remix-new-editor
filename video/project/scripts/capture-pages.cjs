const { chromium } = require('playwright'); const fs=require('fs');
const OUT='/home/user/remix-new-editor/video/project/public/textures/live/';
const layout={pageW:1920};
async function prep(p,route){ await p.goto('https://smartvid.app/#/'+route,{waitUntil:'load',timeout:90000}); const sk=p.getByText('Skip for now'); await sk.first().waitFor({timeout:15000}).catch(()=>{}); if(await sk.count()) await sk.first().click().catch(()=>{}); await p.waitForTimeout(7000); await p.evaluate(()=>document.fonts.ready); }
(async()=>{
 const b=await chromium.launch();
 // --- pass 1: measure scroll height + element rects at viewport 1920x1080
 const ctx1=await b.newContext({viewport:{width:1920,height:1080},colorScheme:'dark'}); const p1=await ctx1.newPage();
 for(const [name,route] of [['templates','templates'],['apps','apps']]){
   await prep(p1,route);
   const h=await p1.evaluate(()=>{ let m=document.documentElement.scrollHeight; document.querySelectorAll('*').forEach(e=>{ if(e.scrollHeight>e.clientHeight+50&&e.clientHeight>500) m=Math.max(m,e.scrollHeight+ e.getBoundingClientRect().top)}); return Math.ceil(m)});
   layout[name]={pageH:Math.min(h,3200)}; console.log(name,'content height',h);
 }
 await ctx1.close();
 // --- pass 2: tall viewport so the full content renders, 2x full-page + rects
 for(const name of ['templates','apps']){
   const H=layout[name].pageH; const ctx=await b.newContext({viewport:{width:1920,height:H},deviceScaleFactor:2,colorScheme:'dark'}); const p=await ctx.newPage();
   await prep(p,name); await p.screenshot({path:`${OUT}${name}-full.png`});
   const rects=await p.evaluate(()=>{ const R=e=>{const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y+scrollY),w:Math.round(r.width),h:Math.round(r.height)}};
     const out=[]; document.querySelectorAll('a,div,article,button').forEach(e=>{ const r=e.getBoundingClientRect(); if(r.width>300&&r.width<520&&r.height>150&&r.height<330&&e.querySelector('img')&&r.top>0) out.push({...R(e),t:(e.innerText||'').trim().replace(/\n+/g,' | ').slice(0,60),cls:(e.className||'').toString().slice(0,40)}) });
     return out});
   // de-dup nested
   const uniq=[]; for(const r of rects){ if(!uniq.some(u=>Math.abs(u.x-r.x)<4&&Math.abs(u.y-r.y)<4&&Math.abs(u.w-r.w)<6)) uniq.push(r)}
   layout[name].cards=uniq.slice(0,40); console.log(name,'cards',uniq.length); uniq.slice(0,12).forEach((c,i)=>console.log(' ',i,c.x,c.y,c.w,c.h,c.t.slice(0,40)));
   await ctx.close();
 }
 fs.writeFileSync('/home/user/remix-new-editor/video/project/src/live-layout.json',JSON.stringify(layout,null,1));
 await b.close();
})();
