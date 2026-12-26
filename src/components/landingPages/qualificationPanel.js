// "Form and scoring" panel (VP-069, VP-072): the owner's extra questions (with steps and "only show when" rules), the standard
// qualification presets, and the owner's own scoring rules, with a sample answer preview. Saved in config.qualification
// ({ presets, fields, rules }). The public page draws only the questions (publicQualification); the rules are never shown to visitors. The page row itself is publicly readable, so the rule text is not a secret.
// The score only adds up the points the owner chose. It is not a forecast of who will buy.
import { createTip } from '../../lib/landingPages/tip.js';
import { QUALIFICATION_PRESETS, SHOW_OPS, FIELD_TYPES, MAX_STEPS, normalizeFields, stepsOf, scoreLead, qualificationQuestions } from '../../lib/landingPages/enhance/formRules.js';

const INPUT = 'w-full rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs text-white focus:outline-none focus:border-primary/50';
const BTN = 'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-white hover:border-primary/60 hover:text-primary';
const OP_LABEL = { equals: 'equals', notEquals: 'does not equal', in: 'is one of (comma separated)', exists: 'is filled in', notExists: 'is empty', contains: 'contains' };
const MAX_QUESTIONS = 8;
const MAX_RULES = 20;
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

/** Pure: a draft ({ presets, fields, rules }) cleaned to what is stored. Never throws. */
export function cleanQualification(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const presets = [...new Set((Array.isArray(r.presets) ? r.presets : []).filter((p) => Object.prototype.hasOwnProperty.call(QUALIFICATION_PRESETS, p)))];
  const fields = normalizeFields((Array.isArray(r.fields) ? r.fields : []).slice(0, MAX_QUESTIONS));
  const rules = (Array.isArray(r.rules) ? r.rules : []).slice(0, MAX_RULES).map((x, i) => {
    const key = slug(x?.key);
    if (!key || !SHOW_OPS.includes(x?.op)) return null;
    const value = Array.isArray(x.value) ? x.value.map((v) => String(v).slice(0, 60)).slice(0, 12) : String(x.value ?? '').slice(0, 60);
    return { id: String(x.id || `rule${i + 1}`).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30) || `rule${i + 1}`, key, op: x.op, value, points: Math.max(-100, Math.min(100, Math.round(Number(x.points)) || 0)), reason: String(x.reason || '').slice(0, 120) };
  }).filter(Boolean);
  return { presets, fields, rules };
}

/** Pure: every question the visitor can be asked (own + chosen presets), for the rule and preview pickers. */
export const questionList = (q) => qualificationQuestions(cleanQualification(q));

/**
 * @param {{ getQualification: () => object|undefined, setQualification: (q: object) => void }} io
 * @returns {HTMLDetailsElement}
 */
