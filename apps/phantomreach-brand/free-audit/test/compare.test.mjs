import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { compareShots } from '../src/compare.mjs';
import { createJobStore } from '../src/routes.mjs';

const shot = (bg, box) => sharp({ create: { width: 1366, height: 768, channels: 3, background: bg } })
  .composite(box ? [{ input: { create: { width: box.w, height: box.h, channels: 3, background: box.c } }, left: box.x, top: box.y }] : []).jpeg({ quality: 90 }).toBuffer();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function done(store, sub, id) { for (let i = 0; i < 300; i++) { const j = store.get(sub, id); if (j && (j.status === 'done' || j.status === 'error')) return j; await wait(10); } throw new Error('never finished'); }

describe('comparing screenshots', () => {
  it('reports no change for identical pictures and a share for a changed block', async () => {
    const a = await shot('#ffffff');
    assert.equal((await compareShots(a, a)).percent, 0);
    const b = await shot('#ffffff', { x: 0, y: 0, w: 683, h: 384, c: '#e11d48' }); // a quarter of the picture
    const c = await compareShots(a, b);
    assert.ok(c.percent > 22 && c.percent < 28, String(c.percent));
    assert.equal(c.diff[0], 0xff); assert.equal(c.diff[1], 0xd8);
  });
  it('throws on something that is not a picture', async () => { await assert.rejects(() => compareShots(Buffer.from('nope'), Buffer.from('nope'))); });
});

describe('what changed since the last audit', () => {
  let dir;
  before(() => { dir = mkdtempSync(join(tmpdir(), 'fa-cmp-')); });
  after(() => rmSync(dir, { recursive: true, force: true }));
  let n = 0;
  const run = (images) => async (url, o) => {
    await o.saveAsset('desktop-fold.jpg', images[Math.min(n++, images.length - 1)], 'image/jpeg');
    return { overall: 70, grade: 'C', host: new URL(url).hostname, url, categories: [], priorityFixes: [], counts: { fail: 0, warn: 0 }, pages: [], notes: [], business: {}, palette: [], screenshots: [{ name: 'desktop-fold.jpg', label: 'x', width: 1366 }] };
  };

  it('adds a comparison and a difference picture from the second audit on, for the same person and site only', async () => {
    const white = await shot('#ffffff');
    const changed = await shot('#ffffff', { x: 0, y: 0, w: 1366, h: 384, c: '#0057b8' });
    n = 0;
    const store = createJobStore({ dir, run: run([white, changed, changed]) });
    const first = await done(store, 'user_a', store.submit('user_a', 'example.com').id);
    assert.equal(first.report.changes, undefined, 'nothing to compare with the first time');
    await wait(5);
    const second = await done(store, 'user_a', store.submit('user_a', 'example.com').id);
    assert.equal(second.report.changes.previousId, first.id);
    assert.ok(second.report.changes.percent > 40 && second.report.changes.percent < 60, String(second.report.changes.percent));
    assert.equal(store.asset('user_a', second.id, 'diff-desktop-fold.jpg').buf[0], 0xff);
    assert.equal(store.asset('user_b', second.id, 'diff-desktop-fold.jpg'), null);
    await wait(5);
    const third = await done(store, 'user_a', store.submit('user_a', 'example.com').id);
    assert.equal(third.report.changes.previousId, second.id, 'compared with the latest audit');
    assert.equal(third.report.changes.percent, 0);
    await wait(5);
    n = 2;
    const other = await done(store, 'user_a', store.submit('user_a', 'another.org').id);
    assert.equal(other.report.changes, undefined, 'a different site is not compared');
    const bobs = await done(store, 'user_b', store.submit('user_b', 'example.com').id);
    assert.equal(bobs.report.changes, undefined, 'someone else’s audits are never used');
  });

  it('never fails the audit when the comparison cannot be made', async () => {
    n = 0;
    const store = createJobStore({ run: run([Buffer.from('garbage'), Buffer.from('garbage')]) });
    await done(store, 'u', store.submit('u', 'example.com').id);
    await wait(5);
    const j = await done(store, 'u', store.submit('u', 'example.com').id);
    assert.equal(j.status, 'done');
    assert.equal(j.report.changes, undefined);
  });
});
