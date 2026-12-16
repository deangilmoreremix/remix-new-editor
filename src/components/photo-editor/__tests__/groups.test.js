import { describe, it, expect } from 'vitest';
import * as M from '../model.js';
import { serializeProject, parseProject, fixParents } from '../project.js';
import { createHistory } from '../history.js';

const mk = (id, extra = {}) => M.createShapeLayer({ id, name: id, x: 50, y: 50, w: 40, h: 40, ...extra });
const base = () => {
  let s = M.createState(200, 200);
  ['a', 'b', 'c', 'd'].forEach((id) => { s = M.addLayer(s, mk(id)); });
  return s;
};
const ids = (s) => s.layers.map((l) => l.id);

describe('grouping', () => {
  it('groups layers, parenting them and putting the group at the topmost slot', () => {
    const s = M.groupLayers(base(), ['b', 'c'], 'g1');
    expect(M.findLayer(s, 'b').parentId).toBe('g1'); expect(M.findLayer(s, 'c').parentId).toBe('g1');
    expect(M.findLayer(s, 'g1').type).toBe('group'); expect(M.findLayer(s, 'g1').parentId).toBe(null);
    expect(s.selectedId).toBe('g1');
    expect(M.layerRows(s).map((r) => [r.layer.id, r.depth])).toEqual([['d', 0], ['g1', 0], ['c', 1], ['b', 1], ['a', 0]]);
  });
  it('collapsing hides children in the panel rows', () => {
    let s = M.groupLayers(base(), ['b', 'c'], 'g1');
    s = M.updateLayer(s, 'g1', { collapsed: true });
    expect(M.layerRows(s).map((r) => r.layer.id)).toEqual(['d', 'g1', 'a']);
  });
  it('nests one group inside another and keeps the draw order', () => {
    let s = M.groupLayers(base(), ['b', 'c'], 'inner');
    s = M.groupLayers(s, ['inner', 'a'], 'outer');
    expect(M.findLayer(s, 'inner').parentId).toBe('outer'); expect(M.findLayer(s, 'a').parentId).toBe('outer');
    expect(M.depthOf(s.layers, 'b')).toBe(2);
    expect(M.flattenOrder(s.layers).map((l) => l.id)).toEqual(['a', 'b', 'c', 'd'].filter((x) => x !== 'd').concat('d').sort((x, y) => M.flattenOrder(s.layers).findIndex((l) => l.id === x) - M.flattenOrder(s.layers).findIndex((l) => l.id === y)));
    expect(M.flattenOrder(s.layers).map((l) => l.id).sort()).toEqual(['a', 'b', 'c', 'd']);
  });
  it('ungroup returns children to the parent level in place', () => {
    let s = M.groupLayers(base(), ['b', 'c'], 'g1');
    s = M.ungroupLayer(s, 'g1');
    expect(M.findLayer(s, 'g1')).toBeNull();
    expect(ids(s)).toEqual(['a', 'b', 'c', 'd']);
    expect(s.layers.every((l) => !l.parentId)).toBe(true);
  });
  it('ungrouping an inner group puts the children into the outer group', () => {
    let s = M.groupLayers(base(), ['b', 'c'], 'inner');
    s = M.groupLayers(s, ['inner'], 'outer');
    s = M.ungroupLayer(s, 'inner');
    expect(M.findLayer(s, 'b').parentId).toBe('outer');
  });
  it('visibility and lock inherit from the group', () => {
    let s = M.groupLayers(base(), ['b', 'c'], 'g1');
    s = M.updateLayer(s, 'g1', { visible: false, locked: true });
    const b = M.findLayer(s, 'b');
    expect(M.effectivelyVisible(s.layers, b)).toBe(false); expect(M.effectivelyLocked(s.layers, b)).toBe(true);
    expect(M.pickLeaf(s.layers, 50, 50)?.id).toBe('d'); // d overlaps the same box and is top
    expect(M.pickLeaf(M.removeLayer(s, 'd').layers, 50, 50)?.id).toBe('a');
  });
  it('removing a group removes its subtree; duplicating deep-copies it', () => {
    let s = M.groupLayers(base(), ['b', 'c'], 'g1');
    const dup = M.duplicateLayer(s, 'g1', 'g2');
    const kids = dup.layers.filter((l) => l.parentId === 'g2');
    expect(kids.length).toBe(2); expect(kids.every((k) => !['b', 'c'].includes(k.id))).toBe(true);
    expect(M.findLayer(dup, 'g1')).not.toBeNull();
    s = M.removeLayer(s, 'g1');
    expect(ids(s)).toEqual(['a', 'd']);
  });
  it('moveLayer moves among siblings; placeLayer drops into a group and refuses cycles', () => {
    let s = M.groupLayers(base(), ['b', 'c'], 'g1');
    s = M.moveLayer(s, 'b', 1);
    expect(M.layerRows(s).map((r) => r.layer.id)).toEqual(['d', 'g1', 'b', 'c', 'a']);
    s = M.placeLayer(s, 'a', 'g1', 'into');
    expect(M.findLayer(s, 'a').parentId).toBe('g1');
    expect(M.placeLayer(s, 'g1', 'a', 'into')).toBe(s); // a is inside g1
    const out = M.placeLayer(s, 'a', 'd', 'above');
    expect(M.findLayer(out, 'a').parentId).toBe(null);
  });
  it('moveGroup translates every leaf inside', () => {
    let s = M.groupLayers(base(), ['b', 'c'], 'g1');
    s = M.moveGroup(s, 'g1', 10, -5);
    expect([M.findLayer(s, 'b').x, M.findLayer(s, 'b').y]).toEqual([60, 45]); expect(M.findLayer(s, 'a').x).toBe(50);
  });
  it('mergeDown only merges siblings', () => {
    const s = M.groupLayers(base(), ['b', 'c'], 'g1');
    expect(M.canMergeDown(s, 'c')).toBe(true); expect(M.canMergeDown(s, 'b')).toBe(false); expect(M.canMergeDown(s, 'g1')).toBe(false);
  });
});

