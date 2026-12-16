import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LESSONS } from '../data/smartsales/lessons.js';
import { SmartSalesAcademy, SMARTSALES_TRACKS, lessonProgress } from '../components/SmartSalesAcademy.js';

const STORAGE_KEY = 'smartsales.academy.v1';

const INDUSTRY_IDS = new Set([
  'dentists',
  'restaurants',
  'real-estate-agents',
  'chiropractors',
  'attorneys',
  'accountants',
  'roofing',
  'hvac',
  'plumbers',
  'electricians',
  'auto-dealerships',
  'auto-repair',
  'beauty-salons',
  'barbershops',
  'fitness-centers',
  'personal-trainers',
  'medical-spas',
  'landscaping',
  'cleaning',
  'e-commerce',
  'hotels',
  'insurance-agencies',
  'marketing-agencies',
  'coaches',
  'consultants',
]);

const OBJECTION_IDS = new Set([
  'too-expensive',
  'no-budget',
  'already-have-a-vendor',
  'send-me-info',
  'not-now',
  'need-to-think-about-it',
  'no-authority',
  'happy-with-current',
  'no-time',
  'diy-in-house',
  'results-uncertain',
  'contract-locked-in',
]);

function textOf(node) {
  return (node.textContent || '').replace(/\s+/g, ' ').trim();
}

function mount(onPractice) {
  const root = SmartSalesAcademy(onPractice ? { onPractice } : {});
  document.body.appendChild(root);
  return root;
}

function click(root, selector) {
  const node = root.querySelector(selector);
  expect(node, `missing ${selector}`).toBeTruthy();
  node.click();
  return node;
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '';
});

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
          expect(lesson.next, lesson.id).toBe(lessons[index + 1].id);
          expect(LESSONS.find((candidate) => candidate.id === lesson.next).track, lesson.id).toBe(track);
        }
      });
    }
  });
});

