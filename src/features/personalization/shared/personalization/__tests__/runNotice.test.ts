import { describe, it, expect } from 'vitest'
import { personalizationRunNotice } from '../runNotice'

function mk(over: Partial<Parameters<typeof personalizationRunNotice>[0]> = {}) {
  const sent: Array<Record<string, any>> = []
  const n = personalizationRunNotice({ flow: 'generate', viewMode: 'simple', runId: 'src1:abc', isModalOpen: () => true, notify: (e) => { sent.push(e) }, ...over })
  return { n, sent }
}

describe('personalization run notices', () => {
  it('a finished video: one plain message in Simple Mode, recorded under the run key, linking to the Personalizer', () => {
    const { n, sent } = mk()
    n.complete({ kind: 'video' })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ type: 'personalize.generate.completed', category: 'personalization', title: 'Personalized video ready', message: 'Your video is ready.', url: '/personalizer', dedupe: 'personalize:generate:src1:abc', resourceId: 'src1:abc' })
    expect(sent[0].metrics).toEqual({ flow: 'generate', viewMode: 'simple' })
  })

  it('Advanced Mode adds the next step and names the stage that failed; Simple Mode stays free of jargon', () => {
    const a = mk({ viewMode: 'advanced' })
    a.n.complete({ kind: 'image' }); a.n.fail(new Error('Provider timed out'), 'Generation')
    expect(a.sent[0]).toMatchObject({ title: 'Personalized image ready', message: 'Your image finished. Open Personalizer to review and publish it.' })
    expect(a.sent[1]).toMatchObject({ type: 'personalize.generate.failed', priority: 'high', message: 'Generation: It did not finish.', dedupe: 'personalize:generate:src1:abc:failed' })
    const s = mk(); s.n.fail(new Error('Provider timed out'), 'Generation')
    expect(s.sent[0].message).toBe('It did not finish.')
  })

  it('is only shown as a toast when the modal is closed (the modal has its own progress), and always recorded', () => {
    const open = mk({ isModalOpen: () => true }); open.n.complete({ kind: 'video' })
    expect(open.sent[0].awayOnly).toBe(true)
    let isOpen = true
    const m = mk({ isModalOpen: () => isOpen }); isOpen = false; m.n.complete({ kind: 'video' })
    expect(m.sent[0].awayOnly).toBe(false)
  })

  it('a prompt-only result is not a job: nothing is sent', () => {
    const { n, sent } = mk(); n.complete({ kind: 'prompt' })
    expect(sent).toHaveLength(0)
  })

  it('the branded render says it was downloaded; the branding retry has its own wording', () => {
    const f = mk({ flow: 'final' }); f.n.complete({ kind: 'video', downloaded: true }); f.n.fail('Render stopped', 'Render')
    expect(f.sent[0]).toMatchObject({ type: 'personalize.final.completed', message: 'Your video finished and was downloaded.' })
    expect(f.sent[1]).toMatchObject({ title: 'Branded video did not finish', message: 'It did not finish.' })
    const b = mk({ flow: 'branding' }); b.n.complete({ kind: 'video' }); b.n.fail(new Error('x'))
    expect(b.sent[0].title).toBe('Branding updated'); expect(b.sent[1].title).toBe('Branding failed')
  })

  it('the recast and the assets batch use their own keys and wording', () => {
    const r = mk({ flow: 'recast', runId: 'recast_1' }); r.n.complete({ kind: 'video' })
    expect(r.sent[0]).toMatchObject({ type: 'personalize.recast.completed', title: 'Recast video ready', dedupe: 'personalize:recast:recast_1' })
    const a = mk({ flow: 'assets', runId: 'batch:z' }); a.n.batch({ count: 3, failed: 0 }); a.n.batch({ count: 3, failed: 1 }); a.n.batch({ count: 1, failed: 0 })
    expect(a.sent[0]).toMatchObject({ title: 'Assets are video ready', message: '3 of 3 assets are video ready.', priority: 'normal' })
    expect(a.sent[1]).toMatchObject({ title: 'Assets finished with errors', message: '2 of 3 assets are video ready; 1 failed.', priority: 'high' })
    expect(a.sent[2].message).toBe('1 of 1 asset is video ready.')
  })

  it('clips long errors and never throws, even if the notifier or the modal check throws', () => {
    const { n, sent } = mk(); n.fail(new Error('x'.repeat(400)))
    expect((sent[0].message as string).length).toBeLessThanOrEqual(140)
    const t = personalizationRunNotice({ flow: 'generate', runId: 'r', isModalOpen: () => { throw new Error('boom') }, notify: () => { throw new Error('boom') } })
    expect(() => { t.complete({ kind: 'video' }); t.fail('x'); t.batch({ count: 1, failed: 0 }) }).not.toThrow()
  })

  it('a batch that finishes after the modal closed is judged by the modal state at that moment, not at the start', () => {
    let open = true
    const { n, sent } = mk({ flow: 'assets', isModalOpen: () => open })
    open = false
    n.batch({ count: 2, failed: 0 })
    expect(sent[0]).toMatchObject({ type: 'personalize.assets.completed', awayOnly: false })
  })

  it('never forwards error text, so a website address in it cannot reach an alert', () => {
    const { n, sent } = mk({ viewMode: 'advanced' }); n.fail(new Error('Could not open prospect.py/about'), 'Generation')
    expect(JSON.stringify(sent[0])).not.toMatch(/prospect|Could not open/)
  })
})
