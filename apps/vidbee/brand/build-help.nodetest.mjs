// Run: node --test apps/vidbee/brand/build-help.nodetest.mjs
// The Help site must build, every page must be reachable from the menu, every internal link must land on a built page,
// and nothing may send people to upstream's website or tracker.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { buildHelp } from './build-help.mjs'
import { brand, renameText } from './rebrand.mjs'

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'svd-help-'))
const urls = buildHelp(out)
const BASE = brand.help.path + '/'
const file = (url) => path.join(out, url.slice(BASE.length), 'index.html')
const page = (url) => fs.readFileSync(file(url), 'utf8')

test('builds every page with a title and the brand name', () => {
  assert.ok(urls.length >= 10)
  for (const url of urls) {
    const html = page(url)
    assert.match(html, /<title>[^<]+<\/title>/)
    assert.ok(html.includes(brand.name))
    assert.ok(html.includes(`href="${url}"`), `${url} is in the menu`)
  }
})

test('internal links resolve to built pages', () => {
  for (const url of urls) {
    for (const [, href] of page(url).matchAll(/<main>[\s\S]*?<\/main>/g).flatMap((m) => [...m[0].matchAll(/href="([^"#]+)"/g)])) {
      if (/^(https?:|mailto:)/.test(href)) continue
      const target = new URL(href, `https://x${url}`).pathname
      assert.ok(fs.existsSync(file(target)), `${url} links to missing ${href}`)
    }
  }
})

test('no page links to upstream or its tracker', () => {
  for (const url of urls) {
    const html = page(url)
    assert.doesNotMatch(html, /vidbee\.org/i, url)
    assert.doesNotMatch(html, /github\.com\/nexmoe/i, url)
  }
})

test('every vidbee.org docs/tools link the app builds maps to a built page', () => {
  for (const slug of ['download', 'transcribe', 'ai-prompts', 'rss', 'formats', 'cookies', 'faq']) {
    assert.equal(renameText(`https://vidbee.org/docs/${slug}/`), `${BASE}${slug}/`)
    assert.ok(urls.includes(`${BASE}${slug}/`))
  }
  for (const slug of ['tools', 'supported-sites']) assert.ok(urls.includes(`${BASE}${slug}/`))
  assert.equal(renameText('https://vidbee.org/tools/'), `${BASE}tools/`)
  assert.equal(renameText('https://vidbee.org/supported-sites/'), `${BASE}supported-sites/`)
  assert.equal(renameText("'team@vidbee.org'"), `'${brand.supportEmail}'`)
})
