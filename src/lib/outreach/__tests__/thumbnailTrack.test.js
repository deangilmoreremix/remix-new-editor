import { describe, it, expect, vi } from 'vitest';
import { thumbnailTag, tagThumbnailLink, readThumbnailTag, recordThumbnailClick } from '../thumbnailTrack.js';
import { emailFor, thumbnailHtml, embedSnippet } from '../email.js';

describe('thumbnail tag', () => {
  it('names the design from the look, then the A/B arm, else default', () => {
    expect(thumbnailTag({ thumbLook: 'Big Name!', thumbVariant: 'A' })).toBe('big-name');
    expect(thumbnailTag({ thumbVariant: 'B' })).toBe('B');
    expect(thumbnailTag({})).toBe('default');
  });
  it('adds tv to https links only, keeping existing query values', () => {
    expect(tagThumbnailLink('https://x.test/watch/a?c=k1', 'A')).toBe('https://x.test/watch/a?c=k1&tv=A');
    expect(tagThumbnailLink('javascript:alert(1)', 'A')).toBe('javascript:alert(1)');
    expect(tagThumbnailLink('https://x.test/a', 'bad tag')).toBe('https://x.test/a');
  });
  it('reads a clean tag and ignores a malformed one', () => {
    expect(readThumbnailTag('?c=1&tv=A')).toBe('A');
    expect(readThumbnailTag('?tv=<script>')).toBe('');
    expect(readThumbnailTag('')).toBe('');
  });
});

describe('email links', () => {
  const base = { email: { subject: 'Hi', body: 'Hello\n\n{{link}}' }, contact: { firstName: 'Ann' }, link: 'https://x.test/watch/a?c=k1', thumbnailUrl: 'https://img.test/t.gif' };
  it('tags only the picture link, not the text link', () => {
    const { html } = emailFor({ ...base, thumbVariant: 'A' });
    expect(html).toContain('href="https://x.test/watch/a?c=k1&amp;tv=A"');
    expect(html).toContain('<a href="https://x.test/watch/a?c=k1">https://x.test/watch/a?c=k1</a>');
  });
  it('is unchanged without a variant', () => {
    expect(emailFor(base).html).not.toContain('tv=');
    expect(thumbnailHtml({ link: base.link, thumbnailUrl: base.thumbnailUrl })).not.toContain('tv=');
    expect(thumbnailHtml({ link: base.link, thumbnailUrl: base.thumbnailUrl, thumbVariant: 'B' })).toContain('tv=B');
    expect(embedSnippet({ link: base.link, thumbnailUrl: base.thumbnailUrl, thumbVariant: 'B' })).toContain('tv=B');
  });
});

describe('record the click', () => {
  const o = { videoId: 'v1', contactId: 'k1', tag: 'A', sessionId: 'abcdefghijklmnop1234' };
  const env = (fetchImpl) => ({ url: 'https://p.supabase.test/', key: 'anon', fetchImpl });
  it('posts only the tag, contact id and session id', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true });
    expect(await recordThumbnailClick(o, env(f))).toBe(true);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://p.supabase.test/rest/v1/rpc/record_thumbnail_click');
    expect(JSON.parse(init.body)).toEqual({ p_video_id: 'v1', p_contact_id: 'k1', p_variant: 'A', p_session: 'abcdefghijklmnop1234' });
  });
  it('sends nothing without a session (viewer opted out), a good tag or a configured service, and never throws', async () => {
    const f = vi.fn();
    expect(await recordThumbnailClick({ ...o, sessionId: null }, env(f))).toBe(false);
    expect(await recordThumbnailClick({ ...o, tag: 'a b' }, env(f))).toBe(false);
    expect(await recordThumbnailClick(o, { url: '', key: '', fetchImpl: f })).toBe(false);
    expect(f).not.toHaveBeenCalled();
    expect(await recordThumbnailClick(o, env(() => { throw new Error('offline'); }))).toBe(false);
  });
});
