// Ported from the reference implementation's academy and practice-library data tests (remix-new-editor PR #552).
// Lesson practice ids were reconciled with industries.js, so the id checks below resolve against the real data.
import { describe, expect, it } from 'vitest';
import { LESSONS } from '../lessons.js';
import { INDUSTRIES, OBJECTIONS } from '../industries.js';

const SMARTSALES_TRACKS = ['beginner', 'intermediate', 'advanced'];
const INDUSTRY_IDS = new Set(INDUSTRIES.map((industry) => industry.id));
const OBJECTION_IDS = new Set(OBJECTIONS.map((objection) => objection.id));
const USER_TITLES = [
  'Sales fundamentals', 'ideal customers', 'Prospect research', 'Cold calling', 'Cold email', 'Personalized video outreach',
  'Discovery calls', 'Asking better questions', 'business problem', 'Presenting solutions', 'Value-based selling', 'Pricing',
  'objections', 'Negotiation', 'Closing', 'Following up', 'Upselling', 'recurring revenue', 'agencies', 'Selling software',
  'SmartVideo as a reseller', 'white-label',
];

const REQUIRED_INDUSTRY_IDS = [
  'dentists',
  'restaurants',
  'real-estate-agents',
  'chiropractors',
  'attorneys',
  'accountants',
  'roofing-companies',
  'hvac-companies',
  'plumbers',
  'electricians',
  'auto-dealerships',
  'auto-repair-businesses',
  'beauty-salons',
  'barbershops',
  'fitness-centers',
  'personal-trainers',
  'medical-spas',
  'landscaping-companies',
  'cleaning-companies',
  'e-commerce-businesses',
  'hotels',
  'insurance-agencies',
  'marketing-agencies',
  'coaches',
  'consultants',
];

const REQUIRED_OBJECTION_IDS = [
  'too-expensive',
  'no-budget',
  'already-using-another-provider',
  'send-me-information',
  'need-to-think-about-it',
  'need-to-speak-to-my-partner',
  'no-time',
  'bad-previous-experience',
  'concerned-about-results',
  'interested-but-not-ready',
  'dont-understand-the-value',
  'can-i-do-this-myself',
];

const filled = (value) => typeof value === 'string' && value.trim().length > 0;
const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

