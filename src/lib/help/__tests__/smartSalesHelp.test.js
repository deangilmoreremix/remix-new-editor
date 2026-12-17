// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { SMARTSALES_HELP, smartSalesHelp, annotateSmartSalesHelp } from '../smartSalesHelp.js';
import { findHelp } from '../../../components/studio/tooltipLayer.js';

describe('SmartSales hover help', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  it('every entry has a name and text, and keys are already normalized', () => {
    for (const [k, v] of Object.entries(SMARTSALES_HELP)) {
      expect(v.name, k).toBeTruthy();
      expect(v.text.length, k).toBeGreaterThan(10);
      expect(k, k).toBe(k.toLowerCase().trim());
    }
  });
  it('looks copy up by label, ignoring case and a trailing ellipsis', () => {
    expect(smartSalesHelp('Start call')?.name).toBe('Start call');
    expect(smartSalesHelp('  Local AI… ')?.name).toBe('Local AI');
    expect(smartSalesHelp('nothing like this')).toBeNull();
  });
  it('tags buttons, tabs and labelled fields, and the tooltip layer then shows that copy', () => {
    document.body.innerHTML = '<div><button role="tab"><svg></svg><span>Academy</span></button><button>Start call</button>'
      + '<label><span>Industry</span><select><option>Dentists</option></select></label><button>Totally unrelated</button></div>';
    const n = annotateSmartSalesHelp(document.body);
    expect(n).toBe(3);
    const hit = findHelp(document.querySelector('button[role="tab"] span'));
    expect(hit?.entry.name).toBe('Academy');
    expect(hit?.entry.summary).toMatch(/lessons/i);
    expect(findHelp(document.querySelector('select'))?.entry.name).toBe('Industry');
    expect(document.body.querySelectorAll('button')[2].dataset.helpText).toBeUndefined();
  });
  it('leaves copy a view already wrote', () => {
    document.body.innerHTML = '<button data-help-text="Mine">Start call</button>';
    expect(annotateSmartSalesHelp(document.body)).toBe(0);
    expect(document.querySelector('button').dataset.helpText).toBe('Mine');
  });
});