describe('SmartSalesAcademy UI', () => {
  it('renders the three tracks and opens on the first beginner module', () => {
    const root = mount();
    const tracks = [...root.querySelectorAll('[data-track]')];
    expect(tracks.map((node) => node.dataset.track)).toEqual(['beginner', 'intermediate', 'advanced']);
    expect(tracks.map(textOf)).toEqual(['Beginner · 0/8', 'Intermediate · 0/7', 'Advanced · 0/7']);
    expect(root.querySelector('[data-track="beginner"]').getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('[data-lesson-detail]').dataset.lessonDetail).toBe('l01');
    expect(root.querySelector('[data-lesson-id="l01"]').getAttribute('aria-current')).toBe('true');
    expect(root.querySelector('[data-lesson-id="l02"]').hasAttribute('aria-current')).toBe(false);
  });

  it('opens a module and shows every section of the lesson', () => {
    const root = mount();
    click(root, '[data-lesson-id="l05"]');
    const detail = root.querySelector('[data-lesson-detail]');
    expect(detail.dataset.lessonDetail).toBe('l05');
    const sections = [...detail.querySelectorAll('[data-section]')].map((node) => node.dataset.section);
    expect(sections).toEqual(['lesson', 'example', 'script', 'mistakes', 'exercise', 'practice', 'evaluation', 'knowledge-check']);
    const lesson = LESSONS.find((item) => item.id === 'l05');
    expect(textOf(detail.querySelector('[data-section="lesson"]'))).toContain(lesson.lesson.split(/\n\n+/)[0]);
    expect(detail.querySelectorAll('[data-section="mistakes"] li')).toHaveLength(lesson.mistakes.length);
    expect(detail.querySelectorAll('[data-section="evaluation"] li')).toHaveLength(lesson.evaluation.length);
    expect(textOf(detail.querySelector('[data-section="script"]'))).toContain(lesson.script);
    expect(textOf(detail.querySelector('[data-section="practice"]'))).toMatch(/hvac/);
    expect(textOf(detail.querySelector('[data-section="practice"]'))).toMatch(/send me info/);
    expect(detail.querySelector('[data-section="knowledge-check"]').querySelectorAll('[data-option]')).toHaveLength(
      lesson.knowledgeCheck.options.length,
    );
    expect(root.querySelector('[data-lesson-id="l05"]').getAttribute('aria-current')).toBe('true');
  });

  it('marks a knowledge check wrong, then right, with the explanation', () => {
    const root = mount();
    click(root, '[data-lesson-id="l03"]');
    const lesson = LESSONS.find((item) => item.id === 'l03');
    const wrongIndex = lesson.knowledgeCheck.options.findIndex((option) => option !== lesson.knowledgeCheck.answer);
    click(root, `[data-option="${wrongIndex}"]`);
    let feedback = root.querySelector('[data-check-feedback]');
    expect(feedback.dataset.state).toBe('incorrect');
    expect(textOf(feedback)).toContain('Not quite');
    expect(textOf(root.querySelector('[data-check-explanation]'))).toBe(lesson.knowledgeCheck.explanation);
    expect(lessonProgress().checks.l03).toBeUndefined();

    const rightIndex = lesson.knowledgeCheck.options.indexOf(lesson.knowledgeCheck.answer);
    click(root, `[data-option="${rightIndex}"]`);
    feedback = root.querySelector('[data-check-feedback]');
    expect(feedback.dataset.state).toBe('correct');
    expect(textOf(feedback)).toContain('Correct.');
    expect(textOf(root.querySelector('[data-check-explanation]'))).toBe(lesson.knowledgeCheck.explanation);
    expect(lessonProgress().checks.l03).toBe(true);
  });

  it('marks a module complete, updates the progress bar, and keeps the tick', () => {
    const root = mount();
    const bar = root.querySelector('[role="progressbar"]');
    expect(bar.getAttribute('aria-valuenow')).toBe('0');
    expect(bar.getAttribute('aria-label')).toBe('Beginner track progress');
    click(root, '[data-complete-toggle]');
    expect(root.querySelector('[data-lesson-id="l01"] [data-completed]').dataset.completed).toBe('true');
    expect(root.querySelector('[data-complete-toggle]').getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('1');
    expect(root.querySelector('[role="progressbar"]').getAttribute('aria-valuemax')).toBe('8');
    expect(textOf(root.querySelector('[data-progress]'))).toContain('Beginner track: 1 of 8 complete');
    expect(lessonProgress().completed).toEqual(['l01']);
    expect(lessonProgress().byTrack.beginner).toEqual({ done: 1, total: 8, percent: 13 });
    click(root, '[data-complete-toggle]');
    expect(lessonProgress().completed).toEqual([]);
  });

  it('persists completion and knowledge checks across a remount', () => {
    const first = mount();
    click(first, '[data-complete-toggle]');
    const lesson = LESSONS[0];
    const rightIndex = lesson.knowledgeCheck.options.indexOf(lesson.knowledgeCheck.answer);
    click(first, `[data-option="${rightIndex}"]`);
    first.remove();

    const second = mount();
    expect(second.querySelector('[data-lesson-id="l01"] [data-completed]').dataset.completed).toBe('true');
    expect(second.querySelector('[data-complete-toggle]').getAttribute('aria-pressed')).toBe('true');
    expect(second.querySelector('[data-check-feedback]').dataset.state).toBe('correct');
    expect(textOf(second.querySelector('[data-check-feedback]'))).toContain('already answered');
    expect(lessonProgress().total).toEqual({ completed: 1, total: 22, percent: 5 });
  });

  it('fires onPractice with the lesson, track and practice scenario', () => {
    const onPractice = vi.fn();
    const root = mount(onPractice);
    click(root, '[data-practice]');
    expect(onPractice).toHaveBeenCalledTimes(1);
    expect(onPractice).toHaveBeenCalledWith({
      lessonId: 'l01',
      track: 'beginner',
      practice: { industry: 'accountants', objection: 'not-now', difficulty: 'easy' },
    });
  });

  it('navigates to the next lesson and stops at the end of a track', () => {
    const root = mount();
    click(root, '[data-next]');
    expect(root.querySelector('[data-lesson-detail]').dataset.lessonDetail).toBe('l02');
    click(root, '[data-track="advanced"]');
    expect(root.querySelector('[data-lesson-detail]').dataset.lessonDetail).toBe('l16');
    click(root, '[data-lesson-id="l22"]');
    const next = root.querySelector('[data-next]');
    expect(next.disabled).toBe(true);
    expect(textOf(next)).toBe('End of this track');
  });

  it('switches tracks and keeps per-track progress separate', () => {
    const root = mount();
    click(root, '[data-complete-toggle]');
    click(root, '[data-track="intermediate"]');
    expect(root.querySelector('[data-track="intermediate"]').getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('[data-lesson-detail]').dataset.lessonDetail).toBe('l09');
    expect(root.querySelector('[role="progressbar"]').getAttribute('aria-valuemax')).toBe('7');
    expect(textOf(root.querySelector('[data-progress]'))).toContain('Intermediate track: 0 of 7 complete');
    click(root, '[data-track="beginner"]');
    expect(root.querySelector('[role="progressbar"]').getAttribute('aria-valuenow')).toBe('1');
    expect(root.querySelector('[data-lesson-id="l01"] [data-completed]').dataset.completed).toBe('true');
  });

  it('resets progress and clears storage', () => {
    const root = mount();
    click(root, '[data-complete-toggle]');
    expect(localStorage.getItem(STORAGE_KEY)).toBeTruthy();
    click(root, '[data-reset]');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(lessonProgress().completed).toEqual([]);
    expect(lessonProgress().total.completed).toBe(0);
    expect(root.querySelector('[data-lesson-id="l01"] [data-completed]').dataset.completed).toBe('false');
    expect(root.querySelector('[data-complete-toggle]').getAttribute('aria-pressed')).toBe('false');
  });

  it('uses real buttons and a focusable heading for keyboard use', () => {
    const root = mount();
    const controls = [...root.querySelectorAll('button, [role="progressbar"]')];
    expect(controls.length).toBeGreaterThan(10);
    root.querySelectorAll('button').forEach((button) => {
      expect(button.tagName).toBe('BUTTON');
      expect(button.getAttribute('type')).toBe('button');
    });
    const title = root.querySelector('[data-lesson-title]');
    expect(title.tagName).toBe('H3');
    expect(title.getAttribute('tabindex')).toBe('-1');
    click(root, '[data-lesson-id="l02"]');
    expect(document.activeElement).toBe(root.querySelector('[data-lesson-title]'));
  });

  it('still renders when localStorage is unavailable or throws', () => {
    const original = globalThis.localStorage;
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    globalThis.localStorage = throwing;
    try {
      const root = mount();
      expect(root.querySelector('[data-lesson-detail]').dataset.lessonDetail).toBe('l01');
      expect(() => click(root, '[data-complete-toggle]')).not.toThrow();
      expect(root.querySelector('[data-lesson-id="l01"] [data-completed]').dataset.completed).toBe('true');
      expect(() => click(root, '[data-reset]')).not.toThrow();
      expect(lessonProgress().total.completed).toBe(0);
    } finally {
      globalThis.localStorage = original;
    }
  });
});
