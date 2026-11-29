// @vitest-environment jsdom
// A setting with a list of allowed values is a choice, and keeps its own type when picked.
import { describe, test, expect } from 'vitest';
import { ControlGenerator } from '../lib/controls/ControlGenerator.js';
import { ValidatedState } from '../lib/controls/ValidatedState.js';

const render = (inputs) => {
  const state = new ValidatedState('m');
  const container = document.createElement('div');
  new ControlGenerator().renderInto({ id: 'm', inputs }, state, container, {});
  return { state, container };
};

describe('choices in the generic control engine', () => {
  test('a string setting with an enum is a dropdown, not a text box', () => {
    const langs = Array.from({ length: 12 }, (_, i) => `Lang${i}`);
    const { container } = render({ language: { type: 'string', title: 'Language', enum: langs, default: 'Lang0' } });
    expect(container.querySelector('select')).toBeTruthy();
    expect(container.querySelector('input[type="text"]')).toBeNull();
    expect([...container.querySelectorAll('option')].map((o) => o.value)).toEqual(langs);
  });

  test('a short list is a row of buttons', () => {
    const { container } = render({ mode: { type: 'string', title: 'Mode', enum: ['animate', 'replace'], default: 'animate' } });
    expect([...container.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['animate', 'replace']);
    expect(container.querySelector('input[type="text"]')).toBeNull();
  });

  test('a numeric choice keeps its type (4, not "4"), in a dropdown or as buttons', () => {
    const big = render({ rate: { type: 'integer', title: 'Rate', enum: [1, 2, 3, 4, 5, 6, 7, 8], default: 2 } });
    const select = big.container.querySelector('select');
    select.value = '4';
    select.dispatchEvent(new Event('change'));
    expect(big.state.getValue('rate')).toBe(4);

    const small = render({ factor: { type: 'integer', title: 'Factor', enum: [1, 2, 4], default: 2 } });
    [...small.container.querySelectorAll('button')].find((b) => b.textContent === '4').click();
    expect(small.state.getValue('factor')).toBe(4);
  });

  test('a plain string, a number and a boolean are unchanged', () => {
    const { container } = render({
      title: { type: 'string', title: 'Title' },
      n: { type: 'integer', title: 'N', minValue: 0, maxValue: 5 },
      on: { type: 'boolean', title: 'On' },
    });
    expect(container.querySelector('input[type="text"]')).toBeTruthy();
    expect(container.querySelector('input[type="number"]')).toBeTruthy();
    expect(container.querySelector('select')).toBeNull();
  });
});
