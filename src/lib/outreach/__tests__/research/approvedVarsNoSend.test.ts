import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// No-auto-send guard for the approved-variable modules (ported from OHB's noautosend guard, limited to the files RNE has): they may only produce text,
// they must never import or call anything that sends or fetches.
const SRC = resolve(__dirname, '../../..') // src/lib
const FILES = ['outreach/research/approvedVars.js', 'outreach/review/trail.js', 'landingPages/enhance/calendarHosts.js']
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
const FORBIDDEN: [string, RegExp][] = [
  ['fetch call', /\bfetch\s*\(/], ['XMLHttpRequest', /XMLHttpRequest/], ['sendBeacon', /sendBeacon/], ['WebSocket', /WebSocket/], ['EventSource', /EventSource/],
  ['send call', /\b(send|sendMail|sendEmail|sendMessage|sendNow|autoSend|smtp)\s*\(/i], ['window.open', /window\.open\s*\(/], ['form submit', /\.submit\s*\(/],
]
const FORBIDDEN_IMPORTS = /from\s+['"][^'"]*(client|email|api|server|send|mail|netlify|supabase|aiWriter|muapi)[^'"]*['"]/i

describe('approved variables never send or fetch', () => {
  it.each(FILES)('%s', (file) => {
    const code = strip(readFileSync(resolve(SRC, file), 'utf8'))
    for (const [name, re] of FORBIDDEN) expect(code, `${file}: ${name}`).not.toMatch(re)
    expect(code, `${file}: imports`).not.toMatch(FORBIDDEN_IMPORTS)
  })
  it('the guard really catches a sender (self-test)', () => {
    expect(strip("await fetch('/x')")).toMatch(FORBIDDEN[0][1])
  })
})
