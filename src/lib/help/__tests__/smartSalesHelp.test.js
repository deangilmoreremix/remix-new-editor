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

describe('SmartSales hover help: every part of the studio', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  it('covers the numbered and dated labels by shape', () => {
    expect(smartSalesHelp('Module 3: Prospect research that produces an angle')?.name).toBe('Open lesson');
    expect(smartSalesHelp('Beginner · 2/8')?.name).toBe('Track');
    expect(smartSalesHelp('Evidence (3)')?.name).toBe('Evidence');
    expect(smartSalesHelp('Dec 21, 2026 · Dentists · 27')?.name).toBe('Choose a call');
    expect(smartSalesHelp('12/21/2026, 1:32:24 PM · Dentists · 27/100')?.name).toBe('Choose a call');
  });
  it('covers the hosted workspace, settings, progress and microphone controls', () => {
    for (const l of ['Start Advanced AI', 'Check connection', 'Use my SmartVideo OpenAI key for Advanced AI', 'Remove from Advanced AI', 'Download PDF report',
      'Download transcript (.txt)', 'Noise suppression', 'Echo cancellation', 'Auto gain', 'All screens', 'Show studio menu', 'Fullscreen', 'Reset filters', 'Leave call', 'Speak your reply']) {
      expect(smartSalesHelp(l), l).not.toBeNull();
    }
  });
  it('tags library filters, model choices and quiz answers by where they sit', () => {
    document.body.innerHTML = '<div><button data-practice-filter="objection">It is too expensive.</button><button data-practice-filter="stage">Closing</button>'
      + '<label><input type="radio" name="llm-model"><span>SmolLM2 135M</span></label><section data-section="knowledge-check"><button>Ask one short question</button></section>'
      + '<button>Totally unrelated</button></div>';
    expect(annotateSmartSalesHelp(document.body)).toBe(4);
    expect(document.querySelector('[data-practice-filter="objection"]').dataset.helpName).toBe('Filter by objection');
    expect(document.querySelector('input[name="llm-model"]').dataset.helpName).toBe('Choose a model');
    expect(document.querySelector('[data-section="knowledge-check"] button').dataset.helpName).toBe('Choose this answer');
  });
});
