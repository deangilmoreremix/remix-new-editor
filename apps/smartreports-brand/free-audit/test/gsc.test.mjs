import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../src/ui/gsc.js';

const { parseCsv, analyze } = globalThis.SmartGsc;

const QUERIES = [
  'Top queries,Clicks,Impressions,CTR,Position',
  'acme plumbing,120,400,30%,1.2',
  '"emergency plumber, austin",4,900,0.4%,6.1',
  'blocked drain austin,2,300,0.7%,12.4',
  'water heater repair,1,2000,0.05%,4.5',
  'tiny query,0,5,0%,8',
].join('\n');

describe('Search Console export', () => {
  it('parses quotes, doubled quotes, BOM and other separators', () => {
    assert.deepEqual(parseCsv('\uFEFFa,b\n"x, y","say ""hi"""\n'), [['a', 'b'], ['x, y', 'say "hi"']]);
    assert.deepEqual(parseCsv('a;b\r\n1,5;2\r\n'), [['a', 'b'], ['1,5', '2']]);
    assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
    assert.deepEqual(parseCsv(''), []);
  });

  it('totals and finds the opportunities', () => {
    const a = analyze(QUERIES, ['acme']);
    assert.equal(a.kind, 'queries');
    assert.equal(a.totals.clicks, 127);
    assert.equal(a.totals.impressions, 3605);
    assert.equal(a.top[0].key, 'acme plumbing');
    assert.deepEqual(a.pageTwo.map((x) => x.key), ['blocked drain austin']);
    assert.deepEqual(a.quickWins.map((x) => x.key), ['water heater repair', 'emergency plumber, austin'], 'highest impressions first, tiny rows ignored');
    assert.ok(a.lowCtr.some((x) => x.key === 'water heater repair'), 'ranked fourth or fifth but almost never clicked');
    assert.ok(!a.lowCtr.some((x) => x.key === 'acme plumbing'));
    assert.equal(a.brandSplit.brand.queries, 1);
    assert.equal(a.brandSplit.brandShare, 94);
  });

  it('reads a Pages export, decimal commas and thousand separators', () => {
    const pages = 'Top pages;Clicks;Impressions;CTR;Position\nhttps://acme.example/;"1,234";"10,000";12,3%;3,5\n';
    const a = analyze(pages, []);
    assert.equal(a.kind, 'pages');
    assert.equal(a.totals.clicks, 1234);
    assert.equal(a.totals.impressions, 10000);
    assert.equal(a.top[0].ctr, 12.3);
    assert.equal(a.top[0].position, 3.5);
    assert.equal(a.brandSplit, null, 'no brand split for pages');
  });

  it('rejects files that are not Search Console tables and keeps text as text', () => {
    assert.equal(analyze('name,email\nA,a@example.com', ['a']), null);
    assert.equal(analyze('', []), null);
    assert.equal(analyze('Top queries,Clicks,Impressions\n', []), null);
    const a = analyze('Top queries,Clicks,Impressions\n"<img src=x onerror=alert(1)>",1,10\n', []);
    assert.equal(a.top[0].key, '<img src=x onerror=alert(1)>', 'returned as plain data, the page renders it as text');
  });

  it('caps the rows it reads', () => {
    const rows = ['Top queries,Clicks,Impressions'];
    for (let i = 0; i < 60_000; i++) rows.push(`q${i},1,2`);
    assert.ok(analyze(rows.join('\n'), []).rowCount <= 50_001);
  });
});
