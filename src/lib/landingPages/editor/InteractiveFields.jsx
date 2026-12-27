/**
 * Page-editor panels: the "Interactive video" cue panel (timed buttons, hotspots, timed forms, chapters, branches, end screen,
 * playlist, captions) and the multi-step form builder. Both are editor custom fields: they keep raw, in-progress values; the page
 * sanitises them (interactive/cues.js, interactive/forms.js) when it renders and when it is saved, so only allow-listed fields,
 * clipped text and https links ever reach a published page.
 */
import React from 'react';
import { hasPreviewVideo, playheadSeconds, previewDuration, seekPreview } from '../interactive/playhead.js';
import { MAX, buildVtt, parseVtt } from '../interactive/cues.js';
import { QUESTION_TYPES, MAX_STEPS, MAX_QUESTIONS } from '../interactive/forms.js';

const input = { width: '100%', boxSizing: 'border-box', padding: '6px 8px', borderRadius: 6, border: '1px solid #cbd5e1', font: 'inherit', minHeight: 32 };
const btn = { padding: '4px 10px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', font: 'inherit', minHeight: 32 };
const card = { border: '1px solid #e2e8f0', borderRadius: 8, padding: 8, margin: '0 0 8px', display: 'grid', gap: 6 };
const lab = { display: 'grid', gap: 2, fontSize: 12, fontWeight: 600 };

