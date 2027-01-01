import { setup, edges } from './zz-sa.mjs'
const { browser, page, url } = await setup()
const w = +process.argv[2], h0 = +process.argv[3], s = +process.argv[4], top = +process.argv[5]
const out = []
for (let k = 0; k < 64; k += 1) {
  const left = 100 + k / 64
  const css = `position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h0}px;border-radius:14px;overflow:hidden;transform:scale(${s});transform-origin:${w/2}px ${h0/2}px;background:url(${url}) center/cover no-repeat;`
  const e = await edges(page, css, left, top, w, h0, s)
  const q = (e) => e[0] < .05 ? '-' : (e[1] / e[0] < .7 ? 'S' : '.')
  out.push(q(e.L) + q(e.R) + q(e.T) + q(e.B))
}
console.log(out.join(' '))
await browser.close()
