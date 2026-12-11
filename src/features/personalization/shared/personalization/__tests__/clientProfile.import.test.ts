// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { importClients, loadClients } from '../clientProfile'
import type { ClientProfile } from '../types'

const c = (id: unknown, updatedAt: string, name = 'x') => ({ id, updatedAt, name, createdAt: updatedAt } as unknown as ClientProfile)

describe('importClients', () => {
  beforeEach(() => localStorage.clear())
  it('skips entries without a usable id instead of storing them under "undefined"', () => {
    importClients([c('a', '2026-01-01'), c(undefined, '2026-01-02'), c('', '2026-01-03'), c(7, '2026-01-04')])
    expect(loadClients().map((x) => x.id)).toEqual(['a'])
  })
  it('keeps the newer of two entries with the same id, whichever comes first', () => {
    importClients([c('a', '2026-02-01', 'newer'), c('a', '2026-01-01', 'older')])
    expect(loadClients()[0].name).toBe('newer')
    localStorage.clear()
    importClients([c('a', '2026-01-01', 'older'), c('a', '2026-02-01', 'newer')])
    expect(loadClients()[0].name).toBe('newer')
  })
})
