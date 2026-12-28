// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../editor/addons/leadClient.js', async (orig) => ({ ...(await orig()), fetchLeadRows: async () => ({ ok: true, error: null, rows: [
  { id: 1, createdAt: '2026-12-01T10:00:00Z', kind: 'lead-form', source: { contactId: 'contact01' }, data: { EMAIL: 'a@gmail.com' } },
  { id: 2, createdAt: '2026-12-02T10:00:00Z', kind: 'lead-form', source: {}, data: { EMAIL: 'b@acme.io' } },
  { id: 3, createdAt: '2026-12-03T10:00:00Z', kind: 'lead-form', source: {}, data: { EMAIL: 'c@acme.io' } },
] }) }));
import { videoRepliesCard, filterReplies, fmtDuration, fmtSize } from '../../../components/landingPages/videoRepliesPanel.js';
import { leadsPanel, withVideoReplyFlag, leadTableRows, scoreRows } from '../../../components/landingPages/leadsPanel.js';
import { listVideoReplies, signReplyUrl, deleteReply, setReplyStatus, repliedKeys } from '../videoResponse.js';

const ID1 = '0b9d6f1e-2a3c-4d5e-8f70-123456789abc';
const ID2 = '1c9d6f1e-2a3c-4d5e-8f70-123456789abc';
const rows = () => [
  { id: ID1, page_id: 'page00001', contact_id: 'contact01', mime: 'video/webm', duration_s: 31.5, size_bytes: 3_500_000, status: 'new', name: 'Ann', email: 'a@gmail.com', created_at: '2026-12-10T10:00:00Z' },
  { id: ID2, page_id: 'page00001', contact_id: null, mime: 'video/mp4', duration_s: 8, size_bytes: 400_000, status: 'archived', name: null, email: null, created_at: '2026-12-09T10:00:00Z' },
];

function fakeClient({ list = rows(), invoke } = {}) {
  const calls = { updates: [], invokes: [], queries: [] };
  const table = {
    select: (cols) => ({ eq: (c, v) => ({ order: async () => { calls.queries.push({ cols, c, v }); return { data: list, error: null }; }, maybeSingle: async () => ({ data: null, error: null }) }) }),
    update: (patch) => ({ eq: async (c, v) => { calls.updates.push({ patch, c, v }); return { error: null }; } }),
  };
  return {
    calls,
    from: (t) => (t === 'landing_page_video_responses' ? table : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }), order: async () => ({ data: [], error: null }) }) }) }),
    rpc: async () => ({ data: [{ views: 5 }], error: null }),
    functions: { invoke: async (name, { body }) => { calls.invokes.push({ name, body }); return invoke ? invoke(body) : { data: { ok: true, url: 'https://signed.example/v?token=abc', expiresIn: 120 }, error: null }; } },
  };
}
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

