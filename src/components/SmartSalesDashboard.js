// SmartSalesDashboard.js — the customer-facing coaching dashboard (SmartSales AI, fourth studio tab).
//
// Contract:
//   export function SmartSalesDashboard({ fetchImpl, onPractice } = {}) -> HTMLElement
//     Fetches GET {VITE_SMARTSALES_URL}/api/host/training-summary with the pod session cookie, renders the figures, the
//     skill categories, the academy progress stored in this browser and deterministic next exercises.
//     `onPractice({ scenarioId?, industryId?, objectionId?, difficulty?, lessonId?, source: 'dashboard' })` starts a call.
//
// The endpoint is session-authenticated and may answer with the app's login page (no session yet): that is a locked state,
// never an error, and never an iframe. When the answer carries no calls the dashboard shows the empty state; it never
// invents a number to fill a card.
import { smartsalesOrigin } from './SmartSalesPage.js';
import { lessonProgress } from './SmartSalesAcademy.js';
import { LESSONS } from '../data/smartsales/lessons.js';
import { INDUSTRIES } from '../data/smartsales/industries.js';

const SUMMARY_PATH = '/api/host/training-summary';
const STYLE_ID = 'smartsales-dashboard-styles';
const EVALUATION_NOTE = 'Scores are training evaluations, not performance reviews.';
const LOADING_TEXT = 'Loading your training summary…';
const EMPTY_TEXT = 'No practice calls yet';
const TRACK_LABELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const DIRECTION_WORDS = { up: 'improving', down: 'slipping', flat: 'holding steady' };

// Which practice-library stage trains a scorecard criterion. Custom scorecard keys have no stage: the next uncompleted
// lesson is the fallback there, so a recommendation is always grounded in data the app and the academy actually have.
const STAGE_FOR_CATEGORY = {
  opening: 'opening',
  discovery: 'discovery',
  questions: 'discovery',
  listening: 'discovery',
  objections: 'objection-handling',
  value: 'presentation',
  pricing: 'pricing',
  closing: 'closing',
};

