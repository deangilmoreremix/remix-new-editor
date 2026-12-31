import { setup, edges } from './zz-sa.mjs'
const { browser, page, url } = await setup()
const left = +process.argv[2], top = +process.argv[3], s = +process.argv[4], h0 = +process.argv[5]
const out = []
for (let k = 0; k <= 64; k += 2) {
  const w = 294 + k / 64
  const css = `position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h0}px;border-radius:14px;overflow:hidden;transform:scale(${s});transform-origin:${w/2}px ${h0/2}px;background:url(${url}) center/cover no-repeat;`
  const e = await edges(page, css, left, top, w, h0, s)
  const ratioL = e.L[1] / e.L[0], ratioR = e.R[1] / e.R[0]
  out.push(`${k}/64: L${ratioL.toFixed(2)} R${ratioR.toFixed(2)} (true ${e.L[0].toFixed(2)})`)
}
console.log(out.join('\n'))
await browser.close()
