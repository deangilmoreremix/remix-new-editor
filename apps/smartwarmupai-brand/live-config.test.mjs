import { test } from "node:test";
import vm from "node:vm"; import fs from "node:fs"; import assert from "node:assert/strict";
const src=fs.readFileSync(new URL("./live-config.js", import.meta.url),"utf8");
const KEY="sk-test-0123456789abcdefghij";
function run({cookie="__client_uat=1700000000", session={}, local={}, search=""}){
  const calls=[]; const mk=o=>({getItem:k=>k in o?o[k]:null,setItem(k,v){o[k]=v}});
  const win={location:{search,href:"https://smartvid.app/smartwarmupai-app/"},sessionStorage:mk(session),localStorage:mk(local),
    atob:s=>Buffer.from(s,"base64").toString("binary"),fetch:async(u,i)=>{calls.push({u:String(u),h:new Headers(i?.headers)});return {}}};
  vm.runInNewContext(src,{window:win,document:{cookie},URL,Headers,Object});
  return {win,calls};
}
const enc=k=>Buffer.from("muapi_2024_"+k).toString("base64");
test("the OpenAI key is sent to the SmartWarmupAI backend only", async () => {
let r=run({session:{openai_key:enc(KEY)}}); await r.win.fetch("https://smartvid.app/smartwarmupai-api/v1/x",{headers:{a:"b"}});
assert.equal(r.calls[0].h.get("x-openai-key"),KEY); assert.equal(r.calls[0].h.get("a"),"b");
r=run({local:{openai_key:enc(KEY)}}); await r.win.fetch("/smartwarmupai-api/v1/x"); assert.equal(r.calls[0].h.get("x-openai-key"),KEY);
r=run({session:{openai_key:enc(KEY)}}); await r.win.fetch("https://example.com/v1/x"); assert.equal(r.calls[0].h.get("x-openai-key"),null,"other host");
r=run({}); await r.win.fetch("https://smartvid.app/smartwarmupai-api/v1/x"); assert.equal(r.calls[0].h.get("x-openai-key"),null,"no key");
r=run({session:{openai_key:"garbage"}}); await r.win.fetch("https://smartvid.app/smartwarmupai-api/v1/x"); assert.equal(r.calls[0].h.get("x-openai-key"),null,"bad key");
r=run({cookie:"",session:{openai_key:enc(KEY)}}); await r.win.fetch("https://smartvid.app/smartwarmupai-api/v1/x"); assert.equal(r.calls[0].h.get("x-openai-key"),null,"demo");
});