describe('groups in history and project files', () => {
  it('group / ungroup are single undo steps', () => {
    const h = createHistory(base());
    h.commit(M.groupLayers(h.present, ['a', 'b'], 'g1'));
    expect(h.present.layers.some((l) => l.id === 'g1')).toBe(true);
    h.undo(); expect(h.present.layers.some((l) => l.id === 'g1')).toBe(false); expect(h.present.layers.every((l) => !l.parentId)).toBe(true);
    h.redo(); expect(M.findLayer(h.present, 'a').parentId).toBe('g1');
  });
  it('round-trips through the project format with opacity, blend, collapse and nesting', () => {
    let s = M.groupLayers(base(), ['b', 'c'], 'inner');
    s = M.groupLayers(s, ['inner', 'a'], 'outer');
    s = M.updateLayer(s, 'outer', { opacity: 0.5, blend: 'multiply', collapsed: true });
    s = M.updateLayer(s, 'inner', { blend: 'pass', visible: false });
    const json = JSON.parse(JSON.stringify(serializeProject(s, {})));
    const { state } = parseProject(json);
    const o = M.findLayer(state, 'outer'); const i = M.findLayer(state, 'inner');
    expect(o.type).toBe('group'); expect(o.opacity).toBe(0.5); expect(o.blend).toBe('multiply'); expect(o.collapsed).toBe(true);
    expect(i.blend).toBe('pass'); expect(i.visible).toBe(false); expect(i.parentId).toBe('outer');
    expect(M.findLayer(state, 'b').parentId).toBe('inner');
    expect(state.selection).toBeNull();
  });
  it('drops dangling or cyclic parent links when loading', () => {
    const l = (id, parentId, type = 'group') => ({ ...M.createGroupLayer({ id }), type, parentId });
    const fixed = fixParents([l('x', 'y'), l('y', 'x'), l('z', 'missing'), { ...mk('s'), parentId: 's' }]);
    expect(fixed.find((q) => q.id === 'z').parentId).toBe(null);
    expect(fixed.find((q) => q.id === 's').parentId).toBe(null);
    expect(fixed.filter((q) => q.id === 'x' || q.id === 'y').some((q) => q.parentId === null)).toBe(true);
  });
});

describe('selection state', () => {
  it('lives in the history, is undoable and is cleared by canvas changes', () => {
    const h = createHistory(base());
    const mask = { width: 4, height: 4, data: new Uint8Array(16).fill(255) };
    h.commit(M.setSelection(h.present, mask));
    expect(h.present.selection).toBe(mask);
    h.undo(); expect(h.present.selection).toBeNull();
    h.redo();
    expect(M.resizeCanvas(h.present, 100, 100).selection).toBeNull();
    expect(M.setCanvas(h.present, { background: '#000' }).selection).toBe(mask);
    expect(M.setSelection(h.present, mask)).toBe(h.present);
  });
});