export function qualificationPanel({ getQualification, setQualification }) {
  const root = el('details', 'rounded-xl border border-white/10 bg-white/5 text-xs text-secondary');
  root.dataset.qualificationPanel = '';
  const sum = el('summary', 'cursor-pointer px-3 py-2 font-bold flex items-center gap-1', 'Form and scoring');
  sum.appendChild(createTip('qualificationPanel'));
  const body = el('div', 'flex flex-col gap-3 p-3 border-t border-white/10');
  root.append(sum, body);
  let draft = cleanQualification(getQualification());
  // The stored copy is cleaned; the draft the controls edit keeps its own objects so a later edit is not lost.
  const save = () => { setQualification(cleanQualification(draft)); };
  const sample = {};

  const draw = () => {
    body.replaceChildren();
    body.appendChild(el('p', '', 'Add questions after the form\'s own boxes, split a long form into steps, and show a box only when an earlier answer matches. The score adds up points you choose; it is not a prediction.'));

    // presets
    const presetRow = el('div', 'flex flex-wrap gap-2 items-center');
    presetRow.appendChild(el('span', 'font-bold', 'Standard questions'));
    presetRow.appendChild(createTip('qualificationPresets'));
    Object.values(QUALIFICATION_PRESETS).forEach((p) => {
      const on = draft.presets.includes(p.key);
      const b = el('button', BTN, `${on ? 'Remove' : 'Add'}: ${p.label}`); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.dataset.preset = p.key;
      b.addEventListener('click', () => { draft.presets = on ? draft.presets.filter((k) => k !== p.key) : [...draft.presets, p.key]; save(); draw(); });
      presetRow.appendChild(b);
    });
    body.appendChild(presetRow);

    // own questions
    body.appendChild(el('div', 'font-bold', `Your questions (${draft.fields.length} of ${MAX_QUESTIONS})`));
    draft.fields.forEach((f, i) => {
      const card = el('div', 'rounded-lg border border-white/10 p-2 flex flex-col gap-2'); card.dataset.question = f.key;
      const label = el('input', INPUT); label.value = f.label; label.setAttribute('aria-label', 'Question');
      label.addEventListener('change', () => { f.label = label.value; save(); draw(); });
      const type = el('select', INPUT); type.setAttribute('aria-label', 'Answer type');
      FIELD_TYPES.forEach((t) => { const o = el('option', '', t === 'select' ? 'choices' : t === 'tel' ? 'phone' : t); o.value = t; type.appendChild(o); });
      type.value = f.type;
      type.addEventListener('change', () => { f.type = type.value; if (f.type === 'select' && !f.options?.length) f.options = [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }]; save(); draw(); });
      const step = el('select', INPUT); step.setAttribute('aria-label', 'Step');
      for (let n = 1; n <= MAX_STEPS; n += 1) { const o = el('option', '', `Step ${n}`); o.value = String(n); step.appendChild(o); }
      step.value = String(f.step || 1);
      step.addEventListener('change', () => { f.step = Number(step.value); save(); draw(); });
      const req = el('input'); req.type = 'checkbox'; req.checked = !!f.required; req.addEventListener('change', () => { f.required = req.checked; save(); });
      const reqLab = el('label', 'flex items-center gap-1'); reqLab.append(req, document.createTextNode('Required'));
      const rm = el('button', BTN, 'Remove'); rm.type = 'button';
      rm.addEventListener('click', () => { draft.fields.splice(i, 1); save(); draw(); });
      card.append(label, el('div', 'grid grid-cols-2 gap-2'), reqLab, rm);
      card.children[1].append(type, step);
      if (f.type === 'select') {
        const opts = el('input', INPUT); opts.setAttribute('aria-label', 'Choices, comma separated'); opts.placeholder = 'Choices, comma separated';
        opts.value = (f.options || []).map((o) => o.label).join(', ');
        opts.addEventListener('change', () => { f.options = opts.value.split(',').map((s) => s.trim()).filter(Boolean).map((s) => ({ label: s, value: slug(s) || s })); save(); draw(); });
        card.insertBefore(opts, reqLab);
      }
      // "only show when"
      const earlier = draft.fields.slice(0, i).map((x) => x.key);
      if (earlier.length) {
        const w = el('div', 'grid grid-cols-3 gap-2');
        const k = el('select', INPUT); k.setAttribute('aria-label', 'Only show when this earlier box');
        const none = el('option', '', 'Always show'); none.value = ''; k.appendChild(none);
        earlier.forEach((e) => { const o = el('option', '', e); o.value = e; k.appendChild(o); });
        k.value = f.showIf?.key || '';
        const op = el('select', INPUT); op.setAttribute('aria-label', 'Test');
        SHOW_OPS.forEach((o) => { const x = el('option', '', OP_LABEL[o]); x.value = o; op.appendChild(x); });
        op.value = f.showIf?.op || 'equals';
        const val = el('input', INPUT); val.setAttribute('aria-label', 'Value'); val.placeholder = 'Value'; val.value = Array.isArray(f.showIf?.value) ? f.showIf.value.join(',') : (f.showIf?.value || '');
        const commit = () => { if (!k.value) delete f.showIf; else f.showIf = { key: k.value, op: op.value, value: op.value === 'in' ? val.value.split(',').map((s) => s.trim()).filter(Boolean) : val.value }; save(); draw(); };
        [k, op, val].forEach((n) => n.addEventListener('change', commit));
        w.append(k, op, val);
        card.insertBefore(w, reqLab);
      }
      body.appendChild(card);
    });
    const add = el('button', BTN, '+ Add a question'); add.type = 'button'; add.disabled = draft.fields.length >= MAX_QUESTIONS;
    add.addEventListener('click', () => {
      let n = draft.fields.length + 1; let key = `question${n}`;
      while (draft.fields.some((f) => f.key === key)) { n += 1; key = `question${n}`; }
      draft.fields.push({ key, label: 'New question', type: 'text', required: false, step: 1 }); save(); draw();
    });
    body.appendChild(add);

    // scoring rules
    const all = questionList(draft);
    const head = el('div', 'font-bold flex items-center gap-1', `Scoring rules (${draft.rules.length} of ${MAX_RULES})`); head.appendChild(createTip('scoringRules'));
    body.appendChild(head);
    draft.rules.forEach((r, i) => {
      const row = el('div', 'grid grid-cols-2 gap-2 rounded-lg border border-white/10 p-2'); row.dataset.rule = r.id;
      const k = el('select', INPUT); k.setAttribute('aria-label', 'Rule: box');
      const keys = [...new Set([...all.map((f) => f.key), r.key])];
      keys.forEach((x) => { const o = el('option', '', x); o.value = x; k.appendChild(o); }); k.value = r.key;
      const op = el('select', INPUT); op.setAttribute('aria-label', 'Rule: test');
      SHOW_OPS.forEach((o) => { const x = el('option', '', OP_LABEL[o]); x.value = o; op.appendChild(x); }); op.value = r.op;
      const val = el('input', INPUT); val.setAttribute('aria-label', 'Rule: value'); val.placeholder = 'Value'; val.value = Array.isArray(r.value) ? r.value.join(',') : r.value;
      const pts = el('input', INPUT); pts.type = 'number'; pts.min = '-100'; pts.max = '100'; pts.setAttribute('aria-label', 'Rule: points'); pts.value = String(r.points);
      const why = el('input', INPUT); why.setAttribute('aria-label', 'Rule: reason shown beside the score'); why.placeholder = 'Reason shown beside the score'; why.value = r.reason || '';
      const rm = el('button', BTN, 'Remove rule'); rm.type = 'button';
      const commit = () => { Object.assign(r, { key: k.value, op: op.value, value: op.value === 'in' ? val.value.split(',').map((s) => s.trim()).filter(Boolean) : val.value, points: Number(pts.value), reason: why.value }); save(); drawPreview(); };
      [k, op, val, pts, why].forEach((n) => n.addEventListener('change', commit));
      rm.addEventListener('click', () => { draft.rules.splice(i, 1); save(); draw(); });
      row.append(k, op, val, pts, why, rm);
      body.appendChild(row);
    });
    const addRule = el('button', BTN, '+ Add a scoring rule'); addRule.type = 'button'; addRule.disabled = draft.rules.length >= MAX_RULES || !all.length;
    addRule.addEventListener('click', () => { draft.rules.push({ id: `rule${draft.rules.length + 1}-${Math.random().toString(36).slice(2, 6)}`, key: all[0].key, op: 'equals', value: '', points: 10, reason: '' }); save(); draw(); });
    body.appendChild(addRule);

    // sample preview
    body.appendChild(el('div', 'font-bold', 'Try it with sample answers (nothing is sent)'));
    const prev = el('div', 'flex flex-col gap-2 rounded-lg border border-white/10 p-2'); prev.dataset.qualificationPreview = '';
    body.appendChild(prev);
    function drawPreview() {
      prev.replaceChildren();
      const qs = questionList(draft);
      if (!qs.length) { prev.appendChild(el('p', '', 'Add a question to try it.')); return; }
      const shown = stepsOf(qs, sample);
      shown.forEach((st) => {
        prev.appendChild(el('div', 'font-bold', `Step ${st.step}`));
        st.fields.forEach((f) => {
          const inp = f.type === 'select' ? el('select', INPUT) : el('input', INPUT);
          if (f.type === 'select') { const blank = el('option', '', '—'); blank.value = ''; inp.appendChild(blank); f.options.forEach((o) => { const x = el('option', '', o.label); x.value = o.value; inp.appendChild(x); }); }
          inp.value = sample[f.key] || '';
          inp.setAttribute('aria-label', f.label);
          inp.addEventListener('change', () => { sample[f.key] = inp.value; drawPreview(); });
          prev.appendChild(labelled(f.label, inp));
        });
      });
      const s = scoreLead(draft.rules, sample);
      const out = el('p', 'font-bold text-white', `Score from your rules: ${Math.max(0, Math.min(100, s.score))} (${s.band})`); out.dataset.sampleScore = String(s.score);
      prev.appendChild(out);
      s.reasons.forEach((x) => prev.appendChild(el('p', '', `${x.points > 0 ? '+' : ''}${x.points}: ${x.reason}`)));
    }
    drawPreview();
  };
  const labelled = (text, input) => { const w = el('label', 'flex flex-col gap-1'); w.append(el('span', '', text), input); return w; };
  draw();
  root.refresh = () => { draft = cleanQualification(getQualification()); draw(); };
  return root;
}
