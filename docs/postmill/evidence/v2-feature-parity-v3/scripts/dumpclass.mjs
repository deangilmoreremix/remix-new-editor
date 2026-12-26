import * as m from '/tmp/claude-0/s/590833020237/scratchpad/p3/c1/libraries/nestjs-libraries/src/smartvideo/providerClassification.ts'
console.log(Object.keys(m).join(','))
const t = m.PROVIDER_CLASSIFICATION ?? m.CLASSIFICATION ?? Object.values(m).find(v=>Array.isArray(v)&&v.length>40)
console.log(JSON.stringify(t.map(e=>({id:e.id,route:e.route,verdict:e.verdict,auth:e.auth,devApp:e.devApp,image:e.image,video:e.video,reason:e.reason}))))
