// @vitest-environment jsdom
// Every control of the 40-scenario picker and Library view has hover/keyboard help, like the rest of the studio.
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { ScenarioPicker } from '../ScenarioPicker';
import { SalesScenarioLibrary } from '../SalesScenarioLibrary';
import { annotateSmartSalesHelp, smartSalesHelp } from '../../../lib/help/smartSalesHelp.js';

afterEach(cleanup);

const untagged = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>('button, select, input, textarea, [role="tab"], summary')).filter((n) => !n.dataset.helpText).map((n) => `${n.tagName} ${n.id || n.getAttribute('aria-label') || n.textContent?.slice(0, 30) || n.getAttribute('value')}`);

describe('hover help for the sales scenarios', () => {
  it('has copy for each new label', () => {
    for (const label of ['Sales scenario', 'Industries (25)', 'Sales scenarios (40)', 'Search scenarios', 'Stage of selling', "The customer's business", 'Practise this', '$25,000', 'Training deal size (per month)']) {
      expect(smartSalesHelp(label), label).not.toBeNull();
    }
    expect(smartSalesHelp('$25,000')!.text).toMatch(/made-up/);
    expect(smartSalesHelp('$25,000')!.text).toMatch(/not a real price/);
  });

  it('tags every control of the picker, including the deal-size choices', () => {
    function Harness() {
      const [id, setId] = React.useState('close-25000');
      const [v, setV] = React.useState<number | null>(null);
      return <div data-root><ScenarioPicker idPrefix="fp" scenarioId={id} onScenarioChange={setId} dealValue={v} onDealValueChange={setV} selectClassName="x" /></div>;
    }
    const { container } = render(<Harness />);
    const root = container.querySelector('[data-root]') as HTMLElement;
    annotateSmartSalesHelp(root);
    expect(root.querySelectorAll('input[type="radio"]').length).toBe(4);
    expect(untagged(root)).toEqual([]);
  });

  it('tags every control of the Library scenario view', () => {
    const { container } = render(<div data-root><SalesScenarioLibrary onPractice={() => undefined} /></div>);
    const root = container.querySelector('[data-root]') as HTMLElement;
    annotateSmartSalesHelp(root);
    expect(root.querySelectorAll('[data-scenario-start]').length).toBe(40);
    expect(untagged(root)).toEqual([]);
    fireEvent.change(root.querySelector('#sl-category') as HTMLSelectElement, { target: { value: 'closing' } });
    annotateSmartSalesHelp(root);
    expect(untagged(root)).toEqual([]);
  });
});
