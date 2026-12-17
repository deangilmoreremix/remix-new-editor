import { describe, expect, it } from 'vitest';
import { ctx, identityCreateTool, makeDeps, tools } from './helpers';
import { hostBulkFactory } from './hostModules';

const run = (deps: any, name: string, args: unknown) => tools(deps)[name].execute(args, ctx());
const ARGS = { masterId: 'm1', rows: [{ Name: 'Acme', Logo: 'https://cdn.example.com/logo.png' }, { Name: 'Beta' }], fieldMap: { Name: 'businessName', Logo: 'logoUrl' } };

describe('smartvideoBulkProjectsCreate', () => {
  it('builds with the injected factory, saves only the ready projects, and says no video exists', async () => {
    const deps = makeDeps();
    deps.projects.buildFactoryProjects.mockReturnValue({
      projects: [
        { id: 'm1:a', idempotencyKey: 'a', rowIndex: 0, label: 'Acme', ready: true, duplicateOf: null, issues: [], inputProps: { big: 1 } },
        { id: 'm1:b', idempotencyKey: 'b', rowIndex: 1, label: 'Row 2', ready: false, duplicateOf: null, issues: [{ column: 'Name', target: 'businessName', message: 'A business name is required for every row.' }], inputProps: {} },
      ],
      counts: { rows: 2, ready: 1, invalid: 1, duplicates: 0 },
    });
    const out = await run(deps, 'smartvideoBulkProjectsCreate', ARGS);
    expect(deps.projects.getMaster).toHaveBeenCalledWith({ orgId: 'org_1', userId: 'user_1' }, 'm1');
    expect(deps.projects.saveFactoryProjects).toHaveBeenCalledWith({ orgId: 'org_1', userId: 'user_1' }, 'm1', [{ id: 'm1:a', idempotencyKey: 'a', label: 'Acme', inputProps: { big: 1 } }]);
    expect(out).toMatchObject({ status: 'ok', counts: { ready: 1, invalid: 1 }, persisted: true, savedCount: 1, videosRendered: 0 });
    expect(out.projects[1].issues).toEqual(['Name: A business name is required for every row.']);
    expect(JSON.stringify(out)).not.toContain('big');
    expect(out.notice).toMatch(/not videos/);
  });
  it('save:false only reports, and a host that cannot save says so', async () => {
    const deps = makeDeps();
    expect(await run(deps, 'smartvideoBulkProjectsCreate', { ...ARGS, save: false })).toMatchObject({ persisted: false, savedCount: 0 });
    expect(deps.projects.saveFactoryProjects).not.toHaveBeenCalled();
    const deps2 = makeDeps();
    (deps2.projects as any).saveFactoryProjects = undefined;
    expect(await run(deps2, 'smartvideoBulkProjectsCreate', ARGS)).toMatchObject({ status: 'ok', persisted: false });
  });
  it('an unknown or foreign master is not_found and nothing is built or saved', async () => {
    const deps = makeDeps();
    deps.projects.getMaster.mockResolvedValue(null);
    expect(await run(deps, 'smartvideoBulkProjectsCreate', ARGS)).toMatchObject({ status: 'error', code: 'not_found' });
    expect(deps.projects.buildFactoryProjects).not.toHaveBeenCalled();
  });
  it.each([
    ['http://cdn.example.com/a.png'], ['https://127.0.0.1/a.png'], ['https://169.254.169.254/x.png'], ['file:///etc/passwd'], ['javascript:alert(1)'],
    ['=IMAGE("https://10.0.0.1/a.png")'], ['https://user:pw@cdn.example.com/a.png'],
  ])('one unsafe media cell (%s) stops the whole call before anything is built or saved', async (cell) => {
    const deps = makeDeps();
    const out = await run(deps, 'smartvideoBulkProjectsCreate', { ...ARGS, rows: [ARGS.rows[1], { Name: 'Evil', Logo: cell }] });
    expect(out).toMatchObject({ status: 'refused', code: 'unsafe_url' });
    expect(deps.projects.getMaster).not.toHaveBeenCalled();
    expect(deps.projects.saveFactoryProjects).not.toHaveBeenCalled();
  });
  it('unmapped columns are data, not URLs: a website column with http is fine', async () => {
    const deps = makeDeps();
    const out = await run(deps, 'smartvideoBulkProjectsCreate', { masterId: 'm1', rows: [{ Name: 'A', Web: 'http://old.example.com' }], fieldMap: { Name: 'businessName', Web: 'website' } });
    expect(out.status).toBe('ok');
  });
  it('limits rows to the largest campaign tier and rejects unknown field targets', async () => {
    const deps = makeDeps();
    const t = tools(deps, identityCreateTool); // no schema validation in front of the guard: the guard must refuse by itself
    expect(await t.smartvideoBulkProjectsCreate.execute({ ...ARGS, rows: Array.from({ length: 501 }, () => ({ Name: 'x' })) }, ctx())).toMatchObject({ code: 'invalid_arguments' });
    expect(await t.smartvideoBulkProjectsCreate.execute({ ...ARGS, fieldMap: { Name: 'sideEffect' } }, ctx())).toMatchObject({ code: 'invalid_arguments' });
    expect((await run(deps, 'smartvideoBulkProjectsCreate', { ...ARGS, fieldMap: { Name: 'sideEffect' } })).error).toBe(true); // and the default createTool rejects it too
  });

  (hostBulkFactory ? describe : describe.skip)('with the real buildFactoryProjects from the host app', () => {
    const master = { brand: { businessName: 'Master' }, settings: { layers: [{ kind: 'businessName', text: 'Master' }], brandColors: {} } };
    it('creates one project per valid row, reports duplicates and invalid rows, and never mutates the master', async () => {
      const deps = makeDeps();
      deps.projects.buildFactoryProjects = hostBulkFactory!.buildFactoryProjects as any;
      deps.projects.getMaster.mockResolvedValue(master);
      const before = JSON.stringify(master);
      const out = await run(deps, 'smartvideoBulkProjectsCreate', {
        masterId: 'm1', fieldMap: { Name: 'businessName', Logo: 'logoUrl' },
        rows: [{ Name: 'Acme', Logo: 'https://cdn.example.com/logo.png' }, { Name: 'Acme', Logo: 'https://cdn.example.com/logo.png' }, { Name: '' }, { Name: 'Beta' }],
      });
      expect(out).toMatchObject({ status: 'ok', counts: { rows: 4, ready: 2, invalid: 1, duplicates: 1 }, savedCount: 2, videosRendered: 0 });
      expect(out.projects.filter((p: any) => p.ready).map((p: any) => p.label)).toEqual(['Acme', 'Beta']);
      expect(JSON.stringify(master)).toBe(before);
      const saved = deps.projects.saveFactoryProjects.mock.calls[0][2];
      expect(saved).toHaveLength(2);
      expect((saved[0].inputProps as any).brand.businessName).toBe('Acme');
    });
    it('is idempotent: the same rows give the same project ids', async () => {
      const deps = makeDeps();
      deps.projects.buildFactoryProjects = hostBulkFactory!.buildFactoryProjects as any;
      deps.projects.getMaster.mockResolvedValue(master);
      const args = { masterId: 'm1', fieldMap: { Name: 'businessName' }, rows: [{ Name: 'Acme' }] };
      const a = await run(deps, 'smartvideoBulkProjectsCreate', args);
      const b = await run(deps, 'smartvideoBulkProjectsCreate', args);
      expect(a.projects[0].id).toBe(b.projects[0].id);
    });
  });
});

