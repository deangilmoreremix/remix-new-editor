import { describe, expect, it } from 'vitest'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// Tests run from the repository root; the tracker script lives in scripts/ and the modal folder differs between the two repos.
const { findTestBody } = (await import(pathToFileURL(path.join(process.cwd(), 'scripts/completion-tracker.mjs')).href)) as {
  findTestBody: (file: string, title: string) => string | null
}
const here = (p: string) => path.join(__dirname, p)
const merge = here('profileMerge.test.ts')

describe('completion tracker test lookup', () => {
  it('finds a real test by its title and returns its body', () => {
    const body = findTestBody(merge, 'never mixes two different websites')
    expect(body).toContain('combineSameSite')
    expect(body).toContain('expect(')
  })
  it('finds a python test by function name', () => {
    const body = findTestBody(path.join(process.cwd(), 'services/scrapling-worker/tests/test_website_discovery.py'), 'test_one_page_under_many_addresses_has_one_name')
    expect(body).toContain('canonical_page_url')
    expect(body).toContain('assert')
  })
  it('returns nothing for a title that is not in the file, however many of its words appear elsewhere', () => {
    expect(findTestBody(merge, 'never mixes websites')).toBeNull()
    expect(findTestBody(merge, 'a test that does not exist')).toBeNull()
    expect(findTestBody(here('no-such-file.test.ts'), 'x')).toBeNull()
  })
  it('keeps one test body from running into the next test', () => {
    const body = findTestBody(merge, 'never mixes two different websites') ?? ''
    expect(body).not.toContain('uses the new profile when nothing was held')
  })
})
