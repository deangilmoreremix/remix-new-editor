import { describe, it, expect } from 'vitest';
import { SHAPES, POSITIONS, presetLayout, layoutPreset, clampLayout, dragLayout, resizeLayout, layoutBox, shapeRadius, shapeId, MIN_SIZE, MAX_SIZE } from '../presenterLayout.js';
import { bubbleBox, WIDTH, HEIGHT } from '../composeBoth.jsx';

describe('presenter window layout', () => {
  it('the default is exactly where the bubble always was (bottom-left, 20% wide, 3% margin)', () => {
    const box = layoutBox(presetLayout('bottom-left'), WIDTH, HEIGHT);
    expect(box).toEqual({ size: Math.round(WIDTH * 0.2), left: Math.round(WIDTH * 0.03), bottom: Math.round(WIDTH * 0.03) });
    expect(bubbleBox(0)).toEqual({ size: box.size, left: box.left, bottom: box.bottom });
    expect(bubbleBox(0, presetLayout('bottom-left'))).toEqual(bubbleBox(0));
  });

  it('has corner and centre presets that stay inside the frame', () => {
    for (const { id } of POSITIONS) {
      const l = presetLayout(id, 0.3);
      expect(l.left).toBeGreaterThanOrEqual(0);
      expect(l.left + l.size).toBeLessThanOrEqual(1.0001);
      expect(l.bottom).toBeGreaterThanOrEqual(0);
      expect(l.bottom + l.size * (16 / 9)).toBeLessThanOrEqual(1.0001);
      expect(layoutPreset(l)).toBe(id);
    }
    expect(presetLayout('top-right').left).toBeGreaterThan(presetLayout('top-left').left);
    expect(presetLayout('top-left').bottom).toBeGreaterThan(presetLayout('bottom-left').bottom);
  });

  it('dragging moves it, clamped to the frame; a dragged position is "custom"', () => {
    const start = presetLayout('bottom-left');
    const moved = dragLayout(start, 0.2, -0.1);
    expect(moved.left).toBeCloseTo(start.left + 0.2);
    expect(moved.bottom).toBeCloseTo(start.bottom + 0.1);
    expect(layoutPreset(moved)).toBe('');
    const far = dragLayout(start, 5, 5);
    expect(far.left).toBeCloseTo(1 - start.size);
    expect(far.bottom).toBe(0);
  });

  it('resizing keeps the top-left corner and respects the size limits', () => {
    const start = presetLayout('top-left', 0.2);
    const topEdge = start.bottom + start.size * (16 / 9);
    const bigger = resizeLayout(start, 0.1);
    expect(bigger.size).toBeCloseTo(0.3);
    expect(bigger.bottom + bigger.size * (16 / 9)).toBeCloseTo(topEdge);
    expect(resizeLayout(start, 9).size).toBe(MAX_SIZE);
    expect(resizeLayout(start, -9).size).toBe(MIN_SIZE);
    expect(clampLayout({ size: NaN, left: NaN, bottom: NaN }).size).toBe(0.2);
  });

  it('circle, rounded and square frames', () => {
    expect(SHAPES.map((s) => s.id)).toEqual(['circle', 'rounded', 'rect']);
    expect(shapeRadius('circle', 400)).toBe('50%');
    expect(shapeRadius('rounded', 400)).toBe(40);
    expect(shapeRadius('rect', 400)).toBe(0);
    expect(shapeId('triangle')).toBe('circle');
    expect(shapeId('rounded')).toBe('rounded');
  });

  it('the composition uses the chosen place, and a spotlight still grows from it', () => {
    const topRight = presetLayout('top-right', 0.25);
    const rest = bubbleBox(0, topRight);
    expect(rest.size).toBe(Math.round(WIDTH * 0.25));
    expect(rest.left).toBeGreaterThan(WIDTH / 2);
    expect(rest.bottom).toBeGreaterThan(HEIGHT / 2);
    const full = bubbleBox(1, topRight);
    expect(full.size).toBeGreaterThan(rest.size);
    expect(Math.abs(full.left + full.size / 2 - WIDTH / 2)).toBeLessThanOrEqual(1);
  });
});

describe('presenter place is kept per studio (VO-06)', () => {
  const mem = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
  it('saving in one studio does not move the window in another', async () => {
    const { loadPresenter, savePresenter } = await import('../presenterLayout.js');
    const st = mem();
    savePresenter({ shape: 'rect', layout: { size: 0.3, left: 0.5, bottom: 0.1 } }, st, 'outreach');
    expect(loadPresenter(st, 16 / 9, 'outreach').shape).toBe('rect');
    expect(loadPresenter(st, 16 / 9, 'timeline').shape).toBe('circle');
    expect(loadPresenter(st, 16 / 9, '').shape).toBe('circle');
  });
  it('a studio starts from the older shared value without losing or changing it', async () => {
    const { loadPresenter, savePresenter } = await import('../presenterLayout.js');
    const st = mem();
    savePresenter({ shape: 'rounded', layout: { size: 0.25, left: 0.4, bottom: 0.2 } }, st); // the old shared key
    const before = st.m.get('recorder-presenter');
    expect(loadPresenter(st, 16 / 9, 'outreach').shape).toBe('rounded');
    savePresenter({ shape: 'circle', layout: { size: 0.2, left: 0.03, bottom: 0.05 } }, st, 'outreach');
    expect(st.m.get('recorder-presenter')).toBe(before); // untouched
    expect(loadPresenter(st, 16 / 9, 'timeline').shape).toBe('rounded'); // another studio still sees the old value
  });
});
