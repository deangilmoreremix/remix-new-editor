/**
 * Optional AI help for Retarget (OpenAI Responses API through /api/timeline-llm, on the owner's own key).
 * Only anonymous counts and the owner's own labels / on-screen text are sent: never viewer ids, contact ids,
 * e-mails or IP addresses. Everything that comes back is a SUGGESTION: it is validated and clamped here and
 * mapped onto the same brief the rule-based recommendations use; nothing is applied or sent automatically.
 */
import { followupContext } from './recommendations.js';
import { INTEREST_TYPES } from '../tabsData.js';
import { clipTimeRange } from '../../addons/registry.js';

export const CTA_PURPOSES = Object.freeze(['book_assessment', 'view_examples', 'request_quote', 'claim_offer', 'contact', 'learn_more']);
const MAX_SECTIONS = 20;
const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 10) / 10 : 0);
const type = (v) => (INTEREST_TYPES.includes(v) ? v : 'topic');

/** Names and on-screen text of the clips shown during one section (from the project's saved timeline state). */
export function sectionContext(projectState, map = []) {
  const tracks = Array.isArray(projectState?.tracks) ? projectState.tracks : [];
  const dur = Number(projectState?.timelineSeconds) || 0;
  const items = tracks.flatMap((t) => (t.items || t.clips || [])).filter(Boolean).map((c) => ({ c, ...clipTimeRange(c, dur) }));
  return map.slice(0, MAX_SECTIONS).map((m) => {
    const inside = items.filter((x) => x.start < m.end && x.end > m.start).map((x) => x.c);
    const names = [...new Set(inside.map((c) => text(c.name, 60)).filter(Boolean))].slice(0, 6);
    const onScreen = [...new Set(inside.map((c) => text(c.text ?? c.config?.text ?? c.config?.headline, 120)).filter(Boolean))].slice(0, 6);
    return { id: String(m.id), title: text(m.title, 60), start: num(m.start), end: num(m.end), clipNames: names, onScreenText: onScreen, label: text(m.interest?.label, 80) || undefined };
  });
}

/** Allow-listed payload for "Improve with AI": counts per topic and segment, never anything per person. */
export function suggestInput({ interests = [], segments = {}, sections = [], projectName = '' } = {}) {
  return {
    videoName: text(projectName, 80),
    topics: interests.slice(0, 20).map((i) => ({ interest: text(i.interest, 80), interestType: type(i.interest_type), sessions: num(i.sessions), highInterestSessions: num(i.high_interest_sessions) })),
    segments: Object.fromEntries(Object.entries(segments).filter(([, v]) => Number.isFinite(Number(v))).map(([k, v]) => [text(k, 40), num(v)])),
    sections,
  };
}

/** AI suggestions -> recommendation cards in the same shape as recommend() returns (tagged ai:true). */
export function aiRecommendations(out, { project = {}, interests = [] } = {}) {
  const known = new Map(interests.map((i) => [String(i.interest).toLowerCase(), i]));
  return (Array.isArray(out?.suggestions) ? out.suggestions : []).slice(0, 5).map((s, i) => {
    const label = text(s.interest, 80);
    const row = known.get(label.toLowerCase());
    if (!label || !row) return null; // keep suggestions tied to a topic viewers really showed interest in
    const interestType = INTEREST_TYPES.includes(row.interest_type) ? row.interest_type : type(s.interestType); // the measured type wins over the AI's
    const ctaPurpose = CTA_PURPOSES.includes(s.ctaPurpose) ? s.ctaPurpose : 'learn_more';
    const message = text(s.suggestedMessage, 400);
    return {
      id: `ai:${i}:${label}`, kind: 'recommendation', ai: true, interest: label, interestType,
      title: text(s.title, 90) || `${label}: follow-up`,
      observed: `${num(row.sessions)} viewing session${num(row.sessions) === 1 ? '' : 's'} showed interest in "${label}".`, // from the real counts, not from the AI
      suggestion: `${message}${s.ctaText ? ` Button: "${text(s.ctaText, 40)}".` : ''}`,
      why: text(s.why, 240),
      priority: Math.round(Number(row.decayed_score) || 0),
      followup: followupContext({ ...project, interest: label, interestType, message, ctaPurpose }),
    };
  }).filter(Boolean);
}

/** AI section labels -> labels for the sections that exist and are still unlabeled. */
export function aiLabels(out, map = []) {
  const byId = new Map((Array.isArray(out?.sections) ? out.sections : []).map((s) => [String(s.id), s]));
  return map.map((m) => {
    const s = byId.get(String(m.id));
    const label = text(s?.label, 80);
    return label && !m.interest?.label ? { id: m.id, type: type(s.interestType), label } : null;
  }).filter(Boolean);
}

/** AI follow-up plan -> script plus section ids that really exist in the original video. */
export function aiPlan(out, map = []) {
  const ids = new Set(map.map((m) => String(m.id)));
  const pick = (a) => (Array.isArray(a) ? a.map(String).filter((id) => ids.has(id)) : []);
  const keep = pick(out?.keep); const cut = pick(out?.cut).filter((id) => !keep.includes(id));
  const title = new Map(map.map((m) => [String(m.id), m.title]));
  return { script: text(out?.script, 1200), keep, cut, reorder: pick(out?.reorder), cta: text(out?.cta, 200), titles: Object.fromEntries([...keep, ...cut].map((id) => [id, title.get(id)])) };
}

/** Plain-text plan stored in the follow-up brief so the new project carries it. */
export function planText(plan) {
  const names = (ids) => ids.map((id) => plan.titles?.[id] || id).join(', ');
  return [plan.script && `Script: ${plan.script}`, plan.keep.length && `Keep: ${names(plan.keep)}`, plan.cut.length && `Leave out: ${names(plan.cut)}`, plan.cta && `Call to action: ${plan.cta}`].filter(Boolean).join('\n');
}
