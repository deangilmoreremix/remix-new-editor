/**
 * The vendored AgentSDR's sidebar links to /crm/pipeline (the Funnel), but the root .gitignore rule `pipeline/` once swallowed that folder,
 * so the page never reached the repository and the link returned a 404. Guard against it happening again.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const PAGE = 'apps/agentsdr/src/app/crm/pipeline/page.tsx';

describe('AgentSDR Funnel page', () => {
  it('exists and shows the pipeline client inside the CRM layout', () => {
    const src = fs.readFileSync(path.join(root, PAGE), 'utf8');
    expect(src).toContain('CrmPipelineClient');
    expect(src).toContain('CrmLayout');
  });
  it('is not git-ignored, so it is committed', () => {
    let ignored = true;
    try { execFileSync('git', ['check-ignore', '--no-index', '-q', PAGE], { cwd: root }); } catch { ignored = false; }
    expect(ignored).toBe(false);
  });
  it('is the target of the sidebar Funnel link', () => {
    const nav = fs.readFileSync(path.join(root, 'apps/agentsdr/src/components/nav/navConfig.ts'), 'utf8');
    expect(nav).toContain('"/crm/pipeline"');
  });
});
