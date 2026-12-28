import { beforeEach, describe, expect, it } from 'vitest'
import { MAX_RECENT, getFavorites, getRecent, noteRecent, toggleFavorite } from '../shortlist'

describe('template shortlist', () => {
  beforeEach(() => localStorage.clear())
  it('stars and un-stars, newest first', () => {
    expect(toggleFavorite('a')).toEqual(['a'])
    expect(toggleFavorite('b')).toEqual(['b', 'a'])
    expect(toggleFavorite('a')).toEqual(['b'])
    expect(getFavorites()).toEqual(['b'])
  })
  it('keeps the last few used, once each', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'a']) noteRecent(id)
    const r = getRecent()
    expect(r).toHaveLength(MAX_RECENT)
    expect(r[0]).toBe('a')
    expect(new Set(r).size).toBe(r.length)
  })
  it('ignores damaged storage', () => {
    localStorage.setItem('smartvideo-thumbnail-favorites-v1', '{"not":"a list"}')
    expect(getFavorites()).toEqual([])
    localStorage.setItem('smartvideo-thumbnail-recent-v1', JSON.stringify(['ok', 5, '<script>', 'x'.repeat(200)]))
    expect(getRecent()).toEqual(['ok'])
  })
})