const STYLE = `
.ssd{position:relative;flex:1;min-height:0;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:14px;background:#0b0b0e;color:#fafafa}
.ssd *{box-sizing:border-box}
.ssd h2,.ssd h3,.ssd p{margin:0}
.ssd-head{display:flex;flex-direction:column;gap:4px}
.ssd-title{font-size:20px;font-weight:700}
.ssd-sub{color:#a1a1aa;font-size:13px;line-height:1.5}
.ssd-note{color:#71717a;font-size:11.5px;line-height:1.5}
.ssd-note strong{color:#a1a1aa;font-weight:600}
.ssd-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0}
@media (min-width:760px){.ssd-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}}
.ssd-kpi{border:1px solid #27272a;border-radius:14px;background:#0e0e12;padding:12px;min-width:0}
.ssd-kpi dt{color:#a1a1aa;font-size:11.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
.ssd-kpi dd{margin:6px 0 0;font-size:24px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.ssd-kpi dd span{font-size:12px;color:#71717a;font-weight:600}
.ssd-kpi small{display:block;margin-top:4px;color:#71717a;font-size:11.5px;line-height:1.4;overflow-wrap:anywhere}
.ssd-section{display:flex;flex-direction:column;gap:8px}
.ssd-section h3{font-size:13px;font-weight:600;color:#a1a1aa;letter-spacing:.04em;text-transform:uppercase}
.ssd-cats{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr;gap:10px}
@media (min-width:640px){.ssd-cats{grid-template-columns:1fr 1fr}}
.ssd-cat{display:flex;flex-direction:column;gap:5px;min-width:0}
.ssd-cat-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:12.5px}
.ssd-cat-row span:first-child{color:#d4d4d8;overflow-wrap:anywhere}
.ssd-figure{color:#fafafa;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.ssd-bar{height:6px;border-radius:999px;background:#27272a;overflow:hidden}
.ssd-bar i{display:block;height:100%;border-radius:999px;background:#d9ff00}
.ssd-tracks{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.ssd-track{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;align-items:baseline;font-size:12.5px;color:#d4d4d8}
.ssd-track .ssd-bar{grid-column:1 / -1}
.ssd-recs{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.ssd-rec{display:flex;flex-direction:column;gap:5px;border-top:1px solid #18181b;padding-top:10px}
.ssd-rec:first-child{border-top:0;padding-top:0}
.ssd-rec-title{font-size:13.5px;font-weight:600}
.ssd-rec-why{color:#a1a1aa;font-size:12.5px;line-height:1.45}
.ssd .ssd-btn{align-self:flex-start;border:1px solid #d9ff00;border-radius:8px;padding:6px 12px;color:#d9ff00;font:inherit;font-size:12.5px;font-weight:600;background:none;text-align:left;cursor:pointer}
.ssd .ssd-btn:hover{background:rgba(217,255,0,.08)}
.ssd .ssd-btn--quiet{border-color:#3f3f46;color:#d4d4d8}
.ssd .ssd-btn:disabled{opacity:.5;cursor:default}
.ssd-calls{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.ssd-call{display:flex;flex-direction:column;gap:8px;border:1px solid #27272a;border-radius:12px;background:#0e0e12;padding:10px 12px}
@media (min-width:640px){.ssd-call{flex-direction:row;align-items:center;justify-content:space-between;gap:14px}}
.ssd-call-main{display:flex;flex-direction:column;gap:3px;min-width:0}
.ssd-call-title{font-size:13.5px;font-weight:600;overflow-wrap:anywhere}
.ssd-call-meta{display:flex;flex-wrap:wrap;gap:2px 10px;color:#a1a1aa;font-size:12px}
.ssd-call-score{color:#d9ff00;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.ssd-state{display:flex;flex-direction:column;gap:8px;align-items:flex-start;border:1px solid #27272a;border-radius:14px;background:#0e0e12;padding:16px}
.ssd-state h3{font-size:16px;font-weight:700}
.ssd-state p{color:#a1a1aa;font-size:13px;line-height:1.5;max-width:60ch}
.ssd-loading{display:flex;align-items:center;gap:10px;color:#a1a1aa;font-size:13px;padding:6px 2px}
.ssd-spin{width:12px;height:12px;flex:none;border:2px solid #3f3f46;border-top-color:#d9ff00;border-radius:50%;animation:ssd-spin .9s linear infinite}
@keyframes ssd-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.ssd-spin{animation:none;border-top-color:#d9ff00}}
.ssd-live{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
`;

function styleOnce() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLE;
  document.head.appendChild(style);
}

function el(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function formatScore(value) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
  } catch {
    return value;
  }
}

/** The API payload, made safe: unknown rows are dropped rather than rendered as data. */
function normalizeSummary(payload) {
  if (!isObject(payload) || !isObject(payload.totals)) return null;
  const { totals } = payload;

  const categories = (Array.isArray(payload.categories) ? payload.categories : [])
    .filter(isObject)
    .map((category) => ({
      id: text(category.id),
      label: text(category.label),
      score: finiteNumber(category.score) ? category.score : null,
    }))
    .filter((category) => category.id)
    .map((category) => (category.label ? category : { ...category, label: category.id }));

  const recent = (Array.isArray(payload.recent) ? payload.recent : [])
    .filter(isObject)
    .map((call) => {
      const scenarioId = Number(call.scenarioId);
      return {
        id: finiteNumber(call.id) ? call.id : null,
        scenarioId: Number.isInteger(scenarioId) ? scenarioId : null,
        at: text(call.at),
        scenarioTitle: text(call.scenarioTitle) || 'Practice call',
        industry: text(call.industry),
        score: finiteNumber(call.score) ? call.score : 0,
        objectivesMet: finiteNumber(call.objectivesMet) ? Math.max(0, call.objectivesMet) : 0,
        objectivesTotal: finiteNumber(call.objectivesTotal) ? Math.max(0, call.objectivesTotal) : 0,
      };
    })
    .filter((call) => call.at);

  const trend = (Array.isArray(payload.trend) ? payload.trend : [])
    .filter(isObject)
    .map((point) => ({ at: text(point.at), score: finiteNumber(point.score) ? point.score : null }))
    .filter((point) => point.at && point.score !== null);

  return {
    totals: {
      calls: finiteNumber(totals.calls) ? Math.max(0, totals.calls) : 0,
      minutes: finiteNumber(totals.minutes) ? Math.max(0, totals.minutes) : 0,
      averageScore: finiteNumber(totals.averageScore) ? clamp(totals.averageScore, 0, 100) : 0,
    },
    trend,
    categories,
    recent,
    generatedAt: text(payload.generatedAt),
  };
}

