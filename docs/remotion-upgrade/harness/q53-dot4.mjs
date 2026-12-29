import { domBox, canvasBox, close } from './q38-dash.mjs'
const show = (p, nm) => { console.log(nm); for (let y = 0; y < 6; y++) { let s = ''; for (let x = 60; x < 68; x++) s += String(p.data[((y + 10) * p.width + x + 10) * 4 + 1]).padStart(4); console.log(s) } }
const dom = await domBox({ w: 300, h: 200, r: 14, bw: 5, style: 'dotted', color: '#000' }); show(dom, 'DOM')
for (const cx of [64.05, 64.1]) { show(await canvasBox({ w: 100, h: 40 }, `(ctx)=>{ctx.lineWidth=5;ctx.lineCap='round';ctx.strokeStyle='#000';ctx.setLineDash([0,30]);ctx.beginPath();ctx.moveTo(${cx},2);ctx.lineTo(${cx + 30},2);ctx.stroke()}`), 'stroke y=2 cx ' + cx) }
// dot drawn with centre at y=2 but on a path whose y is offset to 1.99 / 2.01
for (const cy of [1.9, 2.1]) show(await canvasBox({ w: 100, h: 40 }, `(ctx)=>{ctx.lineWidth=5;ctx.lineCap='round';ctx.strokeStyle='#000';ctx.setLineDash([0,30]);ctx.beginPath();ctx.moveTo(64.1,${cy});ctx.lineTo(94.1,${cy});ctx.stroke()}`), 'cy ' + cy)
await close()