export const newId = (p = 'x') => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`.slice(0, 32);
const arr = (v) => (Array.isArray(v) ? v : []);
const replaceAt = (list, i, patch) => list.map((x, k) => (k === i ? { ...x, ...patch } : x));
const removeAt = (list, i) => list.filter((_, k) => k !== i);

function Txt({ label, value, onChange, max = 120, placeholder, multiline }) {
  const C = multiline ? 'textarea' : 'input';
  return <label style={lab}>{label}<C style={input} value={value ?? ''} maxLength={max} placeholder={placeholder} rows={multiline ? 3 : undefined} onChange={(e) => onChange(e.target.value)} /></label>;
}

/** Seconds with "Use playhead" (reads the editor preview's video) and "Go" (jumps the preview there). */
export function TimeField({ label, value, onChange }) {
  const ready = hasPreviewVideo();
  return (
    <div style={lab}>
      <label>{label} (seconds)
        <input type="number" min={0} max={86400} step={0.1} style={input} value={value ?? 0} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} />
      </label>
      <span style={{ display: 'flex', gap: 4 }}>
        <button type="button" style={btn} disabled={!ready} title={ready ? '' : 'Play the preview video first'} onClick={() => onChange(playheadSeconds())}>Use playhead{ready ? ` (${playheadSeconds()}s)` : ''}</button>
        <button type="button" style={btn} disabled={!ready} onClick={() => seekPreview(value)}>Go</button>
      </span>
    </div>
  );
}

function Num({ label, value, onChange, min = 0, max = 100 }) {
  return <label style={lab}>{label}<input type="number" min={min} max={max} step={1} style={input} value={value ?? 0} onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || 0)))} /></label>;
}

function Section({ title, hint, items, max, addLabel, onAdd, onRemove, children }) {
  return (
    <fieldset style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 8, margin: '0 0 10px' }}>
      <legend style={{ fontWeight: 700, fontSize: 13 }}>{title} ({items.length}/{max})</legend>
      {hint ? <p style={{ fontSize: 12, margin: '0 0 6px', opacity: 0.75 }}>{hint}</p> : null}
      {items.map((it, i) => (
        <div key={it.id || i} style={card}>
          {children(it, i)}
          <button type="button" style={{ ...btn, justifySelf: 'start' }} onClick={() => onRemove(i)} aria-label={`Delete ${title} ${i + 1}`}>Delete</button>
        </div>
      ))}
      <button type="button" style={btn} disabled={items.length >= max} onClick={onAdd}>{addLabel}</button>
    </fieldset>
  );
}

// -------------------------------------------------------------------------------------------- multi-step form builder

export const defaultFormDef = () => ({
  id: 'msf', title: 'Tell us what you need', submitLabel: 'Send', thanks: 'Thanks, {{firstname|there}}! We will be in touch.',
  steps: [
    { id: 's1', title: 'About you', questions: [{ id: 'q1', label: 'First name', type: 'text', required: true }, { id: 'q2', label: 'Email', type: 'email', required: true }] },
    { id: 's2', title: 'Your project', questions: [{ id: 'q3', label: 'Budget', type: 'select', options: ['Under 1,000', '1,000 to 5,000', 'Over 5,000'], required: true, qualify: true }, { id: 'q4', label: 'What is your deadline?', type: 'text', showIf: { q: 'q3', equals: 'Over 5,000' } }] },
    { id: 's3', title: 'Anything else?', questions: [{ id: 'q5', label: 'Notes', type: 'textarea' }, { id: 'q6', label: 'Phone', type: 'tel' }] },
  ],
});

export function FormDefEditor({ value, onChange }) {
  const def = value && typeof value === 'object' && Array.isArray(value.steps) ? value : defaultFormDef();
  const steps = arr(def.steps);
  const set = (patch) => onChange({ ...def, ...patch });
  const setStep = (i, patch) => set({ steps: replaceAt(steps, i, patch) });
  const total = steps.reduce((n, s) => n + arr(s.questions).length, 0);
  const earlier = (si, qi) => steps.flatMap((s, a) => arr(s.questions).map((q, b) => ({ q, a, b }))).filter(({ a, b }) => a < si || (a === si && b < qi)).map(({ q }) => q);
  return (
    <div>
      <Txt label="Form title" value={def.title} onChange={(v) => set({ title: v })} max={100} />
      <Txt label="Send button text" value={def.submitLabel} onChange={(v) => set({ submitLabel: v })} max={40} />
      <Txt label="Thank-you (use {{firstname|there}}: filled from a question labelled First name)" value={def.thanks} onChange={(v) => set({ thanks: v })} max={300} multiline />
      {steps.map((s, si) => (
        <fieldset key={s.id || si} style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 8, margin: '0 0 8px' }}>
          <legend style={{ fontWeight: 700, fontSize: 13 }}>Step {si + 1}</legend>
          <Txt label="Step title" value={s.title} onChange={(v) => setStep(si, { title: v })} max={80} />
          {arr(s.questions).map((q, qi) => (
            <div key={q.id || qi} style={card}>
              <Txt label="Question" value={q.label} onChange={(v) => setStep(si, { questions: replaceAt(arr(s.questions), qi, { label: v }) })} max={80} />
              <label style={lab}>Answer type
                <select style={input} value={q.type || 'text'} onChange={(e) => setStep(si, { questions: replaceAt(arr(s.questions), qi, { type: e.target.value }) })}>
                  {QUESTION_TYPES.map((t) => <option key={t} value={t}>{t === 'tel' ? 'phone' : t === 'select' ? 'dropdown' : t === 'radio' ? 'choose one' : t === 'checkbox' ? 'tick box' : t}</option>)}
                </select>
              </label>
              {['select', 'radio'].includes(q.type) ? <Txt label="Choices (one per line, at least two)" multiline value={Array.isArray(q.options) ? q.options.join('\n') : q.options} onChange={(v) => setStep(si, { questions: replaceAt(arr(s.questions), qi, { options: v.split(/\r?\n/) }) })} max={900} /> : null}
              <label style={{ ...lab, display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" checked={!!q.required} onChange={(e) => setStep(si, { questions: replaceAt(arr(s.questions), qi, { required: e.target.checked }) })} /> Required</label>
              <label style={{ ...lab, display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }} title="The answer is saved with the lead under the question text, so your lead-score rules (Leads tab) can use it.">
                <input type="checkbox" checked={!!q.qualify} onChange={(e) => setStep(si, { questions: replaceAt(arr(s.questions), qi, { qualify: e.target.checked }) })} /> Qualification question (feeds your lead-score rules)
              </label>
              <label style={lab}>Only ask when an earlier answer is
                <select style={input} value={q.showIf?.q || ''} onChange={(e) => setStep(si, { questions: replaceAt(arr(s.questions), qi, { showIf: e.target.value ? { q: e.target.value, equals: q.showIf?.equals || '' } : null }) })}>
                  <option value="">Always ask</option>
                  {earlier(si, qi).map((p) => <option key={p.id} value={p.id}>{p.label || p.id}</option>)}
                </select>
              </label>
              {q.showIf ? <Txt label="…equal to" value={q.showIf.equals} onChange={(v) => setStep(si, { questions: replaceAt(arr(s.questions), qi, { showIf: { ...q.showIf, equals: v } }) })} max={80} /> : null}
              <button type="button" style={{ ...btn, justifySelf: 'start' }} onClick={() => setStep(si, { questions: removeAt(arr(s.questions), qi) })}>Delete question</button>
            </div>
          ))}
          <button type="button" style={btn} disabled={total >= MAX_QUESTIONS} onClick={() => setStep(si, { questions: [...arr(s.questions), { id: newId('q'), label: 'New question', type: 'text', required: false }] })}>+ Add a question</button>{' '}
          <button type="button" style={btn} onClick={() => set({ steps: removeAt(steps, si) })}>Delete step</button>
        </fieldset>
      ))}
      <button type="button" style={btn} disabled={steps.length >= MAX_STEPS} onClick={() => set({ steps: [...steps, { id: newId('s'), title: `Step ${steps.length + 1}`, questions: [] }] })}>+ Add a step</button>
    </div>
  );
}

export function formDefField(label = 'Steps and questions') {
  return { type: 'custom', label, render: ({ value, onChange }) => <FormDefEditor value={value} onChange={onChange} /> };
}

// -------------------------------------------------------------------------------------------- interactive cue panel

export function InteractivePanel({ value, onChange }) {
  const v = value && typeof value === 'object' ? value : {};
  const put = (key, list) => onChange({ ...v, [key]: list });
  const list = (key) => arr(v[key]);
  const end = v.endScreen && typeof v.endScreen === 'object' ? v.endScreen : {};
  const pending = React.useRef('');
  return (
    <div className="pk-iv-editor" style={{ fontSize: 13 }}>
      <p style={{ fontSize: 12, margin: '0 0 8px', opacity: 0.8 }}>Cues play on the published page only. Press play in the preview, pause where you want a cue, then use "Use playhead". Links must start with https.</p>
      <Section title="Timed buttons" max={MAX.ctas} items={list('ctas')} addLabel="+ Add a button" onAdd={() => put('ctas', [...list('ctas'), { id: newId('c'), label: 'Book a call', url: 'https://', start: playheadSeconds(), end: 0 }])} onRemove={(i) => put('ctas', removeAt(list('ctas'), i))}>
        {(c, i) => (<>
          <Txt label="Button text" value={c.label} max={60} onChange={(x) => put('ctas', replaceAt(list('ctas'), i, { label: x }))} />
          <Txt label="Link (https)" value={c.url} max={2048} onChange={(x) => put('ctas', replaceAt(list('ctas'), i, { url: x }))} />
          <TimeField label="Show at" value={c.start} onChange={(x) => put('ctas', replaceAt(list('ctas'), i, { start: x }))} />
          <TimeField label="Hide at (0 = until the end)" value={c.end} onChange={(x) => put('ctas', replaceAt(list('ctas'), i, { end: x }))} />
        </>)}
      </Section>
      <Section title="Product hotspots" hint="A clickable box over the picture. Position and size are percentages of the picture." max={MAX.hotspots} items={list('hotspots')} addLabel="+ Add a hotspot" onAdd={() => put('hotspots', [...list('hotspots'), { id: newId('h'), label: 'Shop this', url: 'https://', start: playheadSeconds(), end: 0, x: 40, y: 40, w: 20, h: 20 }])} onRemove={(i) => put('hotspots', removeAt(list('hotspots'), i))}>
        {(h, i) => (<>
          <Txt label="Label" value={h.label} max={60} onChange={(x) => put('hotspots', replaceAt(list('hotspots'), i, { label: x }))} />
          <Txt label="Link (https)" value={h.url} max={2048} onChange={(x) => put('hotspots', replaceAt(list('hotspots'), i, { url: x }))} />
          <TimeField label="Show at" value={h.start} onChange={(x) => put('hotspots', replaceAt(list('hotspots'), i, { start: x }))} />
          <TimeField label="Hide at (0 = until the end)" value={h.end} onChange={(x) => put('hotspots', replaceAt(list('hotspots'), i, { end: x }))} />
          {['x', 'y', 'w', 'h'].map((k) => <Num key={k} label={{ x: 'Left (%)', y: 'Top (%)', w: 'Width (%)', h: 'Height (%)' }[k]} value={h[k]} onChange={(x) => put('hotspots', replaceAt(list('hotspots'), i, { [k]: x }))} />)}
        </>)}
      </Section>
      <Section title="Timed lead forms" hint="Opens over the video at this time and pauses it (unless you untick Pause)." max={MAX.forms} items={list('forms')} addLabel="+ Add a form" onAdd={() => put('forms', [...list('forms'), { id: newId('f'), start: playheadSeconds(), pause: true, form: defaultFormDef() }])} onRemove={(i) => put('forms', removeAt(list('forms'), i))}>
        {(f, i) => (<>
          <TimeField label="Open at" value={f.start} onChange={(x) => put('forms', replaceAt(list('forms'), i, { start: x }))} />
          <label style={{ ...lab, display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" checked={f.pause !== false} onChange={(e) => put('forms', replaceAt(list('forms'), i, { pause: e.target.checked }))} /> Pause the video</label>
          <FormDefEditor value={f.form} onChange={(x) => put('forms', replaceAt(list('forms'), i, { form: x }))} />
        </>)}
      </Section>
      <Section title="Questions to ask" hint="Opens over the video at this time and pauses it (unless you untick Pause). The answer is saved as a lead, like any form. Give answer buttons (one per line) or leave them empty for a short text box." max={MAX.questions} items={list('questions')} addLabel="+ Add a question" onAdd={() => put('questions', [...list('questions'), { id: newId('q'), label: 'What is your biggest goal?', start: playheadSeconds(), pause: true, choices: ['Get more leads', 'Save time'], consent: '' }])} onRemove={(i) => put('questions', removeAt(list('questions'), i))}>
        {(q, i) => (<>
          <Txt label="Question" value={q.label} max={120} onChange={(x) => put('questions', replaceAt(list('questions'), i, { label: x }))} />
          <TimeField label="Ask at" value={q.start} onChange={(x) => put('questions', replaceAt(list('questions'), i, { start: x }))} />
          <Txt label="Answer buttons (one per line, up to 6; empty = a short text box)" multiline max={400} value={Array.isArray(q.choices) ? q.choices.join('\n') : q.choices} onChange={(x) => put('questions', replaceAt(list('questions'), i, { choices: x }))} />
          <Txt label="Consent tick (optional; the viewer must tick it before the answer is sent)" value={q.consent} max={200} onChange={(x) => put('questions', replaceAt(list('questions'), i, { consent: x }))} />
          <label style={{ ...lab, display: 'flex', gap: 6, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" checked={q.pause !== false} onChange={(e) => put('questions', replaceAt(list('questions'), i, { pause: e.target.checked }))} /> Pause the video</label>
        </>)}
      </Section>
      <Section title="Chapters" max={MAX.chapters} items={list('chapters')} addLabel="+ Add a chapter" onAdd={() => put('chapters', [...list('chapters'), { id: newId('ch'), t: playheadSeconds(), title: 'New chapter' }])} onRemove={(i) => put('chapters', removeAt(list('chapters'), i))}>
        {(c, i) => (<>
          <Txt label="Title" value={c.title} max={80} onChange={(x) => put('chapters', replaceAt(list('chapters'), i, { title: x }))} />
          <TimeField label="Starts at" value={c.t} onChange={(x) => put('chapters', replaceAt(list('chapters'), i, { t: x }))} />
        </>)}
      </Section>
      <Section title="Choose what to see" hint="Pauses and asks; each choice jumps to a time." max={MAX.branches} items={list('branches')} addLabel="+ Add a question" onAdd={() => put('branches', [...list('branches'), { id: newId('b'), prompt: 'What do you want to see?', start: playheadSeconds(), choices: [{ label: 'Pricing', to: 0 }, { label: 'Features', to: 0 }] }])} onRemove={(i) => put('branches', removeAt(list('branches'), i))}>
        {(b, i) => (<>
          <Txt label="Question" value={b.prompt} max={100} onChange={(x) => put('branches', replaceAt(list('branches'), i, { prompt: x }))} />
          <TimeField label="Ask at" value={b.start} onChange={(x) => put('branches', replaceAt(list('branches'), i, { start: x }))} />
          {arr(b.choices).map((c, k) => (
            <div key={k} style={{ ...card, background: '#f8fafc' }}>
              <Txt label={`Choice ${k + 1}`} value={c.label} max={60} onChange={(x) => put('branches', replaceAt(list('branches'), i, { choices: replaceAt(arr(b.choices), k, { label: x }) }))} />
              <TimeField label="Jumps to" value={c.to} onChange={(x) => put('branches', replaceAt(list('branches'), i, { choices: replaceAt(arr(b.choices), k, { to: x }) }))} />
              <button type="button" style={{ ...btn, justifySelf: 'start' }} disabled={arr(b.choices).length <= 2} onClick={() => put('branches', replaceAt(list('branches'), i, { choices: removeAt(arr(b.choices), k) }))}>Delete choice</button>
            </div>
          ))}
          <button type="button" style={{ ...btn, justifySelf: 'start' }} disabled={arr(b.choices).length >= MAX.choices} onClick={() => put('branches', replaceAt(list('branches'), i, { choices: [...arr(b.choices), { label: 'Another choice', to: 0 }] }))}>+ Add a choice</button>
        </>)}
      </Section>
      <fieldset style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 8, margin: '0 0 10px' }}>
        <legend style={{ fontWeight: 700, fontSize: 13 }}>End screen</legend>
        {['title', 'text', 'ctaLabel', 'ctaUrl', 'replayLabel'].map((k) => <Txt key={k} label={{ title: 'Title', text: 'Text', ctaLabel: 'Button text', ctaUrl: 'Button link (https)', replayLabel: 'Replay button text' }[k]} value={end[k]} max={k === 'ctaUrl' ? 2048 : 200} onChange={(x) => onChange({ ...v, endScreen: { ...end, [k]: x } })} />)}
        <button type="button" style={btn} onClick={() => { const rest = { ...v }; delete rest.endScreen; onChange(rest); }}>Remove end screen</button>
      </fieldset>
      <Section title="Playlist" hint="More videos viewers can switch to under this one (https links to video files)." max={MAX.playlist} items={list('playlist')} addLabel="+ Add a video" onAdd={() => put('playlist', [...list('playlist'), { id: newId('p'), title: 'Another video', url: 'https://' }])} onRemove={(i) => put('playlist', removeAt(list('playlist'), i))}>
        {(p, i) => (<>
          <Txt label="Title" value={p.title} max={80} onChange={(x) => put('playlist', replaceAt(list('playlist'), i, { title: x }))} />
          <Txt label="Video link (https)" value={p.url} max={2048} onChange={(x) => put('playlist', replaceAt(list('playlist'), i, { url: x }))} />
        </>)}
      </Section>
      <fieldset style={{ border: '1px solid #cbd5e1', borderRadius: 10, padding: 8, margin: '0 0 10px' }}>
        <legend style={{ fontWeight: 700, fontSize: 13 }}>Clickable transcript and captions ({list('captions').length}/{MAX.captions})</legend>
        <p style={{ fontSize: 12, margin: '0 0 6px', opacity: 0.75 }}>Paste WebVTT (start {'-->'} end, then the line). Viewers see the lines as captions and can click one to jump there.</p>
        <textarea aria-label="WebVTT captions" style={{ ...input, minHeight: 110, fontFamily: 'monospace' }} defaultValue={list('captions').length ? buildVtt(list('captions')) : ''} key={list('captions').length}
          onChange={(e) => { pending.current = e.target.value; }} onBlur={() => { if (pending.current !== '') { put('captions', parseVtt(pending.current)); pending.current = ''; } }} />
      </fieldset>
      {previewDuration() ? <p style={{ fontSize: 12, opacity: 0.7 }}>Preview video length: {Math.round(previewDuration())}s</p> : null}
    </div>
  );
}

export function interactiveField(label = 'Interactive video (buttons, hotspots, forms, chapters)') {
  return { type: 'custom', label, render: ({ value, onChange }) => <InteractivePanel value={value} onChange={onChange} /> };
}
