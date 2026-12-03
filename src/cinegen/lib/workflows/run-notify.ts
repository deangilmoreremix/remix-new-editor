// [remix] Notifications for a workflow run started from one node ("run this node and everything it needs").
//
// The run never rejects when a node fails: executeModelNode catches the error and records `status: 'error'` on the node. So the
// only reliable outcome is the target node's LAST recorded result, which this watches by wrapping setNodeResult. One event is
// raised per run, never per node and never per progress tick:
//   - finished   -> recorded only when the run took a while (5 s or more); a quick run is already visible on the node card
//   - failed     -> always recorded (high priority)
// Both are shown as a toast/desktop alert only when the person is not on the timeline (awayOnly).
import { notify as busNotify } from '../../../lib/notifications/index.js';
import type { WorkflowDispatch } from './execute';

type Notify = (event: Record<string, unknown>) => unknown;
export const SLOW_RUN_MS = 5000;

const clip = (s: unknown, n: number) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function trackWorkflowRun(
  dispatch: WorkflowDispatch,
  target: { id: string; label?: string },
  opts: { notify?: Notify; now?: () => number } = {},
) {
  const notify = opts.notify ?? (busNotify as unknown as Notify);
  const now = opts.now ?? (() => Date.now());
  const startedAt = now();
  let last: { status?: string; error?: string } | null = null;

  // Object.create keeps every other member (including getters like projectId) exactly as the original provides it.
  const wrapped = Object.create(dispatch) as WorkflowDispatch;
  wrapped.setNodeResult = (nodeId, result) => {
    if (nodeId === target.id && result && typeof result === 'object') {
      const r = result as { status?: string; error?: string };
      if (r.status === 'complete' || r.status === 'error') last = { status: r.status, error: r.error };
      else if (r.status === 'running') last = null; // a new attempt supersedes an earlier outcome
    }
    return dispatch.setNodeResult(nodeId, result);
  };

  const key = `cinegen.run:${dispatch.projectId ?? 'p'}:${target.id}:${startedAt.toString(36)}`;
  const name = clip(target.label, 60) || 'Workflow';
  const url = dispatch.projectId ? `/timeline?project=${encodeURIComponent(dispatch.projectId)}&storage=db` : '/timeline';
  const base = { category: 'workflows', route: '/timeline', url, resourceType: 'workflow_node', resourceId: target.id, awayOnly: true };
  const safe = (fn: () => unknown) => { try { fn(); } catch { /* a notification problem never reaches the workflow */ } };

  return {
    dispatch: wrapped,
    /** Call once when the run has settled. `thrown` is set when runNodes itself rejected. */
    finish(thrown?: unknown) {
      safe(() => {
        const failed = thrown !== undefined || last?.status === 'error';
        if (failed) {
          const msg = thrown !== undefined ? (thrown as { message?: string })?.message ?? thrown : last?.error;
          notify({ ...base, type: 'workflow.run.failed', title: `${name} failed`, message: clip(msg, 140) || 'A step in this workflow did not finish.', priority: 'high', dedupe: `${key}:failed` });
        } else if (last?.status === 'complete' && now() - startedAt >= SLOW_RUN_MS) {
          notify({ ...base, type: 'workflow.run.completed', title: `${name} finished`, message: 'The workflow step is ready.', dedupe: key });
        }
      });
    },
  };
}