describe('SmartSales academy lesson data', () => {
  it('has all 22 modules with sequential ids and numbers', () => {
    expect(LESSONS).toHaveLength(22);
    expect(LESSONS.map((lesson) => lesson.id)).toEqual(Array.from({ length: 22 }, (_, i) => `l${String(i + 1).padStart(2, '0')}`));
    expect(LESSONS.map((lesson) => lesson.number)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
    expect(new Set(LESSONS.map((lesson) => lesson.id)).size).toBe(22);
    expect(new Set(LESSONS.map((lesson) => lesson.title)).size).toBe(22);
  });

  it('fills every contract field with real content', () => {
    for (const lesson of LESSONS) {
      expect(typeof lesson.title, lesson.id).toBe('string');
      expect(lesson.title.trim().length, lesson.id).toBeGreaterThan(8);
      expect(typeof lesson.objective, lesson.id).toBe('string');
      expect(lesson.objective.trim().length, lesson.id).toBeGreaterThan(20);
      expect(lesson.objective.trim().endsWith('.'), lesson.id).toBe(true);
      expect(typeof lesson.example, lesson.id).toBe('string');
      expect(lesson.example.trim().length, lesson.id).toBeGreaterThan(200);
      expect(typeof lesson.script, lesson.id).toBe('string');
      expect(lesson.script.trim().length, lesson.id).toBeGreaterThan(80);
      expect(typeof lesson.exercise, lesson.id).toBe('string');
      expect(lesson.exercise.trim().length, lesson.id).toBeGreaterThan(80);
      expect(Array.isArray(lesson.evaluation), lesson.id).toBe(true);
      expect(lesson.evaluation.length, lesson.id).toBeGreaterThanOrEqual(3);
      expect(lesson.mistakes.length, lesson.id).toBeGreaterThanOrEqual(4);
      expect(lesson.mistakes.length, lesson.id).toBeLessThanOrEqual(6);
      for (const field of ['title', 'objective', 'lesson', 'example', 'script', 'exercise']) {
        expect(lesson[field].trim().length, `${lesson.id}.${field}`).toBeGreaterThan(0);
      }
      for (const item of [...lesson.mistakes, ...lesson.evaluation]) {
        expect(typeof item, lesson.id).toBe('string');
        expect(item.trim().length, lesson.id).toBeGreaterThan(15);
      }
    }
  });

  it('writes several substantive paragraphs per lesson and no placeholder text', () => {
    for (const lesson of LESSONS) {
      expect(lesson.lesson.trim().length, `${lesson.id} lesson length`).toBeGreaterThan(800);
      const paragraphs = lesson.lesson.split(/\n\n+/).filter(Boolean);
      expect(paragraphs.length, `${lesson.id} paragraphs`).toBeGreaterThanOrEqual(3);
      expect(paragraphs.every((paragraph) => paragraph.trim().length > 80), `${lesson.id} short paragraph`).toBe(true);
      const haystack = JSON.stringify(lesson).toLowerCase();
      expect(haystack, lesson.id).not.toMatch(/\blorem ipsum\b|\bcoming soon\b|\btbd\b|\bplaceholder text\b|\binsert (text|content) here\b/);
    }
  });

  it('points every practice scenario at a real vertical and a standard objection', () => {
    for (const lesson of LESSONS) {
      const { industry, objection, difficulty } = lesson.practice;
      expect(industry, lesson.id).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
      expect(INDUSTRY_IDS.has(industry), `${lesson.id} industry ${industry}`).toBe(true);
      expect(OBJECTION_IDS.has(objection), `${lesson.id} objection ${objection}`).toBe(true);
      expect(['easy', 'medium', 'hard'], lesson.id).toContain(difficulty);
    }
  });

  it('has one unambiguous knowledge check per module', () => {
    for (const lesson of LESSONS) {
      const { question, options, answer, explanation } = lesson.knowledgeCheck;
      expect(question.trim().length, lesson.id).toBeGreaterThan(15);
      expect(Array.isArray(options), lesson.id).toBe(true);
      expect(options.length, lesson.id).toBeGreaterThanOrEqual(3);
      expect(options.length, lesson.id).toBeLessThanOrEqual(5);
      expect(new Set(options).size, `${lesson.id} duplicate options`).toBe(options.length);
      expect(options, `${lesson.id} answer missing`).toContain(answer);
      expect(options.filter((option) => option === answer), lesson.id).toHaveLength(1);
      expect(explanation.trim().length, lesson.id).toBeGreaterThan(60);
    }
  });

  it('keeps three non-empty contiguous tracks in the promised order', () => {
    expect(SMARTSALES_TRACKS).toEqual(['beginner', 'intermediate', 'advanced']);
    const byTrack = SMARTSALES_TRACKS.map((track) => LESSONS.filter((lesson) => lesson.track === track));
    expect(byTrack.map((lessons) => lessons.length)).toEqual([8, 7, 7]);
    expect(byTrack.map((lessons) => lessons.map((lesson) => lesson.number))).toEqual([
      [1, 2, 3, 4, 5, 6, 7, 8],
      [9, 10, 11, 12, 13, 14, 15],
      [16, 17, 18, 19, 20, 21, 22],
    ]);
    const trackOrder = LESSONS.map((lesson) => lesson.track);
    expect(trackOrder).toEqual([
      ...Array(8).fill('beginner'),
      ...Array(7).fill('intermediate'),
      ...Array(7).fill('advanced'),
    ]);
  });

  it('chains next within a track and ends each track with null', () => {
    for (const track of SMARTSALES_TRACKS) {
      const lessons = LESSONS.filter((lesson) => lesson.track === track);
      lessons.forEach((lesson, index) => {
        const isLast = index === lessons.length - 1;
        if (isLast) {
          expect(lesson.next, lesson.id).toBeNull();
        } else {
          expect(lesson.next, lesson.id).toBe(lessons[index + 1]!.id);
          expect(LESSONS.find((candidate) => candidate.id === lesson.next)!.track, lesson.id).toBe(track);
        }
      });
    }
  });
});

describe('practice library data: 25 industries', () => {
  it('has exactly 25 industries with unique kebab-case ids matching the required verticals', () => {
    expect(INDUSTRIES).toHaveLength(25);
    const ids = INDUSTRIES.map((industry) => industry.id);
    expect(new Set(ids).size).toBe(25);
    expect([...ids].sort()).toEqual([...REQUIRED_INDUSTRY_IDS].sort());
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    for (const { id, name } of INDUSTRIES) {
      expect(filled(id)).toBe(true);
      expect(filled(name), `name for ${id}`).toBe(true);
    }
  });

  it('fills every required field, including the hidden brief and a USD price band', () => {
    for (const industry of INDUSTRIES) {
      const where = industry.id;
      expect(filled(industry.name), `name ${where}`).toBe(true);
      expect(filled(industry.description), `description ${where}`).toBe(true);
      expect(filled(industry.buyer), `buyer ${where}`).toBe(true);
      expect(filled(industry.offer), `offer ${where}`).toBe(true);
      expect(industry.offer, `price band ${where}`).toMatch(/\$\d/);
      expect(filled(industry.scenario?.context), `context ${where}`).toBe(true);
      expect(filled(industry.scenario?.goal), `goal ${where}`).toBe(true);
      expect(filled(industry.scenario?.openingLine), `openingLine ${where}`).toBe(true);
      expect(['beginner', 'intermediate', 'advanced'], `difficulty ${where}`).toContain(industry.scenario.difficulty);
      expect(['opening', 'discovery', 'presentation', 'objection-handling', 'pricing', 'closing'], `stage ${where}`)
        .toContain(industry.scenario.stage);
      const brief = industry.scenario.hiddenBrief;
      expect(brief, `hiddenBrief ${where}`).toBeTruthy();
      expect(filled(brief.budget), `budget ${where}`).toBe(true);
      expect(filled(brief.decisionMaker), `decisionMaker ${where}`).toBe(true);
      expect(filled(brief.realObjection), `realObjection ${where}`).toBe(true);
      expect(filled(brief.whatGetsYes), `whatGetsYes ${where}`).toBe(true);
    }
  });

  it('gives every industry 4-6 specific pain points and 3-5 objections that resolve', () => {
    for (const industry of INDUSTRIES) {
      expect(industry.painPoints.length, `painPoints ${industry.id}`).toBeGreaterThanOrEqual(4);
      expect(industry.painPoints.length, `painPoints ${industry.id}`).toBeLessThanOrEqual(6);
      for (const pain of industry.painPoints) expect(filled(pain), `pain ${industry.id}`).toBe(true);
      expect(industry.objections.length, `objections ${industry.id}`).toBeGreaterThanOrEqual(3);
      expect(industry.objections.length, `objections ${industry.id}`).toBeLessThanOrEqual(5);
      expect(new Set(industry.objections).size, `unique objections ${industry.id}`).toBe(industry.objections.length);
      for (const objectionId of industry.objections) {
        expect(OBJECTION_IDS.has(objectionId), `${industry.id} -> ${objectionId}`).toBe(true);
      }
    }
  });

  it('marks every industry as simulated practice material', () => {
    for (const industry of INDUSTRIES) expect(industry.simulated).toBe(true);
  });
});

describe('practice library data: 12 objections', () => {
  it('has exactly the 12 required objections with unique ids', () => {
    expect(OBJECTIONS).toHaveLength(12);
    expect(OBJECTIONS.map((objection) => objection.id).sort()).toEqual([...REQUIRED_OBJECTION_IDS].sort());
    expect(new Set(OBJECTIONS.map((objection) => objection.id)).size).toBe(12);
  });

  it('fills the label, hidden reason, rebuttal and next question for every objection', () => {
    for (const objection of OBJECTIONS) {
      expect(filled(objection.label), `label ${objection.id}`).toBe(true);
      expect(filled(objection.why), `why ${objection.id}`).toBe(true);
      expect(filled(objection.rebuttal), `rebuttal ${objection.id}`).toBe(true);
      expect(filled(objection.question), `question ${objection.id}`).toBe(true);
      expect(objection.question.trim().endsWith('?'), `question mark ${objection.id}`).toBe(true);
    }
    expect(new Set(OBJECTIONS.map((objection) => objection.label)).size).toBe(12);
  });

  it('does not restate the same rebuttal idea twice', () => {
    const rebuttals = OBJECTIONS.map((objection) => normalize(objection.rebuttal));
    expect(new Set(rebuttals).size).toBe(12);
  });
});

describe('reconciled to the requested 22-module list', () => {
  it('has the 22 requested module titles in order', () => {
    expect(LESSONS).toHaveLength(22);
    USER_TITLES.forEach((fragment, i) => {
      expect(LESSONS[i].title.toLowerCase(), `module ${i + 1}`).toContain(fragment.toLowerCase());
    });
  });
  it('has 25 industries x 12 objections of simulated content, and every lesson practice id resolves', () => {
    expect(INDUSTRIES).toHaveLength(25);
    expect(OBJECTIONS).toHaveLength(12);
    for (const lesson of LESSONS) {
      expect(INDUSTRY_IDS.has(lesson.practice.industry), lesson.id).toBe(true);
      expect(OBJECTION_IDS.has(lesson.practice.objection), lesson.id).toBe(true);
    }
  });
});