function improvementOf(trend) {
  if (trend.length < 2) return { direction: 'none', first: null, latest: null, delta: null };
  const first = trend[0].score;
  const latest = trend[trend.length - 1].score;
  const delta = Math.round(latest - first);
  return { direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat', first, latest, delta };
}

function practicePayload(entries) {
  const out = {};
  for (const [key, value] of Object.entries(entries)) {
    if (typeof value === 'string' && value.trim()) out[key] = value.trim();
  }
  return out;
}

/**
 * Deterministic next exercises: the two weakest graded categories mapped to a practice-library stage, then the next
 * uncompleted academy module. Same summary + same academy store -> same recommendations, in the same order.
 */
function recommendationsFor(summary, progress) {
  const completed = new Set(progress.completed);
  const recommendations = [];
  const weakest = summary.categories
    .filter((category) => typeof category.score === 'number')
    .slice()
    .sort((a, b) => a.score - b.score || a.id.localeCompare(b.id))
    .slice(0, 2);

  for (const category of weakest) {
    const stage = STAGE_FOR_CATEGORY[category.id];
    const industry = stage ? INDUSTRIES.find((entry) => entry.scenario?.stage === stage) : null;
    if (!industry) continue;
    recommendations.push({
      key: `category:${category.id}`,
      kind: 'category',
      title: `Work on ${category.label}`,
      why: `Your weakest graded skill (${formatScore(category.score)}/10). A ${industry.name} scenario trains it.`,
      payload: practicePayload({
        industryId: industry.id,
        objectionId: industry.objections?.[0],
        difficulty: industry.scenario?.difficulty,
      }),
    });
  }

  const next = LESSONS.find((lesson) => !completed.has(lesson.id));
  if (next) {
    const done = progress.total.completed;
    recommendations.push({
      key: `lesson:${next.id}`,
      kind: 'lesson',
      title: `Continue the Academy: Module ${next.number} — ${next.title}`,
      why:
        done === 0
          ? 'Start with the first module: it sets up everything after it.'
          : `${done} of ${progress.total.total} modules done. This is the next one.`,
      payload: practicePayload({
        lessonId: next.id,
        industryId: next.practice?.industry,
        objectionId: next.practice?.objection,
        difficulty: next.practice?.difficulty,
      }),
    });
  }

  if (recommendations.length === 0) {
    recommendations.push({
      key: 'practice:another',
      kind: 'practice',
      title: 'Run another practice call',
      why: 'Every module is complete and every graded skill is known. Another call keeps them sharp.',
      payload: {},
    });
  }

  return recommendations.slice(0, 3);
}

export function SmartSalesDashboard({ fetchImpl, onPractice } = {}) {
  styleOnce();

  const root = el('div', 'ssd');
  root.dataset.smartsalesDashboard = '';
  const live = el('p', 'ssd-live');
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  live.dataset.dashboardLive = '';
  const body = el('div', 'ssd-body');
  root.append(live, body);

  let state = { status: 'loading', data: null };
  let ticket = 0;
  let closed = false;
  let controller = null;

  function practice(payload = {}) {
    if (typeof onPractice !== 'function') return;
    onPractice({ ...payload, source: 'dashboard' });
  }

  function renderHeader() {
    const header = el('header', 'ssd-head');
    header.append(el('h2', 'ssd-title', 'Your training progress'));
    header.append(el('p', 'ssd-sub', 'Finished practice calls, the coach’s scores, and what to work on next.'));
    const note = el('p', 'ssd-note');
    const strong = el('strong', '', 'Scores are training evaluations');
    note.append(strong, document.createTextNode(' — not performance reviews. They grade practice calls, not your job.'));
    header.append(note);
    return header;
  }

  function renderKpis(summary) {
    const list = el('dl', 'ssd-kpis');
    const metric = (id, label, value, detail) => {
      const wrap = el('div', 'ssd-kpi');
      wrap.dataset.metric = id;
      wrap.append(el('dt', '', label));
      const dd = el('dd');
      dd.dataset.metricValue = String(value);
      dd.textContent = String(value);
      wrap.append(dd);
      if (detail) wrap.append(el('small', '', detail));
      return wrap;
    };

    list.append(metric('calls', 'Practice calls', summary.totals.calls));
    list.append(metric('minutes', 'Training minutes', summary.totals.minutes));

    const average = el('div', 'ssd-kpi');
    average.dataset.metric = 'average';
    average.append(el('dt', '', 'Average score'));
    const averageValue = el('dd');
    averageValue.dataset.metricValue = String(summary.totals.averageScore);
    averageValue.append(document.createTextNode(String(summary.totals.averageScore)), el('span', '', ' / 100'));
    average.append(averageValue, el('small', '', 'Across all finished calls.'));
    list.append(average);

    const improvement = improvementOf(summary.trend);
    const improvementCard = el('div', 'ssd-kpi');
    improvementCard.dataset.metric = 'improvement';
    improvementCard.dataset.direction = improvement.direction;
    improvementCard.append(el('dt', '', 'Improvement'));
    const improvementValue = el('dd');
    if (improvement.direction === 'none') {
      improvementValue.dataset.metricValue = '';
      improvementValue.textContent = '—';
      improvementCard.append(improvementValue, el('small', '', 'Two graded calls show your direction.'));
    } else {
      improvementValue.dataset.metricValue = String(improvement.delta);
      improvementValue.textContent = `${improvement.delta > 0 ? '+' : ''}${improvement.delta}`;
      improvementCard.append(
        improvementValue,
        el(
          'small',
          '',
          `First ${improvement.first} → latest ${improvement.latest} · ${DIRECTION_WORDS[improvement.direction]}`,
        ),
      );
    }
    list.append(improvementCard);

    return list;
  }

  function renderCategories(summary) {
    const section = el('section', 'ssd-section');
    section.append(el('h3', '', 'Skill categories'));
    if (summary.categories.length === 0) {
      section.append(el('p', 'ssd-sub', 'No skill grades yet. Finish a practice call to see the coach’s per-criterion scores.'));
      return section;
    }
    section.append(el('p', 'ssd-sub', 'Average of the coach’s grades, out of 10.'));
    const list = el('ul', 'ssd-cats');
    for (const category of summary.categories) {
      const item = el('li', 'ssd-cat');
      item.dataset.category = category.id;
      const row = el('div', 'ssd-cat-row');
      row.append(el('span', '', category.label));
      row.append(el('span', 'ssd-figure', category.score === null ? 'Not graded' : `${formatScore(category.score)}/10`));
      item.append(row);
      const bar = el('div', 'ssd-bar');
      if (category.score === null) {
        bar.setAttribute('aria-hidden', 'true');
      } else {
        const fill = el('i');
        fill.style.width = `${clamp((category.score / 10) * 100, 0, 100)}%`;
        bar.append(fill);
        bar.setAttribute('role', 'progressbar');
        bar.setAttribute('aria-label', `${category.label} score`);
        bar.setAttribute('aria-valuemin', '0');
        bar.setAttribute('aria-valuemax', '10');
        bar.setAttribute('aria-valuenow', String(category.score));
        bar.setAttribute('aria-valuetext', `${formatScore(category.score)} out of 10`);
      }
      item.append(bar);
      list.append(item);
    }
    section.append(list);
    return section;
  }

  function renderAcademy(progress) {
    const section = el('section', 'ssd-section');
    section.append(el('h3', '', 'Academy progress'));
    const summary = el(
      'p',
      'ssd-sub',
      `${progress.total.completed} of ${progress.total.total} modules complete (${progress.total.percent}%)`,
    );
    summary.dataset.academyTotal = `${progress.total.completed}/${progress.total.total}`;
    const list = el('ul', 'ssd-tracks');
    for (const [track, stats] of Object.entries(progress.byTrack)) {
      const label = TRACK_LABELS[track] || track;
      const item = el('li', 'ssd-track');
      item.dataset.academyTrack = track;
      item.append(el('span', '', label), el('span', 'ssd-figure', `${stats.done}/${stats.total}`));
      const bar = el('div', 'ssd-bar');
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-label', `${label} track progress`);
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', String(stats.total));
      bar.setAttribute('aria-valuenow', String(stats.done));
      bar.setAttribute('aria-valuetext', `${stats.done} of ${stats.total} ${label.toLowerCase()} lessons complete`);
      const fill = el('i');
      fill.style.width = `${clamp(stats.percent, 0, 100)}%`;
      bar.append(fill);
      item.append(bar);
      list.append(item);
    }
    section.append(summary, list);
    return section;
  }

  function renderRecommendations(summary, progress) {
    const section = el('section', 'ssd-section');
    section.append(el('h3', '', 'Recommended next'));
    const list = el('ol', 'ssd-recs');
    for (const recommendation of recommendationsFor(summary, progress)) {
      const item = el('li', 'ssd-rec');
      item.dataset.recommendation = recommendation.key;
      item.dataset.recommendationKind = recommendation.kind;
      item.append(el('p', 'ssd-rec-title', recommendation.title), el('p', 'ssd-rec-why', recommendation.why));
      const button = el('button', 'ssd-btn', 'Practise this');
      button.type = 'button';
      button.dataset.recommendationAction = recommendation.key;
      if (typeof onPractice !== 'function') {
        button.disabled = true;
        button.title = 'Practice is unavailable outside the studio.';
      } else {
        button.addEventListener('click', () => practice(recommendation.payload));
      }
      item.append(button);
      list.append(item);
    }
    section.append(list);
    return section;
  }

  function renderRecent(summary) {
    const section = el('section', 'ssd-section');
    section.append(el('h3', '', 'Recent practice calls'));
    const list = el('ul', 'ssd-calls');
    list.setAttribute('aria-label', 'Recent practice calls');
    summary.recent.forEach((call, index) => {
      const item = el('li', 'ssd-call');
      item.dataset.callId = String(call.id ?? index);
      const main = el('div', 'ssd-call-main');
      main.append(el('p', 'ssd-call-title', call.scenarioTitle));
      const meta = el('div', 'ssd-call-meta');
      const time = el('time', '', formatDate(call.at));
      time.dateTime = call.at;
      time.dataset.callAt = call.at;
      meta.append(time);
      if (call.industry) meta.append(el('span', '', call.industry));
      meta.append(
        el(
          'span',
          '',
          call.objectivesTotal > 0
            ? `${call.objectivesMet}/${call.objectivesTotal} objectives met`
            : 'Objectives not graded',
        ),
      );
      main.append(meta);

      const score = el('p', 'ssd-call-score', `${call.score}/100`);
      score.dataset.callScore = String(call.score);

      const again = el('button', 'ssd-btn ssd-btn--quiet', 'Practise again');
      again.type = 'button';
      again.dataset.practiceAgain = '';
      if (call.scenarioId === null || typeof onPractice !== 'function') {
        again.disabled = true;
        again.title =
          typeof onPractice === 'function'
            ? 'This call has no scenario to replay from the dashboard.'
            : 'Practice is unavailable outside the studio.';
      } else {
        again.addEventListener('click', () => practice({ scenarioId: call.scenarioId }));
      }

      item.append(main, score, again);
      list.append(item);
    });
    section.append(list);
    return section;
  }

  function renderLoading() {
    const block = el('div', 'ssd-loading');
    const spin = el('span', 'ssd-spin');
    spin.setAttribute('aria-hidden', 'true');
    block.append(spin, el('span', '', LOADING_TEXT));
    return block;
  }

  function renderStartButton() {
    const start = el('button', 'ssd-btn', 'Start a practice call');
    start.type = 'button';
    start.dataset.dashboardStart = '';
    if (typeof onPractice !== 'function') {
      start.disabled = true;
      start.title = 'Practice is unavailable outside the studio.';
    } else {
      start.addEventListener('click', () => practice({}));
    }
    return start;
  }

  function renderEmpty() {
    const block = el('div', 'ssd-state');
    block.dataset.dashboardEmpty = '';
    block.append(
      el('h3', '', EMPTY_TEXT),
      el(
        'p',
        '',
        'Finish a call in the practice room and your scores, skill categories and recommendations will appear here. Nothing is shown until the coach has graded a call.',
      ),
      renderStartButton(),
      el('p', 'ssd-note', EVALUATION_NOTE),
    );
    return block;
  }

  function renderLocked() {
    const block = el('div', 'ssd-state');
    block.dataset.dashboardLocked = '';
    block.append(
      el('h3', '', 'Sign in to see your progress'),
      el(
        'p',
        '',
        'Your training history is tied to your SmartSales AI workspace. Start a practice call to sign in; your finished calls will be summarized here afterwards.',
      ),
      renderStartButton(),
      el('p', 'ssd-note', EVALUATION_NOTE),
    );
    return block;
  }

  function renderError() {
    const block = el('div', 'ssd-state');
    block.dataset.dashboardError = '';
    block.append(
      el('h3', '', 'Could not load your progress'),
      el('p', '', 'The training summary did not answer. Your practice data is untouched; try again.'),
    );
    const retry = el('button', 'ssd-btn', 'Retry');
    retry.type = 'button';
    retry.dataset.dashboardRetry = '';
    retry.addEventListener('click', () => load());
    block.append(retry);
    return block;
  }

  function render() {
    root.dataset.dashboardState = state.status;
    root.setAttribute('aria-busy', state.status === 'loading' ? 'true' : 'false');
    const children = [renderHeader()];
    if (state.status === 'loading') {
      children.push(renderLoading());
    } else if (state.status === 'error') {
      children.push(renderError());
    } else if (state.status === 'locked') {
      children.push(renderLocked());
    } else if (state.status === 'empty') {
      children.push(renderEmpty());
    } else if (state.data) {
      const progress = lessonProgress();
      children.push(
        renderKpis(state.data),
        renderCategories(state.data),
        renderAcademy(progress),
        renderRecommendations(state.data, progress),
        renderRecent(state.data),
      );
    }
    body.replaceChildren(...children);
  }

  function fail() {
    state = { status: 'error', data: null };
    render();
    live.textContent = 'Could not load your training summary. Retry is available.';
  }

  async function load() {
    if (closed) return;
    ticket += 1;
    const mine = ticket;
    try {
      controller?.abort();
    } catch {
      // an already-finished request has nothing to abort
    }
    controller = typeof AbortController === 'function' ? new AbortController() : null;
    state = { status: 'loading', data: null };
    render();
    live.textContent = LOADING_TEXT;

    const doFetch = typeof fetchImpl === 'function' ? fetchImpl : typeof fetch === 'function' ? fetch : null;
    if (!doFetch) {
      fail();
      return;
    }

    try {
      const response = await doFetch(`${smartsalesOrigin()}${SUMMARY_PATH}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller?.signal,
      });
      if (closed || mine !== ticket) return;
      if (response.status === 401 || response.status === 403) {
        state = { status: 'locked', data: null };
        render();
        live.textContent = 'Sign in with a practice call to see your training summary.';
        return;
      }
      if (!response.ok) {
        fail();
        return;
      }
      const type = typeof response.headers?.get === 'function' ? response.headers.get('content-type') || '' : '';
      if (type && !/application\/(?:[^;]+\+)?json/i.test(type)) {
        // The app's sign-in page, not JSON: the pod has no session for this browser yet. Locked, never an error page.
        state = { status: 'locked', data: null };
        render();
        live.textContent = 'Sign in with a practice call to see your training summary.';
        return;
      }
      const payload = await response.json();
      if (closed || mine !== ticket) return;
      const summary = normalizeSummary(payload);
      if (!summary) {
        fail();
        return;
      }
      const empty = summary.recent.length === 0;
      state = { status: empty ? 'empty' : 'ready', data: summary };
      render();
      live.textContent = empty ? EMPTY_TEXT : 'Training summary loaded.';
    } catch (error) {
      if (closed || mine !== ticket) return;
      if (error?.name === 'AbortError') return;
      fail();
    }
  }

  root.reload = () => {
    if (!closed) load();
  };

  root.cleanup = () => {
    closed = true;
    try {
      controller?.abort();
    } catch {
      // nothing in flight
    }
  };

  render();
  load();

  return root;
}

export default SmartSalesDashboard;
