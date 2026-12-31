// SCR-002: the owner facts the app offers from what the REAL Scrapling extractor read off four local pages with different layouts
// (JSON-LD @graph, founder nested in the business, schema.org microdata, nobody named). Input: docs/evidence/smart-speech/gap2/owner-shapes/extracted.json,
// written by scripts/speech-live/scrapling/ownerShapes.mjs.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { factsFromProfile } from '../scraplingFacts'

const extracted = JSON.parse(fs.readFileSync('docs/evidence/smart-speech/gap2/owner-shapes/extracted.json', 'utf8'))
const owners = (id: string) => factsFromProfile(extracted[id]).filter((f) => f.kind === 'owner')

describe('owner information from different page layouts', () => {
  it('JSON-LD @graph: the owner is offered, the dispatcher is not', () => {
    expect(owners('graph').map((f) => [f.name, f.text])).toEqual([['Dana Ortiz', 'Owner']])
  })
  it('founder nested in the business: offered; an employee is not', () => {
    expect(owners('nested').map((f) => [f.name, f.text])).toEqual([['Hannah Weiss', 'Founder and head baker']])
  })
  it('microdata: the owner is offered with its method, the groomer is not', () => {
    expect(owners('microdata').map((f) => [f.name, f.text, f.method])).toEqual([['Priya Raman', 'Owner and head groomer', 'microdata']])
  })
  it('nobody named with a role: no owner is invented', () => {
    expect(extracted.none.people).toEqual([])
    expect(owners('none')).toEqual([])
  })
})
