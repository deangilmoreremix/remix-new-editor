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