describe('smartvideoRenderBatchPrepare', () => {
  it('returns a plan that is explicit that nothing was rendered and a browser session is required', async () => {
    const deps = makeDeps();
    const out = await run(deps, 'smartvideoRenderBatchPrepare', { projectIds: ['p1', 'p2', 'p1'] });
    expect(out).toMatchObject({
      status: 'ok', rendered: false, videosRendered: 0, projectIdsChecked: true, unknownProjectIds: [],
      items: [{ order: 1, projectId: 'p1', state: 'planned' }, { order: 2, projectId: 'p2', state: 'planned' }],
      execution: { executor: 'customer_browser_session', requiresActiveBrowserSession: true, serverSideRendering: false, concurrency: 1 },
    });
    expect(out.notice).toMatch(/Nothing has been rendered/);
    expect(out.notice).toMatch(/signed in/);
  });
  it('leaves out projects that do not exist, and says when ids could not be checked', async () => {
    const deps = makeDeps();
    expect(await run(deps, 'smartvideoRenderBatchPrepare', { projectIds: ['p1', 'missing'] })).toMatchObject({ unknownProjectIds: ['missing'], items: [{ projectId: 'p1' }] });
    const deps2 = makeDeps();
    (deps2.projects as any).existingProjectIds = undefined;
    expect(await run(deps2, 'smartvideoRenderBatchPrepare', { projectIds: ['p1'] })).toMatchObject({ projectIdsChecked: false });
  });
  it('never touches a renderer, a paid service or any writing port', async () => {
    const deps = makeDeps();
    await run(deps, 'smartvideoRenderBatchPrepare', { projectIds: ['p1'] });
    for (const f of [deps.muapi.generate, deps.muapi.plan, deps.publisher.submit, deps.publisher.describe, deps.postmill.createDraft, deps.projects.saveFactoryProjects, deps.projects.buildFactoryProjects]) expect(f).not.toHaveBeenCalled();
  });
  it('the plan id is stable for the same org and projects', async () => {
    const deps = makeDeps();
    const a = await run(deps, 'smartvideoRenderBatchPrepare', { projectIds: ['p1'] });
    const b = await run(deps, 'smartvideoRenderBatchPrepare', { projectIds: ['p1'] });
    expect(a.planId).toBe(b.planId);
  });
});
