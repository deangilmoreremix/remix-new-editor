// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { EMAIL_TEMPLATES, renderEmail } from '../emailTemplates';

describe('server path (no window: DOMPurify over jsdom)', () => {
  it('compiles and sanitises without a DOM global', async () => {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('document', undefined);
    expect(typeof window).toBe('undefined');
    const r = await renderEmail(EMAIL_TEMPLATES[1].steps[0], { businessName: 'Acme' }, { values: { firstname: '<script>alert(1)</script>' }, link: 'https://go.example.com/x' });
    expect(r.html).toMatch(/<html/i);
    expect(r.html).not.toMatch(/<script/i);
  });
});
