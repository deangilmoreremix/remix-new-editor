import { describe, it, expect } from 'vitest';
import { isUnsupportedCodec, isCancelled, describeExportFailure, createExportRetry, webmFallbackNote } from '../exportRecovery.js';

describe('export recovery', () => {
  it('tells an unsupported codec from other failures', () => {
    expect(isUnsupportedCodec(new Error('VideoEncoder: avc1 is not supported'))).toBe(true);
    expect(isUnsupportedCodec(Object.assign(new Error('x'), { name: 'NotSupportedError' }))).toBe(true);
    expect(isUnsupportedCodec(new Error('Cannot encode H.264 on this device'))).toBe(true);
    expect(isUnsupportedCodec(new Error('Upload failed (500)'))).toBe(false);
    expect(isUnsupportedCodec(null)).toBe(false);
  });
  it('tells a cancel from a failure (a render that "stopped" for a reason is a failure)', () => {
    expect(isCancelled(Object.assign(new Error('x'), { name: 'AbortError' }))).toBe(true);
    expect(isCancelled(new Error('Export cancelled'))).toBe(true);
    expect(isCancelled(new Error('Export stopped: bad font'))).toBe(false);
  });
  it('a cancel keeps the container and says nothing was lost', () => {
    const i = describeExportFailure(new Error('Export cancelled'), { container: 'mp4', online: true });
    expect(i).toMatchObject({ kind: 'cancelled', retryContainer: 'mp4', canRetry: true });
    expect(i.message).toMatch(/Retry/); expect(i.message).toMatch(/nothing needs recording again/);
  });
  it('an unsupported MP4 codec retries as WebM with a clear message', () => {
    const i = describeExportFailure(new Error('AudioEncoder: mp4a.40.2 unsupported'), { container: 'mp4', online: true });
    expect(i.kind).toBe('codec'); expect(i.retryContainer).toBe('webm'); expect(i.message).toMatch(/cannot make an MP4/); expect(i.message).toMatch(/WebM/);
  });
  it('a codec error while already rendering WebM is a plain failure (no loop of fallbacks)', () => {
    const i = describeExportFailure(new Error('encoder not supported'), { container: 'webm', online: true });
    expect(i.kind).toBe('failed'); expect(i.retryContainer).toBe('webm');
  });
  it('offline and other failures keep the settings and offer Retry', () => {
    expect(describeExportFailure(new Error('x'), { online: false }).kind).toBe('offline');
    const f = describeExportFailure(new Error('Error: disk exploded'), { online: true });
    expect(f.kind).toBe('failed'); expect(f.message).toContain('disk exploded'); expect(f.message).toMatch(/Retry/);
    expect(describeExportFailure(undefined, { online: true }).message).toMatch(/did not finish\. Your edit settings/);
  });
  it('remembers a failed export for Retry and forgets it after success', () => {
    const r = createExportRetry();
    expect(r.pending).toBe(null);
    r.fail(new Error('H.264 not supported'), { container: 'mp4', quality: '1080p' });
    expect(r.pending.settings).toEqual({ container: 'webm', quality: '1080p' }); // the retry uses the fallback, the rest of the request is kept
    expect(r.pending.info.kind).toBe('codec');
    r.succeed();
    expect(r.pending).toBe(null);
    expect(webmFallbackNote).toMatch(/WebM/);
  });
});
