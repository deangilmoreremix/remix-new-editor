import { describe, expect, it } from 'vitest';
import { screenProspects, siteHost, bulkCounts, linksStatusCsv, linksText, linkStatus, createBatch, nextChunk, markRunning, markDone, markFailed, retryFailed, counts, MAX_BATCH } from '../enhance/campaign.js';
import { normalizeCustomer, toContactFields } from '../customerProfile.js';

const client = (name, o = {}) => normalizeCustomer({ id: o.id || name, name: o.person || '', businessName: name, website: o.website || '', email: o.email || '' }, 'client', { assets: o.logo ? { primaryLogo: { url: o.logo } } : undefined });
const rowOf = (c, extra = {}) => ({ id: c.id, label: c.label, fields: toContactFields(c), customer: c, dupe: false, ...extra });

describe('screenProspects (bulk business selection)', () => {
  it('flags the same website, the same name and an existing contact as duplicates, and no-name rows as invalid; first one stays', () => {
    const a = client('Luna Trattoria', { website: 'https://www.luna.test/menu' });
    const b = client('Luna Trattoria Downtown', { id: 'b', website: 'luna.test' });
    const c = client('Harbor Dental', { id: 'c' });
    const d = client('Harbor  DENTAL!', { id: 'd' });
    const e = client('Cedar Books', { id: 'e' });
    const bad = { id: 'x', label: 'Nothing', fields: null, customer: null };
    const out = screenProspects([rowOf(a), rowOf(b), rowOf(c), rowOf(d), rowOf(e, { dupe: true }), bad]);
    expect(out.map((x) => x.state)).toEqual(['needs-info', 'duplicate', 'needs-info', 'duplicate', 'duplicate', 'invalid']);
    expect(out[1].reason).toMatch(/Same website as Luna/);
    expect(out[3].reason).toMatch(/Same name as Harbor/);
    expect(out[4].reason).toBe('Already a contact on this page');
  });
  it('is ready only with an approved picture, and says what else is missing', () => {
    const withPic = normalizeCustomer({ id: 'p', businessName: 'Pic Co' }, 'client'); withPic.image = 'https://img.test/p.jpg';
    const none = client('None Co');
    const [r1, r2] = screenProspects([rowOf(withPic), rowOf(none)]);
    expect(r1.state).toBe('ready'); expect(r1.missing).toContain('logo');
    expect(r2.state).toBe('needs-info'); expect(r2.blocking).toEqual(['approved picture']);
  });
  it('siteHost ignores www, scheme, path and rejects junk', () => {
    expect(siteHost('https://www.A.test/x?y=1')).toBe('a.test'); expect(siteHost('a.test')).toBe('a.test');
    expect(siteHost('nonsense')).toBe(''); expect(siteHost('')).toBe('');
  });
});

describe('bulk counts, links text and CSV', () => {
  const contacts = [
    { id: 'aaaaaaaaaaaa', fields: { firstname: 'Ana', company: 'Luna', email: 'ana@private.test', variant: { headline: 'Hi Luna' } } },
    { id: 'bbbbbbbbbbbb', fields: { firstname: '=cmd', company: 'Harbor', linkRevoked: true } },
    { id: 'cccccccccccc', fields: { company: 'Cedar' } },
  ];
  it('five counts', () => {
    expect(bulkCounts({ selected: 4, items: [{ status: 'ready' }, { status: 'needs-attention' }], saved: { failed: 1 }, added: { failed: 2 }, approvedCount: 1 })).toEqual({ selected: 4, ready: 1, completed: 1, needsAttention: 1, failed: 3 });
  });
  it('export has name, business, link, status, never an e-mail, and neutralises formulas', () => {
    const csv = linksStatusCsv(contacts, 'pg1', 'https://x.test');
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('name,business,link,status');
    expect(lines[1]).toBe('Ana,Luna,https://x.test/p/pg1?c=aaaaaaaaaaaa,Personal page');
    expect(lines[2]).toContain("'=cmd"); expect(lines[2]).toMatch(/,Link off$/);
    expect(lines[3]).toMatch(/Standard page$/);
    expect(csv).not.toContain('private.test');
  });
  it('copy all leaves out turned-off links', () => {
    const t = linksText(contacts, 'pg1', 'https://x.test');
    expect(t.split('\n')).toEqual(['Ana, Luna: https://x.test/p/pg1?c=aaaaaaaaaaaa', 'Cedar: https://x.test/p/pg1?c=cccccccccccc']);
    expect(linkStatus(contacts[1])).toBe('Link off');
  });
});

describe('batches of 1, 5, 30 and 100 with retry that never repeats successes', () => {
  for (const n of [1, 5, 30, 100]) {
    it(`${n} prospects: chunks of 5, one failure retried once, each done exactly once`, () => {
      const ids = Array.from({ length: n }, (_, i) => `id${i}`);
      let b = createBatch({ id: 'b', pageId: 'p', ownerId: 'o', itemIds: ids });
      const sent = [];
      for (let guard = 0; guard < 200; guard += 1) {
        const chunk = nextChunk(b, 5); if (!chunk.length) break;
        expect(chunk.length).toBeLessThanOrEqual(5);
        b = markRunning(b, chunk);
        chunk.forEach((id) => { sent.push(id); b = id === 'id0' && sent.filter((x) => x === 'id0').length === 1 ? markFailed(b, id, 'dropped') : markDone(b, id); });
      }
      expect(counts(b).failed).toBe(1);
      b = retryFailed(b);
      const again = nextChunk(b, 5); expect(again).toEqual(['id0']);
      b = markDone(markRunning(b, again), 'id0'); sent.push('id0');
      expect(b.state).toBe('complete'); expect(counts(b).done).toBe(n);
      expect(sent.length).toBe(n + 1); expect(new Set(sent).size).toBe(n);
    });
  }
  it('the batch limit is above 100', () => { expect(MAX_BATCH).toBeGreaterThanOrEqual(100); });
});
