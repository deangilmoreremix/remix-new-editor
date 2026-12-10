import { describe, expect, it } from 'vitest'
import { assetLabel, assetSourceLine } from '../assetSource'

describe('assetSource', () => {
  it('names the page and method an asset came from', () => {
    expect(assetSourceLine({ sourcePage: 'https://www.acme.example/products/faucet', extractionMethod: 'json-ld_product' })).toBe('Found on acme.example/products/faucet · json ld product')
    expect(assetSourceLine({ sourcePage: 'https://acme.example/' })).toBe('Found on acme.example')
  })
  it('falls back to the image host, and to an empty string when nothing is known', () => {
    expect(assetSourceLine({ sourceUrl: 'https://cdn.acme.example/a.jpg' })).toBe('Found on cdn.acme.example')
    expect(assetSourceLine({})).toBe('')
    expect(assetSourceLine({ sourcePage: 'not a url' })).toBe('')
  })
  it('only shows a label the website supplied', () => {
    expect(assetLabel({ relatedName: '  Brass   Faucet ' })).toBe('Brass Faucet')
    expect(assetLabel({})).toBe('')
  })
})
