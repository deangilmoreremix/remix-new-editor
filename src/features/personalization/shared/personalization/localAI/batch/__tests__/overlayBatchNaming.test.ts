import { describe, expect, it } from 'vitest'
import { batchFileNames, resolveNamePattern, safeFileStem } from '../overlayBatchNaming'

const rec = (id: string, businessName: string) => ({ id, label: businessName || id, profile: { variables: { businessName } } as never })

describe('batch overlay file names', () => {
  it('makes a safe stem and keeps letters of any script', () => {
    expect(safeFileStem('Smith & Sons: Plumbing/Heating?')).toBe('Smith-Sons-Plumbing-Heating')
    expect(safeFileStem('سباكة النور')).toBe('سباكة-النور')
    expect(safeFileStem('///')).toBe('video')
    expect(safeFileStem('x'.repeat(200)).length).toBeLessThanOrEqual(80)
  })
  it('resolves tokens per recipient and drops unknown tokens', () => {
    expect(resolveNamePattern('{{business_name}}-promo-{{n}}{{nope}}', rec('a', 'Acme'), 3)).toBe('Acme-promo-3')
    expect(resolveNamePattern('', rec('a', 'Acme'), 1)).toBe('Acme')
  })
  it('never lets two recipients share a file name', () => {
    expect(batchFileNames('{{business_name}}', [rec('1', 'Acme'), rec('2', 'ACME'), rec('3', 'Zed')], ['mp4', 'mp4', 'webm'])).toEqual(['Acme.mp4', 'ACME-2.mp4', 'Zed.webm'])
  })
})

describe('batch overlay file names with non-ASCII business names (Chromium saves a non-ASCII a.download name as "download")', () => {
  const ascii = /^[\x20-\x7e]+$/
  it('accents fold to their base letters', () => {
    expect(batchFileNames('{{business_name}}', [rec('1', 'Café Münchën')], ['mp4'])).toEqual(['Cafe-Munchen.mp4'])
    expect(batchFileNames('{{business_name}}', [rec('1', 'Straße Ærø Łódź')], ['mp4'])).toEqual(['Strasse-Aero-Lodz.mp4'])
  })
  it('Arabic, CJK and Cyrillic names keep a readable ASCII form plus a short hash, and different names get different files', () => {
    const names = batchFileNames('{{business_name}}', [rec('1', 'مطعم الأصالة'), rec('2', '北京烤鸭店'), rec('3', 'Кофейня'), rec('4', 'Café 北京')], ['mp4', 'mp4', 'webm', 'mp4'])
    for (const n of names) expect(n).toMatch(ascii)
    expect(new Set(names).size).toBe(4)
    expect(names[0]).toMatch(/^video-[0-9a-z]{6}\.mp4$/)
    expect(names[3]).toMatch(/^Cafe-[0-9a-z]{6}\.mp4$/)
    expect(names[2]).toMatch(/\.webm$/)
  })
  it('the same non-ASCII name twice still gets two files, and the hash is stable', () => {
    const a = batchFileNames('{{business_name}}', [rec('1', '北京烤鸭店'), rec('2', '北京烤鸭店')], ['mp4', 'mp4'])
    expect(a[0]).not.toBe(a[1])
    expect(a[1]).toBe(a[0].replace('.mp4', '-2.mp4'))
    expect(batchFileNames('{{business_name}}', [rec('9', '北京烤鸭店')], ['mp4'])[0]).toBe(a[0])
  })
  it('a pattern around a non-ASCII name stays ASCII and keeps the ASCII words', () => {
    expect(batchFileNames('{{business_name}}-promo', [rec('1', 'مطعم')], ['mp4'])[0]).toMatch(/^video-promo-[0-9a-z]{6}\.mp4$|^promo-[0-9a-z]{6}\.mp4$/)
  })
  it('a suffixed name never takes a name that is in the batch', () => {
    expect(batchFileNames('{{business_name}}', [rec('1', 'Acme'), rec('2', 'Acme'), rec('3', 'Acme-2')], ['mp4', 'mp4', 'mp4'])).toEqual(['Acme.mp4', 'Acme-3.mp4', 'Acme-2.mp4'])
  })
})
