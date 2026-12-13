// [remix] One notification per workflow run, from the target node's last result (the run never rejects on a node failure).
import { describe, it, expect, vi } from 'vitest';
const busSent: Array<Record<string, unknown>> = [];
vi.mock('../../lib/notifications/index.js', () => ({ notify: (e: Record<string, unknown>) => { busSent.push(e); return { id: 'x' }; } }));
import { trackWorkflowRun, SLOW_RUN_MS } from '../lib/workflows/run-notify';
import type { WorkflowDispatch } from '../lib/workflows/execute';
import { executeFromNode } from '../lib/workflows/execute';

function setup(projectId: string | null = 'proj-1') {
  const sent: Array<Record<string, unknown>> = [];
  const calls: Array<[string, unknown]> = [];
  let t = 1_000_000;
  const dispatch = {
    projectId: projectId ?? undefined,
    setNodeRunning: vi.fn(), setNodeResult: vi.fn((id: string, r: unknown) => { calls.push([id, r]); }), addGeneration: vi.fn(), addAsset: vi.fn(), getElements: () => [],
  } as unknown as WorkflowDispatch;
  const run = trackWorkflowRun(dispatch, { id: 'n1', label: 'Hero shot' }, { notify: (e) => { sent.push(e); }, now: () => t });
  return { run, sent, calls, dispatch, tick: (ms: number) => { t += ms; } };
}

describe('workflow run notifications', () => {
  it('passes every call through to the real dispatch unchanged, and keeps its other members', () => {
    const { run, calls, dispatch } = setup();
    run.dispatch.setNodeResult('n1', { status: 'running' } as never); run.dispatch.setNodeResult('other', { status: 'complete', url: 'u' } as never);
    expect(calls).toEqual([['n1', { status: 'running' }], ['other', { status: 'complete', url: 'u' }]]);
    expect(run.dispatch.projectId).toBe('proj-1'); expect(run.dispatch.getElements()).toEqual([]);
    run.dispatch.setNodeRunning('n1', true); expect(dispatch.setNodeRunning).toHaveBeenCalledWith('n1', true);
  });
  it('a slow finished run is reported once, linking to the project', () => {
    const { run, sent, tick } = setup();
    run.dispatch.setNodeResult('n1', { status: 'running' } as never); tick(SLOW_RUN_MS + 1);
    run.dispatch.setNodeResult('n1', { status: 'complete', url: 'https://cdn/x.mp4' } as never);
    run.finish();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: 'workflow.run.completed', category: 'workflows', title: 'Hero shot finished', url: '/timeline?project=proj-1&storage=db', route: '/timeline', awayOnly: true, resourceId: 'n1' });
    expect(JSON.stringify(sent)).not.toContain('cdn');
  });
  it('a quick successful run is not recorded (the node card already shows it)', () => {
    const { run, sent, tick } = setup(); tick(1200);
    run.dispatch.setNodeResult('n1', { status: 'complete', url: 'u' } as never); run.finish();
    expect(sent).toHaveLength(0);
  });
  it('a node failure is reported even though the run promise resolved, however fast it was', () => {
    const { run, sent } = setup();
    run.dispatch.setNodeResult('n1', { status: 'running' } as never);
    run.dispatch.setNodeResult('n1', { status: 'error', error: 'Content policy rejected the prompt' } as never);
    run.finish();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: 'workflow.run.failed', priority: 'high', title: 'Hero shot failed', message: 'A step in this workflow did not finish.' });
  });
  it('a run that threw is reported as failed with fixed wording', () => {
    const { run, sent } = setup(); run.finish(new Error('Audio could not be retrieved')); expect(sent[0]).toMatchObject({ type: 'workflow.run.failed', message: 'A step in this workflow did not finish.' });
    const c = setup(); c.run.finish(new Error('Could not fetch prospect.py/about')); expect(c.sent[0].message).toBe('A step in this workflow did not finish.'); expect(JSON.stringify(c.sent[0])).not.toContain('prospect');
    const b = setup(); b.run.finish('plain string failure'); expect(b.sent[0].message).toBe('A step in this workflow did not finish.');
  });
  it('a retry that succeeds after an error does not report the old error; upstream node results are ignored', () => {
    const { run, sent, tick } = setup();
    run.dispatch.setNodeResult('n1', { status: 'error', error: 'first try' } as never);
    run.dispatch.setNodeResult('n1', { status: 'running' } as never); tick(SLOW_RUN_MS);
    run.dispatch.setNodeResult('up', { status: 'error', error: 'an upstream node' } as never);
    run.dispatch.setNodeResult('n1', { status: 'complete', url: 'u' } as never); run.finish();
    expect(sent.map((e) => e.type)).toEqual(['workflow.run.completed']);
  });
  it('a run that recorded no result for the target says nothing', () => {
    const { run, sent, tick } = setup(); tick(SLOW_RUN_MS * 2); run.finish(); expect(sent).toHaveLength(0);
  });
  it('without a project id it links to the editor, and long text is clipped; a failing notify never reaches the workflow', () => {
    const a = setup(null); a.run.dispatch.setNodeResult('n1', { status: 'error', error: 'x'.repeat(400) } as never); a.run.finish();
    expect(a.sent[0].url).toBe('/timeline'); expect((a.sent[0].message as string).length).toBeLessThanOrEqual(140);
    const dispatch = { setNodeRunning: vi.fn(), setNodeResult: vi.fn(), addGeneration: vi.fn(), addAsset: vi.fn(), getElements: () => [] } as unknown as WorkflowDispatch;
    const t = trackWorkflowRun(dispatch, { id: 'n1' }, { notify: () => { throw new Error('boom'); } });
    t.dispatch.setNodeResult('n1', { status: 'error', error: 'e' } as never); expect(() => t.finish()).not.toThrow();
  });
  it('each run has its own key, so two runs of the same node are two records', () => {
    const a = setup(); const b = setup();
    a.run.dispatch.setNodeResult('n1', { status: 'error', error: 'e' } as never); a.run.finish();
    a.tick(10); const second = trackWorkflowRun(a.dispatch, { id: 'n1' }, { notify: (e) => { a.sent.push(e); }, now: () => 1_000_010 });
    second.dispatch.setNodeResult('n1', { status: 'error', error: 'e' } as never); second.finish();
    expect(new Set(a.sent.map((e) => e.dedupe)).size).toBe(2); expect(b.sent).toHaveLength(0);
  });
  it('a graph that cannot even start (a cycle) is recorded as a failed run and still throws to the caller', async () => {
    busSent.length = 0;
    const node = (id: string) => ({ id, position: { x: 0, y: 0 }, data: { label: id } }) as never;
    const nodes = [node('a'), node('b')];
    const edges = [{ id: 'e1', source: 'a', target: 'b' }, { id: 'e2', source: 'b', target: 'a' }] as never;
    const dispatch = { setNodeRunning: vi.fn(), setNodeResult: vi.fn(), addGeneration: vi.fn(), addAsset: vi.fn(), getElements: () => [] } as unknown as WorkflowDispatch;
    await expect(executeFromNode('b', nodes, edges, dispatch)).rejects.toThrow();
    expect(busSent.some((e) => e.type === 'workflow.run.failed')).toBe(true);
  });
});
