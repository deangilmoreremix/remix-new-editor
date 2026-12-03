// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ translate: vi.fn(), instances: 0 }))
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ({ clientForm: { name: 'Ada Lovelace', businessName: 'Analytical Engines' } }) }))
vi.mock('../../localAI/translation/LocalTranslationEngine', async () => {
  const real = await vi.importActual<typeof import('../../localAI/translation/LocalTranslationEngine')>('../../localAI/translation/LocalTranslationEngine')
  return { ...real, LocalTranslationEngine: class { constructor() { h.instances++ } translate(...a: unknown[]) { return h.translate(...a) } } }
})
import { TranslatePanel } from '../TranslatePanel'
import { TranslationError, findPair } from '../../localAI/translation/LocalTranslationEngine'

beforeEach(() => { h.instances = 0; h.translate.mockReset() })
afterEach(cleanup)
const open = () => { render(<TranslatePanel />); fireEvent.click(screen.getByTestId('translate-toggle')) }

describe('TranslatePanel', () => {
  it('is collapsed, creates no engine and downloads nothing until Translate is pressed', () => {
    render(<TranslatePanel />)
    expect(screen.queryByTestId('translate-src')).toBeNull()
    fireEvent.click(screen.getByTestId('translate-toggle'))
    expect(h.instances).toBe(0)
    expect(h.translate).not.toHaveBeenCalled()
  })

  it('offers only verified languages and keeps the target valid when the source changes', () => {
    open()
    expect([...(screen.getByTestId('translate-from') as HTMLSelectElement).options].map((o) => o.value).sort()).toEqual(['de', 'en', 'es', 'fr'])
    expect([...(screen.getByTestId('translate-to') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['es', 'fr', 'de'])
    fireEvent.change(screen.getByTestId('translate-from'), { target: { value: 'fr' } })
    expect([...(screen.getByTestId('translate-to') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['en'])
    expect((screen.getByTestId('translate-to') as HTMLSelectElement).value).toBe('en')
  })

  it('translates with this business as the profile and shows an editable result', async () => {
    h.translate.mockResolvedValue({ text: 'Hola Ada, hice esto para Analytical Engines.', ok: true, lost: [], pair: findPair('en', 'es') })
    open()
    fireEvent.click(screen.getByTestId('translate-run'))
    await waitFor(() => expect((screen.getByTestId('translate-out') as HTMLTextAreaElement).value).toBe('Hola Ada, hice esto para Analytical Engines.'))
    const req = h.translate.mock.calls[0][0]
    expect(req).toMatchObject({ from: 'en', to: 'es' })
    expect(req.profile.variables).toMatchObject({ firstName: 'Ada', businessName: 'Analytical Engines' })
    fireEvent.change(screen.getByTestId('translate-out'), { target: { value: 'Hola Ada.' } })
    expect((screen.getByTestId('translate-out') as HTMLTextAreaElement).value).toBe('Hola Ada.')
    expect(screen.queryByTestId('translate-lost')).toBeNull()
  })

  it('warns, naming what was lost, instead of presenting a damaged translation as good', async () => {
    h.translate.mockResolvedValue({ text: 'Hola.', ok: false, lost: ['firstName (sent 1, got 0)'], pair: findPair('en', 'es') })
    open(); fireEvent.click(screen.getByTestId('translate-run'))
    await waitFor(() => expect(screen.getByTestId('translate-lost').textContent).toMatch(/firstName/))
  })

  it('shows the attribution the German licence needs, and clear errors for missing values or a declined download', async () => {
    h.translate.mockResolvedValue({ text: 'Hallo.', ok: true, lost: [], pair: findPair('en', 'de'), attribution: 'Translation: Helsinki-NLP OPUS-MT en-de (CC BY 4.0)' })
    open(); fireEvent.change(screen.getByTestId('translate-to'), { target: { value: 'de' } }); fireEvent.click(screen.getByTestId('translate-run'))
    await waitFor(() => expect(screen.getByTestId('translate-attribution').textContent).toMatch(/CC BY 4.0/))
    h.translate.mockRejectedValueOnce(new TranslationError('missing-variables', 'Fill in location before translating.', ['location']))
    fireEvent.click(screen.getByTestId('translate-run'))
    await waitFor(() => expect(screen.getByTestId('translate-error').textContent).toMatch(/Fill in location/))
    h.translate.mockRejectedValueOnce(new TranslationError('declined', 'The English to German model (110 MB) was not downloaded.'))
    fireEvent.click(screen.getByTestId('translate-run'))
    await waitFor(() => expect(screen.getByTestId('translate-error').textContent).toMatch(/not downloaded/))
  })
})
