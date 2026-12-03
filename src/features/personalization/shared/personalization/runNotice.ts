// [remix] Notifications for a personalization run (Simple and Advanced Mode).
//
// A run is one of four flows: `generate` (AI image/video), `final` (the branded in-browser render), `branding` (retry of the
// branding step) and `recast` (full-body recast, which keeps running after the modal closes). The modal already shows its own inline progress, so while it is OPEN the event is only recorded (and shown
// as a desktop alert if the tab is in the background); when the modal has been closed it is also shown as a toast.
//
// Only real jobs are reported: early "missing asset" guards, prompt-only runs and cancelled renders say nothing.
// No prompt text or business details go into a notification (push text can appear on a lock screen).
import { notify as busNotify } from '../../../../lib/notifications/index.js'

type Notify = (event: Record<string, unknown>) => unknown
export type RunFlow = 'generate' | 'final' | 'branding' | 'recast' | 'assets'
export type RunMode = 'simple' | 'advanced' | string

const FLOW_LABEL: Record<RunFlow, string> = { generate: 'Personalized', final: 'Branded video', branding: 'Branding', recast: 'Recast', assets: 'Assets' }
const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

export function personalizationRunNotice(opts: { flow: RunFlow; viewMode?: RunMode; runId: string; isModalOpen: () => boolean; notify?: Notify }) {
  const notify = opts.notify ?? (busNotify as unknown as Notify)
  const advanced = opts.viewMode === 'advanced'
  const key = `personalize:${opts.flow}:${opts.runId}`
  const base = () => ({ category: 'personalization', url: '/personalizer', route: undefined as string | undefined, awayOnly: opts.isModalOpen(), resourceType: 'personalization_run', resourceId: opts.runId, metrics: { flow: opts.flow, viewMode: advanced ? 'advanced' : 'simple' } })
  const safe = (fn: () => unknown) => { try { fn() } catch { /* a notification problem never reaches the modal */ } }
  return {
    key,
    /** The "Make video ready" batch: one record for the whole batch. */
    batch(out: { count: number; failed: number }) {
      safe(() => {
        const ok = Math.max(0, out.count - out.failed)
        notify({ ...base(), type: 'personalize.assets.completed', title: out.failed ? 'Assets finished with errors' : 'Assets are video ready',
          message: `${ok} of ${out.count} asset${out.count === 1 ? ' is' : 's are'} video ready${out.failed ? `; ${out.failed} failed` : ''}.`, priority: out.failed ? 'high' : 'normal', dedupe: key })
      })
    },
    complete(out: { kind?: 'image' | 'video' | 'prompt' | string; downloaded?: boolean } = {}) {
      safe(() => {
        if (out.kind === 'prompt') return // a prompt-only result is not a job worth a notification
        const what = out.kind === 'image' ? 'image' : 'video'
        const title = opts.flow === 'branding' ? 'Branding updated' : `${FLOW_LABEL[opts.flow]} ${what} ready`
        const message = out.downloaded
          ? `Your ${what} finished and was downloaded.`
          : advanced ? `Your ${what} finished. Open Personalizer to review and publish it.` : `Your ${what} is ready.`
        notify({ ...base(), type: `personalize.${opts.flow}.completed`, title, message, dedupe: key })
      })
    },
    fail(error: unknown, stage?: string) {
      safe(() => {
        const detail = clip((error as { message?: string })?.message ?? error, 140) || 'It did not finish.'
        notify({ ...base(), type: `personalize.${opts.flow}.failed`, title: `${FLOW_LABEL[opts.flow]} ${opts.flow === 'branding' ? 'failed' : 'did not finish'}`,
          message: advanced && stage ? `${stage}: ${detail}` : detail, priority: 'high', dedupe: `${key}:failed` })
      })
    },
  }
}
