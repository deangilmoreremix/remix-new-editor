// src/components/SmartSalesAcademy.js — SmartSales AI sales training academy.
//
// Contract (kept stable so SmartSalesPage.js and the content modules can be built independently):
//   export function SmartSalesAcademy({ onPractice } = {}) -> HTMLElement
//     `onPractice({ lessonId, track, practice })` is called when the learner asks to practise the lesson's scenario.
//   export const SMARTSALES_TRACKS = ['beginner', 'intermediate', 'advanced']
//   export function lessonProgress() -> plain object with the persisted progress
// The lesson content lives in src/data/smartsales/lessons.js (LESSONS).
//
// Completion and knowledge-check results are stored per lesson under `smartsales.academy.v1`. Storage is optional:
// reading, writing and clearing all fail soft so the academy still works in a locked-down browser or during SSR.
import { LESSONS } from '../data/smartsales/lessons.js';

export const SMARTSALES_TRACKS = ['beginner', 'intermediate', 'advanced'];

const STORAGE_KEY = 'smartsales.academy.v1';
const VERSION = 1;
const TRACK_LABELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const DIFFICULTY_LABELS = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

const LESSON_BY_ID = new Map(LESSONS.map((lesson) => [lesson.id, lesson]));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function percent(done, total) {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

function emptyState() {
  return { version: VERSION, completed: {}, checks: {}, activeTrack: SMARTSALES_TRACKS[0], activeLesson: null };
}

function safeStorage() {
  try {
    return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

function readState() {
  const state = emptyState();
  const storage = safeStorage();
  if (!storage) return state;
  let raw = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return state;
  }
  if (!raw) return state;
  let parsed = null;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return state;
  }
  if (!parsed || typeof parsed !== 'object') return state;
  const persistedCompleted = parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {};
  const persistedChecks = parsed.checks && typeof parsed.checks === 'object' ? parsed.checks : {};
  LESSONS.forEach((lesson) => {
    if (persistedCompleted[lesson.id]) state.completed[lesson.id] = true;
    if (persistedChecks[lesson.id]) state.checks[lesson.id] = true;
  });
  if (SMARTSALES_TRACKS.includes(parsed.activeTrack)) state.activeTrack = parsed.activeTrack;
  if (LESSON_BY_ID.has(parsed.activeLesson)) state.activeLesson = parsed.activeLesson;
  return state;
}

function saveState(state) {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // A full or disabled storage should not break the lesson the learner is reading.
  }
}

function clearState() {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}

function trackLessons(track) {
  return LESSONS.filter((lesson) => lesson.track === track);
}

function firstLessonInTrack(track) {
  return trackLessons(track)[0] || null;
}

function trackStats(track, state) {
  const lessons = trackLessons(track);
  const done = lessons.filter((lesson) => state.completed[lesson.id]).length;
  return { done, total: lessons.length, percent: percent(done, lessons.length) };
}

// Public helper: the persisted progress as a plain object, safe to read without mounting the academy.
export function lessonProgress() {
  const state = readState();
  const completed = LESSONS.filter((lesson) => state.completed[lesson.id]).map((lesson) => lesson.id);
  const checks = {};
  LESSONS.forEach((lesson) => {
    if (state.checks[lesson.id]) checks[lesson.id] = true;
  });
  const byTrack = {};
  SMARTSALES_TRACKS.forEach((track) => {
    byTrack[track] = trackStats(track, state);
  });
  return {
    completed,
    checks,
    byTrack,
    total: { completed: completed.length, total: LESSONS.length, percent: percent(completed.length, LESSONS.length) },
  };
}

