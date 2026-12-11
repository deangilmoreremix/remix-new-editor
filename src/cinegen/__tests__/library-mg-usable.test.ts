import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { gateTemplate } from '../lib/occ/mg-templates'
import LIBRARY from '../../data/libraryDesigns.json'

const root = process.cwd()
const readJson = (rel: string) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'))

describe('library motion graphics', () => {
  it('every motion graphic the landing page and Step 4 offer passes the animation code gate, so Add never silently does nothing', () => {
    const repaired = readJson('public/occ-templates/repaired.json') as Record<string, string>
    const codeById = new Map<string, string>()
    for (const pack of ['social-shorts', 'koubo-scenes', 'openchatcut']) {
      for (const t of readJson(`public/occ-templates/${pack}-templates.json`) as Array<{ id: string; code?: string }>) {
        codeById.set(`mg:${t.id}`, repaired[t.id] ?? String(t.code ?? ''))
      }
    }
    const rejected = (LIBRARY as Array<{ id: string; name: string }>)
      .filter((i) => i.id.startsWith('mg:'))
      .filter((i) => !gateTemplate(codeById.get(i.id) ?? '').ok)
      .map((i) => `${i.id} (${i.name})`)
    expect(rejected).toEqual([])
  })
})