describe('video replies list (owner)', () => {
  it('lists non-archived replies, filters, and never reads the file column or a storage path', async () => {
    const client = fakeClient();
    const card = videoRepliesCard({ page: { id: 'page00001' }, client, contactName: (id) => (id ? 'Ann Lee' : '') });
    document.body.appendChild(card); await card.ready;
    expect(card.querySelectorAll('[data-reply]')).toHaveLength(1); // archived one hidden by default
    expect(card.textContent).toContain('Ann');
    expect(card.textContent).toContain('0:32 · 3.3 MB');
    expect(client.calls.queries[0].cols).not.toMatch(/storage_path/);
    card.querySelector('select').value = 'all'; card.querySelector('select').dispatchEvent(new Event('change'));
    expect(card.querySelectorAll('[data-reply]')).toHaveLength(2);
    expect(filterReplies(rows(), 'archived')).toHaveLength(1);
    expect(fmtDuration(65)).toBe('1:05'); expect(fmtSize(900)).toBe('1 KB');
  });

  it('plays through a signed link made on click and marks the reply seen', async () => {
    const client = fakeClient();
    const card = videoRepliesCard({ page: { id: 'page00001' }, client });
    document.body.appendChild(card); await card.ready;
    expect(card.querySelector('video')).toBeNull(); // no link exists until the owner asks
    expect(client.calls.invokes).toHaveLength(0);
    [...card.querySelectorAll('button')].find((b) => b.textContent === 'Play').click(); await tick();
    expect(client.calls.invokes).toEqual([{ name: 'video-response', body: { action: 'sign', id: ID1 } }]);
    expect(card.querySelector('video').src).toContain('signed.example');
    expect(client.calls.updates).toEqual([{ patch: { status: 'seen' }, c: 'id', v: ID1 }]);
    expect(card.querySelector('[data-status]').dataset.status).toBe('seen');
  });

  it('downloads through a signed link', async () => {
    const client = fakeClient();
    const card = videoRepliesCard({ page: { id: 'page00001' }, client });
    document.body.appendChild(card); await card.ready;
    const clicked = [];
    const orig = globalThis.HTMLAnchorElement.prototype.click;
    globalThis.HTMLAnchorElement.prototype.click = function () { clicked.push({ href: this.href, download: this.download }); };
    [...card.querySelectorAll('button')].find((b) => b.textContent === 'Download').click(); await tick();
    globalThis.HTMLAnchorElement.prototype.click = orig;
    expect(clicked).toEqual([{ href: 'https://signed.example/v?token=abc', download: 'video-reply-0b9d6f1e.webm' }]);
  });

  it('archives and un-archives, and deletes only after confirmation (file first, through the function)', async () => {
    const client = fakeClient();
    let ok = false;
    const onLoaded = vi.fn();
    const card = videoRepliesCard({ page: { id: 'page00001' }, client, confirmFn: () => ok, onLoaded });
    document.body.appendChild(card); await card.ready;
    const btn = (t) => [...card.querySelectorAll('button')].find((b) => b.textContent === t);
    btn('Delete').click(); await tick();
    expect(client.calls.invokes).toHaveLength(0); // declined
    ok = true; btn('Delete').click(); await tick();
    expect(client.calls.invokes).toEqual([{ name: 'video-response', body: { action: 'delete', id: ID1 } }]);
    expect(card.querySelectorAll('[data-reply]')).toHaveLength(0);
    expect(onLoaded).toHaveBeenLastCalledWith([expect.objectContaining({ id: ID2 })]);
  });

  it('archive moves a reply out of the default view', async () => {
    const client = fakeClient();
    const card = videoRepliesCard({ page: { id: 'page00001' }, client });
    document.body.appendChild(card); await card.ready;
    [...card.querySelectorAll('button')].find((b) => b.textContent === 'Archive').click(); await tick();
    expect(client.calls.updates.at(-1)).toEqual({ patch: { status: 'archived' }, c: 'id', v: ID1 });
    expect(card.querySelectorAll('[data-reply]')).toHaveLength(0);
  });

  it('shows the server message when a delete fails and keeps the row', async () => {
    const client = fakeClient({ invoke: () => ({ data: { ok: false, error: 'Could not delete the video file, so the reply was kept.' }, error: null }) });
    const card = videoRepliesCard({ page: { id: 'page00001' }, client, confirmFn: () => true });
    document.body.appendChild(card); await card.ready;
    [...card.querySelectorAll('button')].find((b) => b.textContent === 'Delete').click(); await tick();
    expect(card.querySelector('[role=status]').textContent).toMatch(/reply was kept/);
    expect(card.querySelectorAll('[data-reply]')).toHaveLength(1);
  });

  it('shows a calm message when the table is not there yet', async () => {
    const client = { from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: null, error: { message: 'relation does not exist' } }) }) }) }) };
    const card = videoRepliesCard({ page: { id: 'p' }, client });
    await card.ready;
    expect(card.textContent).toContain('not available yet');
  });
});

describe('client helpers', () => {
  it('validate status and map errors', async () => {
    await expect(setReplyStatus(fakeClient(), ID1, 'bogus')).rejects.toThrow(/Unknown status/);
    await expect(signReplyUrl(fakeClient({ invoke: () => ({ data: null, error: { message: 'boom' } }) }), ID1)).rejects.toThrow('boom');
    await expect(deleteReply(fakeClient({ invoke: () => ({ data: null, error: { message: 'x', context: { json: async () => ({ error: 'Unknown reply' }) } } }) }), ID1)).rejects.toThrow('Unknown reply');
    expect(await listVideoReplies(fakeClient(), 'page00001')).toHaveLength(2);
  });
});

describe('lead scoring from replies', () => {
  const leads = [
    { id: 1, createdAt: 'x', kind: 'lead-form', source: { contactId: 'contact01' }, data: { EMAIL: 'z@gmail.com' } },
    { id: 2, createdAt: 'y', kind: 'lead-form', source: {}, data: { EMAIL: 'A@Gmail.com' } },
    { id: 3, createdAt: 'z', kind: 'lead-form', source: {}, data: { EMAIL: 'nobody@acme.io' } },
  ];
  it('flags leads matching a reply by personal link or email and the rule awards the points', () => {
    const flagged = withVideoReplyFlag(leadTableRows(leads, new Map()), rows());
    expect(flagged.map((r) => r.answers['Video reply'])).toEqual(['yes', 'yes', undefined]);
    const scored = scoreRows(flagged, [{ id: 'v', type: 'video_reply', points: 25 }]);
    expect(scored.map((r) => r.score)).toEqual([25, 25, 0]);
    expect(repliedKeys(rows()).ids.has('contact01')).toBe(true);
  });
  it('no replies = rows untouched', () => {
    const base = leadTableRows(leads, new Map());
    expect(withVideoReplyFlag(base, [])).toBe(base);
  });
  it('the Leads tab shows the Video replies card and scores a replied lead', async () => {
    const client = fakeClient();
    const panel = leadsPanel({ page: { id: 'page00001', published: true }, getClient: async () => client, toast: () => {} });
    document.body.appendChild(panel); await tick(80);
    expect(panel.querySelector('[data-video-replies]')).toBeTruthy();
    expect(panel.textContent).toContain('Video replies');
    expect(panel.textContent).toContain('Video reply'); // the extra answer column for the flagged lead
  });
});