export function SmartSalesAcademy({ onPractice = null } = {}) {
  const root = document.createElement('div');
  root.className = 'smartsales-academy flex min-w-0 flex-col gap-5 text-ss-ink';
  root.dataset.smartsalesAcademy = '';

  let state = readState();
  let activeTrack = state.activeTrack;
  let activeId = state.activeLesson;
  let feedback = null;

  function normalizeView() {
    const active = activeId ? LESSON_BY_ID.get(activeId) : null;
    if (active) activeTrack = active.track;
    if (!SMARTSALES_TRACKS.includes(activeTrack)) activeTrack = SMARTSALES_TRACKS[0];
    if (!active) activeId = firstLessonInTrack(activeTrack)?.id || null;
  }
  normalizeView();

  function rememberView() {
    state = { ...state, activeTrack, activeLesson: activeId };
    saveState(state);
  }

  function focusAfterRender(selector) {
    const target = root.querySelector(selector);
    if (target && typeof target.focus === 'function') target.focus();
  }

  function openTrack(track) {
    if (!SMARTSALES_TRACKS.includes(track)) return;
    activeTrack = track;
    const lessons = trackLessons(track);
    const resume = lessons.find((lesson) => !state.completed[lesson.id]) || lessons[0] || null;
    activeId = resume ? resume.id : null;
    feedback = null;
    rememberView();
    render();
    focusAfterRender(`[data-track="${track}"]`);
  }

  function openLesson(id) {
    if (!LESSON_BY_ID.has(id)) return;
    activeId = id;
    activeTrack = LESSON_BY_ID.get(id).track;
    feedback = null;
    rememberView();
    render();
    focusAfterRender('[data-lesson-title]');
  }

  function toggleComplete() {
    if (!activeId) return;
    const completed = { ...state.completed };
    if (completed[activeId]) delete completed[activeId];
    else completed[activeId] = true;
    state = { ...state, completed };
    saveState(state);
    render();
    focusAfterRender('[data-complete-toggle]');
  }

  function answerCheck(lesson, index) {
    const { options, answer } = lesson.knowledgeCheck;
    if (index < 0 || index >= options.length) return;
    const correct = options[index] === answer;
    if (correct && !state.checks[lesson.id]) {
      state = { ...state, checks: { ...state.checks, [lesson.id]: true } };
      saveState(state);
    }
    feedback = { lessonId: lesson.id, index, correct };
    render();
    focusAfterRender(`[data-option="${index}"]`);
  }

  function startPractice(lesson) {
    if (typeof onPractice !== 'function') return;
    onPractice({ lessonId: lesson.id, track: lesson.track, practice: { ...lesson.practice } });
  }

  function goNext(lesson) {
    if (lesson.next && LESSON_BY_ID.has(lesson.next)) openLesson(lesson.next);
  }

  function resetProgress() {
    clearState();
    state = emptyState();
    activeTrack = SMARTSALES_TRACKS[0];
    activeId = firstLessonInTrack(activeTrack)?.id || null;
    feedback = null;
    render();
    focusAfterRender('[data-lesson-id]');
  }

  function section(id, title) {
    const wrap = el('section', 'flex flex-col gap-2 border-t border-ss-line pt-4');
    wrap.dataset.section = id;
    const heading = el('h4', 'text-sm font-bold text-ss-brandtext', title);
    wrap.append(heading);
    return wrap;
  }

  function paragraphs(text, className = 'text-sm leading-relaxed text-ss-ink2') {
    return String(text)
      .split(/\n\n+/)
      .filter(Boolean)
      .map((paragraph) => el('p', className, paragraph));
  }

  function renderHeader() {
    const header = el('header', 'flex flex-col gap-3');
    const titleRow = el('div', 'flex flex-wrap items-start justify-between gap-3');
    const titles = el('div', 'flex min-w-0 flex-col gap-1');
    titles.append(
      el('h2', 'text-xl font-bold sm:text-2xl', 'SmartSales Academy'),
      el(
        'p',
        'text-sm text-ss-ink3',
        'Twenty-two practical modules on selling smart video and AI video services. Read the lesson, answer the check, then practise the scenario.',
      ),
    );
    const reset = el(
      'button',
      'self-start rounded-full border border-ss-line2 px-3 py-1.5 text-xs font-bold text-ss-ink2 transition-colors hover:border-ss-line2 hover:text-ss-ink',
      'Reset progress',
    );
    reset.type = 'button';
    reset.dataset.reset = '';
    reset.addEventListener('click', resetProgress);
    titleRow.append(titles, reset);

    const stats = trackStats(activeTrack, state);
    const overallDone = LESSONS.filter((lesson) => state.completed[lesson.id]).length;
    const progress = el('div', 'flex flex-col gap-2');
    progress.dataset.progress = '';
    const label = el(
      'div',
      'flex flex-wrap items-center justify-between gap-2 text-xs text-ss-ink3',
    );
    label.append(
      el('span', 'font-semibold text-ss-ink2', `${TRACK_LABELS[activeTrack]} track: ${stats.done} of ${stats.total} complete`),
    );
    label.append(el('span', '', `Academy total: ${overallDone} of ${LESSONS.length}`));
    const bar = el('div', 'h-2 w-full overflow-hidden rounded-full bg-ss-sunken');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', `${TRACK_LABELS[activeTrack]} track progress`);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(stats.total));
    bar.setAttribute('aria-valuenow', String(stats.done));
    bar.setAttribute('aria-valuetext', `${stats.done} of ${stats.total} ${TRACK_LABELS[activeTrack]} lessons complete`);
    const fill = el('div', 'h-full rounded-full bg-ss-action transition-[width] duration-300');
    fill.style.width = `${stats.percent}%`;
    bar.append(fill);
    progress.dataset.progressNow = String(stats.done);
    progress.dataset.progressTotal = String(stats.total);
    progress.append(label, bar);

    header.append(titleRow, progress);
    return header;
  }

  function renderTracks() {
    const nav = el('nav', 'flex flex-wrap gap-2');
    nav.setAttribute('aria-label', 'Academy tracks');
    SMARTSALES_TRACKS.forEach((track) => {
      const stats = trackStats(track, state);
      const selected = track === activeTrack;
      const button = el(
        'button',
        selected
          ? 'rounded-full border border-ss-action bg-ss-action/15 px-3 py-1.5 text-xs font-bold text-ss-brandtext'
          : 'rounded-full border border-ss-line px-3 py-1.5 text-xs font-bold text-ss-ink2 transition-colors hover:border-ss-line2 hover:text-ss-ink',
        `${TRACK_LABELS[track]} · ${stats.done}/${stats.total}`,
      );
      button.type = 'button';
      button.dataset.track = track;
      button.setAttribute('aria-pressed', String(selected));
      button.addEventListener('click', () => openTrack(track));
      nav.append(button);
    });
    return nav;
  }

  function renderLessonList() {
    const panel = el('div', 'min-w-0 rounded-2xl border border-ss-line bg-ss-surface p-2');
    const heading = el('h3', 'px-2 pb-2 pt-1 text-xs font-bold uppercase tracking-wide text-ss-ink3', `${TRACK_LABELS[activeTrack]} modules`);
    const list = el('ol', 'flex flex-col gap-1');
    list.setAttribute('aria-label', `${TRACK_LABELS[activeTrack]} modules`);
    trackLessons(activeTrack).forEach((lesson) => {
      const done = Boolean(state.completed[lesson.id]);
      const current = lesson.id === activeId;
      const item = el('li');
      const button = el(
        'button',
        current
          ? 'flex w-full items-start gap-3 rounded-xl bg-ss-sunken px-3 py-2 text-left text-sm font-semibold text-ss-ink'
          : 'flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left text-sm text-ss-ink2 transition-colors hover:bg-ss-sunken hover:text-ss-ink',
      );
      button.type = 'button';
      button.dataset.lessonId = lesson.id;
      if (current) button.setAttribute('aria-current', 'true');
      button.setAttribute(
        'aria-label',
        `Module ${lesson.number}: ${lesson.title}${done ? ' (completed)' : ''}`,
      );
      const tick = el(
        'span',
        done
          ? 'grid h-6 w-6 flex-none place-items-center rounded-full border border-ss-action text-xs font-bold text-ss-brandtext'
          : 'grid h-6 w-6 flex-none place-items-center rounded-full border border-ss-line2 text-xs text-ss-ink3',
        done ? '\u2713' : String(lesson.number),
      );
      tick.setAttribute('aria-hidden', 'true');
      tick.dataset.completed = String(done);
      const text = el('span', 'min-w-0 flex-1 break-words', lesson.title);
      button.append(tick, text);
      button.addEventListener('click', () => openLesson(lesson.id));
      item.append(button);
      list.append(item);
    });
    panel.append(heading, list);
    return panel;
  }

  function renderDetail(lesson) {
    if (!lesson) {
      const empty = el('div', 'rounded-2xl border border-ss-line bg-ss-surface p-6 text-sm text-ss-ink3');
      empty.textContent = 'No lessons in this track yet.';
      return empty;
    }
    const detail = el('article', 'min-w-0 rounded-2xl border border-ss-line bg-ss-surface p-4 sm:p-6');
    detail.dataset.lessonDetail = lesson.id;

    const heading = el('div', 'flex flex-col gap-1');
    heading.append(
      el('p', 'text-xs font-bold uppercase tracking-wide text-ss-ink3', `Module ${lesson.number} of ${LESSONS.length} · ${TRACK_LABELS[lesson.track]}`),
    );
    const title = el('h3', 'text-lg font-bold text-ss-ink sm:text-xl', lesson.title);
    title.id = 'smartsales-academy-lesson-title';
    title.dataset.lessonTitle = '';
    title.tabIndex = -1;
    heading.append(title, el('p', 'text-sm font-semibold text-ss-brandtext', lesson.objective));
    detail.append(heading);

    const lessonSection = section('lesson', 'The lesson');
    lessonSection.append(...paragraphs(lesson.lesson));
    detail.append(lessonSection);

    const exampleSection = section('example', 'Worked example');
    exampleSection.append(...paragraphs(lesson.example));
    detail.append(exampleSection);

    const scriptSection = section('script', 'Say it like this');
    const quote = el('blockquote', 'rounded-xl border-l-2 border-ss-action/70 bg-ss-surface px-4 py-3 text-sm italic leading-relaxed text-ss-ink2', lesson.script);
    scriptSection.append(quote);
    detail.append(scriptSection);

    const mistakesSection = section('mistakes', 'Common mistakes');
    const mistakesList = el('ul', 'flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed text-ss-ink2');
    lesson.mistakes.forEach((mistake) => mistakesList.append(el('li', '', mistake)));
    mistakesSection.append(mistakesList);
    detail.append(mistakesSection);

    const exerciseSection = section('exercise', 'Your exercise');
    exerciseSection.append(...paragraphs(lesson.exercise));
    detail.append(exerciseSection);

    const practiceSection = section('practice', 'Practice scenario');
    const facts = el('dl', 'grid grid-cols-1 gap-2 text-sm sm:grid-cols-3');
    [
      ['Industry', lesson.practice.industry.replace(/-/g, ' ')],
      ['Objection', lesson.practice.objection.replace(/-/g, ' ')],
      ['Difficulty', DIFFICULTY_LABELS[lesson.practice.difficulty] || lesson.practice.difficulty],
    ].forEach(([term, value]) => {
      const fact = el('div', 'rounded-xl bg-ss-surface px-3 py-2');
      fact.append(el('dt', 'text-xs uppercase tracking-wide text-ss-ink3', term), el('dd', 'font-semibold capitalize text-ss-ink2', value));
      facts.append(fact);
    });
    const practiceButton = el(
      'button',
      'mt-1 self-start rounded-full bg-ss-action px-4 py-2 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40',
      'Practise this scenario',
    );
    practiceButton.type = 'button';
    practiceButton.dataset.practice = '';
    if (typeof onPractice !== 'function') {
      practiceButton.disabled = true;
      practiceButton.title = 'Practice is unavailable outside the studio.';
    }
    practiceButton.addEventListener('click', () => startPractice(lesson));
    practiceSection.append(facts, practiceButton);
    detail.append(practiceSection);

    const evaluationSection = section('evaluation', 'How your practice call is graded');
    const evaluationList = el('ul', 'flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed text-ss-ink2');
    lesson.evaluation.forEach((criterion) => evaluationList.append(el('li', '', criterion)));
    evaluationSection.append(evaluationList);
    detail.append(evaluationSection);

    const checkSection = section('knowledge-check', 'Knowledge check');
    const check = lesson.knowledgeCheck;
    const question = el('p', 'text-sm font-semibold text-ss-ink', check.question);
    question.id = `smartsales-academy-question-${lesson.id}`;
    const options = el('div', 'flex flex-col gap-2');
    options.setAttribute('role', 'group');
    options.setAttribute('aria-labelledby', question.id);
    const mastered = Boolean(state.checks[lesson.id]);
    const answered = feedback && feedback.lessonId === lesson.id ? feedback : null;
    check.options.forEach((option, index) => {
      let className =
        'w-full rounded-xl border border-ss-line px-3 py-2 text-left text-sm text-ss-ink2 transition-colors hover:border-ss-line2 hover:text-ss-ink';
      if (answered && answered.index === index) {
        className = answered.correct
          ? 'w-full rounded-xl border border-ss-action bg-ss-action/10 px-3 py-2 text-left text-sm font-semibold text-ss-brandtext'
          : 'w-full rounded-xl border border-red-400/70 bg-red-400/10 px-3 py-2 text-left text-sm font-semibold text-ss-bad';
      }
      const button = el('button', className, option);
      button.type = 'button';
      button.dataset.option = String(index);
      if (answered) button.dataset.result = answered.correct && answered.index === index ? 'correct' : 'incorrect';
      button.addEventListener('click', () => answerCheck(lesson, index));
      options.append(button);
    });
    checkSection.append(question, options);

    const feedbackNode = el('div', 'flex flex-col gap-1');
    feedbackNode.dataset.checkFeedback = '';
    if (answered) {
      feedbackNode.dataset.state = answered.correct ? 'correct' : 'incorrect';
      feedbackNode.setAttribute('role', 'status');
      feedbackNode.append(
        el(
          'p',
          answered.correct ? 'text-sm font-bold text-ss-brandtext' : 'text-sm font-bold text-ss-bad',
          answered.correct ? 'Correct.' : 'Not quite. Try again.',
        ),
      );
    } else if (mastered) {
      feedbackNode.dataset.state = 'correct';
      feedbackNode.setAttribute('role', 'status');
      feedbackNode.append(el('p', 'text-sm font-bold text-ss-brandtext', 'Correct — you have already answered this one correctly.'));
    }
    if (answered || mastered) {
      const explanation = el('p', 'text-sm leading-relaxed text-ss-ink2', check.explanation);
      explanation.dataset.checkExplanation = '';
      feedbackNode.append(explanation);
    }
    checkSection.append(feedbackNode);
    detail.append(checkSection);

    const actions = el('div', 'mt-1 flex flex-col gap-2 border-t border-ss-line pt-4 sm:flex-row sm:items-center sm:justify-between');
    const complete = el(
      'button',
      state.completed[lesson.id]
        ? 'rounded-full border border-ss-action bg-ss-action/15 px-4 py-2 text-sm font-bold text-ss-brandtext'
        : 'rounded-full border border-ss-line2 px-4 py-2 text-sm font-bold text-ss-ink2 transition-colors hover:border-ss-line2 hover:text-ss-ink',
      state.completed[lesson.id] ? 'Completed \u2014 click to undo' : 'Mark lesson complete',
    );
    complete.type = 'button';
    complete.dataset.completeToggle = '';
    complete.setAttribute('aria-pressed', String(Boolean(state.completed[lesson.id])));
    complete.addEventListener('click', toggleComplete);

    const next = el(
      'button',
      'rounded-full bg-white px-4 py-2 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-ss-sunken disabled:text-ss-ink3',
      'Next lesson',
    );
    next.type = 'button';
    next.dataset.next = '';
    if (!lesson.next) {
      next.disabled = true;
      next.textContent = 'End of this track';
    }
    next.addEventListener('click', () => goNext(lesson));

    actions.append(complete, next);
    detail.append(actions);
    return detail;
  }

  function render() {
    const lesson = activeId ? LESSON_BY_ID.get(activeId) : null;
    const layout = el('div', 'grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]');
    layout.append(renderLessonList(), renderDetail(lesson));
    root.replaceChildren(renderHeader(), renderTracks(), layout);
  }

  render();
  return root;
}
