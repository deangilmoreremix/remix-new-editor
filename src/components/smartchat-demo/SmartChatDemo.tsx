'use client';

// The public SmartChat demo: four small, working samples of the chat-driven video editor (chat to edit, cut the silences,
// review team, product library). Everything is made-up sample data in this page's own state. Nothing is uploaded, generated,
// edited or exported, and there is no sign-in and no network call. The numbers and replies in "Chat to edit" and "Cut the
// silences" come from real test runs of the editor (a 24 s talking clip with two 2.5 s pauses and a 6 s b-roll clip).
// This file is identical in remix-new-editor and OpenHiggsBolt (it uses no framework code); each app mounts it from its own
// route and passes its own links and accent colour. The styles are scoped (scd- prefix) so no Tailwind setup is needed.
// Buttons are outlined, never filled, like the rest of the SmartVideo apps.
import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface SmartChatDemoProps {
  /** Where "Open SmartChat" goes (the app's own SmartChat page). */
  openUrl?: string;
  /** Where "About SmartChat" goes (the studio guide). */
  aboutUrl?: string;
  /** The app's accent colour for outlines and highlights. */
  accent?: string;
  /** The AI-generated header image (same artwork as the studio card). Without it the page opens with a plain title. */
  headerSrc?: string;
}

type TabId = 'chat' | 'silence' | 'review' | 'product';
const TABS: { id: TabId; label: string }[] = [
  { id: 'chat', label: 'Chat to edit' },
  { id: 'silence', label: 'Cut the silences' },
  { id: 'review', label: 'Review team' },
  { id: 'product', label: 'Product library' },
];

const STEPS = [
  { title: '1. Add your clips', body: 'Drop footage into My Media. It stays on your computer.' },
  { title: '2. Say what you want', body: 'Type it in plain words. The agent picks the tools and edits the timeline.' },
  { title: '3. Check and undo', body: 'Every change is one undo step, and the change log shows Before and After.' },
  { title: '4. Export', body: 'Press Export or ask for it. Nothing leaves your computer until you share it.' },
];

// ---- Chat to edit ---------------------------------------------------------------------------------------------------------------
export interface EditState {
  talk: number; broll: number; hasBroll: boolean; dissolve: boolean; grade: boolean; sfx: boolean; title: boolean; vertical: boolean; exported: boolean;
}
export const START_STATE: EditState = { talk: 0, broll: 0, hasBroll: false, dissolve: false, grade: false, sfx: false, title: false, vertical: false, exported: false };
export interface ChatStep { prompt: string; reply: string; tools: string; apply: (s: EditState) => EditState }
export const CHAT_STEPS: ChatStep[] = [
  { prompt: 'Put talk-run.webm on the timeline, then put broll.webm after it.', tools: 'read_project, edit_item', reply: 'Done. I placed talk-run.webm at the start of V1 and broll.webm right after it.', apply: (s) => ({ ...s, talk: 24, broll: 6, hasBroll: true }) },
  { prompt: 'Remove the long silences from talk-run.webm.', tools: 'remove_silence', reply: 'Removed two long silences, about 5 seconds in total, and moved broll.webm up so it still follows.', apply: (s) => ({ ...s, talk: 18.97 }) },
  { prompt: 'Add a cross dissolve between the two clips.', tools: 'browse_library, edit_item', reply: 'Added a 1-second cross dissolve between talk-run.webm and broll.webm.', apply: (s) => ({ ...s, dissolve: true }) },
  { prompt: 'Give the whole video a warm cinematic colour grade.', tools: 'browse_library, edit_item, view_timeline_frames', reply: 'Applied a warm look with a little contrast, a soft vignette and light film grain to every clip, and checked sample frames.', apply: (s) => ({ ...s, grade: true }) },
  { prompt: 'Speed up broll.webm to 2x.', tools: 'edit_item', reply: 'broll.webm now plays at 2x, shortening it from 6 s to 3 s.', apply: (s) => ({ ...s, broll: 3 }) },
  { prompt: 'Add a whoosh sound effect from the library at the start of broll.webm.', tools: 'browse_library, edit_track, edit_item', reply: 'Added Simple Whoosh on a new SFX track at the start of broll.webm.', apply: (s) => ({ ...s, sfx: true }) },
  { prompt: 'Add the title text Aero Blender at the start for 3 seconds.', tools: 'edit_track, edit_item', reply: 'Added a large centred title, Aero Blender, for the first 3 seconds.', apply: (s) => ({ ...s, title: true }) },
  { prompt: 'Change the project to vertical 9:16 and keep the picture centred.', tools: 'manage_timelines, view_timeline_frames', reply: 'The project is now 9:16 at 1080 by 1920 with the picture centred. I checked sample frames.', apply: (s) => ({ ...s, vertical: true }) },
  { prompt: 'Export the finished video as an MP4.', tools: 'submit_export', reply: 'Export complete: aero-blender-finished.mp4, about 22 seconds.', apply: (s) => ({ ...s, exported: true }) },
];
export const totalSeconds = (s: EditState): number => Math.round((s.talk + s.broll) * 100) / 100;

function ChatDemo() {
  const [done, setDone] = useState(0);
  const state = useMemo(() => CHAT_STEPS.slice(0, done).reduce((s, c) => c.apply(s), START_STATE), [done]);
  const log = useRef<HTMLDivElement>(null);
  // keep the newest message in view
  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight; }, [done]);
  const total = totalSeconds(state);
  const px = (sec: number) => `${Math.max(0, (sec / 30) * 100)}%`;
  return (
    <section data-testid="demo-chat" aria-labelledby="scd-h-chat">
      <h2 id="scd-h-chat">Build a short video by chatting</h2>
      <p className="scd-sub">Press the next message to send it. The timeline below updates the way the editor's does.</p>
      <div className="scd-chat" role="log" aria-label="Chat" data-testid="chat-log" ref={log}>
        {CHAT_STEPS.slice(0, done).map((c) => (
          <div key={c.prompt} className="scd-turn">
            <p className="scd-user">{c.prompt}</p>
            <p className="scd-tools">{c.tools}</p>
            <p className="scd-agent">{c.reply}</p>
          </div>
        ))}
        {done === 0 && <p className="scd-empty">No messages yet.</p>}
      </div>
      <div className="scd-row">
        {done < CHAT_STEPS.length
          ? <button type="button" className="scd-btn" data-testid="send-next" onClick={() => setDone(done + 1)}>Send: {CHAT_STEPS[done].prompt}</button>
          : <p className="scd-note" role="status">That is the whole edit. Nothing was exported: this is a demo.</p>}
        {done > 0 && <button type="button" className="scd-btn scd-ghost" onClick={() => setDone(0)}>Start over</button>}
      </div>
      <div className="scd-tl" aria-label="Sample timeline" data-testid="timeline">
        <div className="scd-lane"><span>V2 Title</span><div>{state.title && <i className="scd-clip scd-c-title" style={{ left: 0, width: px(3) }}>Aero Blender</i>}</div></div>
        <div className="scd-lane"><span>V1</span><div>
          {state.talk > 0 && <i className="scd-clip scd-c-talk" style={{ left: 0, width: px(state.talk) }}>talk-run.webm</i>}
          {state.hasBroll && <i className="scd-clip scd-c-broll" style={{ left: px(state.talk), width: px(state.broll) }}>broll.webm{state.broll === 3 ? ' 2x' : ''}</i>}
          {state.dissolve && <b className="scd-join" style={{ left: px(state.talk) }} title="Cross dissolve" />}
        </div></div>
        <div className="scd-lane"><span>A1 SFX</span><div>{state.sfx && <i className="scd-clip scd-c-sfx" style={{ left: px(state.talk), width: px(1) }}>whoosh</i>}</div></div>
      </div>
      <ul className="scd-chips" aria-label="Project settings">
        <li data-testid="chip-length">Length {total ? `${total.toFixed(2)} s` : 'empty'}</li>
        <li>{state.vertical ? '9:16 vertical' : '16:9 widescreen'}</li>
        <li className={state.grade ? 'scd-on' : ''}>{state.grade ? 'Warm grade on' : 'No grade'}</li>
        <li className={state.exported ? 'scd-on' : ''}>{state.exported ? 'Exported (sample)' : 'Not exported'}</li>
      </ul>
      <p className="scd-fine">Replies and tool names are from a real run of the editor with an OpenAI model. In the editor, press Undo to take back any step.</p>
    </section>
  );
}

// ---- Cut the silences -----------------------------------------------------------------------------------------------------------
export interface Pause { id: string; from: number; to: number }
export const SAMPLE_PAUSES: Pause[] = [
  { id: 'a', from: 4.8, to: 5.4 },
  { id: 'b', from: 7.4, to: 9.9 },
  { id: 'c', from: 15.7, to: 18.2 },
];
export const CLIP_SECONDS = 24;
/** A pause is cut when it is at least `min` long. Each cut keeps a short breath at both ends, like the editor's default. */
export const BREATH = 0.15;
export function cutSeconds(pauses: readonly Pause[], min: number): number {
  return pauses.filter((p) => p.to - p.from >= min).reduce((sum, p) => sum + Math.max(0, p.to - p.from - 2 * BREATH), 0);
}

function SilenceDemo() {
  const [min, setMin] = useState(1);
  const [cut, setCut] = useState(false);
  const removed = cut ? cutSeconds(SAMPLE_PAUSES, min) : 0;
  const left = (x: number) => `${(x / CLIP_SECONDS) * 100}%`;
  return (
    <section data-testid="demo-silence" aria-labelledby="scd-h-silence">
      <h2 id="scd-h-silence">Cut the dead air</h2>
      <p className="scd-sub">A 24 second talking clip with three pauses. Choose how long a pause must be, then remove the silences.</p>
      <div className="scd-wave" aria-label="Sample audio with three pauses">
        {SAMPLE_PAUSES.map((p) => {
          const long = p.to - p.from >= min;
          return <i key={p.id} data-testid={`pause-${p.id}`} className={`scd-pause${cut && long ? ' scd-gone' : ''}`} style={{ left: left(p.from), width: left(p.to - p.from) }}>{(p.to - p.from).toFixed(1)} s</i>;
        })}
      </div>
      <div className="scd-row">
        <label className="scd-field">Shortest pause to cut: {min.toFixed(1)} s
          <input type="range" min={0.5} max={3} step={0.1} value={min} onChange={(e) => { setMin(Number(e.target.value)); setCut(false); }} data-testid="min-pause" />
        </label>
        <button type="button" className="scd-btn" data-testid="remove-silences" onClick={() => setCut(true)}>Remove silences</button>
        {cut && <button type="button" className="scd-btn scd-ghost" onClick={() => setCut(false)}>Undo</button>}
      </div>
      <p className="scd-note" role="status" data-testid="silence-note">
        {cut
          ? `Removed ${removed.toFixed(2)} s. The clip is now ${(CLIP_SECONDS - removed).toFixed(2)} s and later clips moved up.`
          : `Pauses of ${min.toFixed(1)} s or longer will be cut. A short breath is kept at each end.`}
      </p>
      <p className="scd-fine">In the editor this runs on your computer with a voice detector, and only works after you turn on Remove silence (local VAD) in Settings, Local models, Local transcription.</p>
    </section>
  );
}

// ---- Review team ----------------------------------------------------------------------------------------------------------------
export interface PlanEdit { id: string; role: string; text: string }
export const PLAN: PlanEdit[] = [
  { id: 'e1', role: 'Copy', text: 'Shorten the title to "Aero Blender".' },
  { id: 'e2', role: 'Layout', text: 'Move the title up so it clears the speaker.' },
  { id: 'e3', role: 'Source audio', text: 'Lower the background hum by 6 dB.' },
  { id: 'e4', role: 'Mix', text: 'Duck the whoosh to -8 dB under the voice.' },
  { id: 'e5', role: 'Pacing & trims', text: 'Trim 0.4 s of dead air at the end of the b-roll.' },
];

function ReviewDemo() {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => Object.fromEntries(PLAN.map((e) => [e.id, true])));
  const [applied, setApplied] = useState<number | null>(null);
  const count = PLAN.filter((e) => checked[e.id]).length;
  return (
    <section data-testid="demo-review" aria-labelledby="scd-h-review">
      <h2 id="scd-h-review">A second opinion before you export</h2>
      <p className="scd-sub">Specialist agents each propose edits. Untick what you do not want, then apply the rest in one step.</p>
      <ul className="scd-plan">
        {PLAN.map((e) => (
          <li key={e.id}><label className="scd-check"><input type="checkbox" checked={!!checked[e.id]} onChange={(ev) => { setChecked({ ...checked, [e.id]: ev.target.checked }); setApplied(null); }} />
            <strong>{e.role}</strong> {e.text}</label></li>
        ))}
      </ul>
      <div className="scd-row">
        <button type="button" className="scd-btn scd-ghost" onClick={() => { setChecked(Object.fromEntries(PLAN.map((e) => [e.id, true]))); setApplied(null); }}>Select all</button>
        <button type="button" className="scd-btn scd-ghost" onClick={() => { setChecked(Object.fromEntries(PLAN.map((e) => [e.id, false]))); setApplied(null); }}>Clear selection</button>
        <button type="button" className="scd-btn" data-testid="apply-checked" disabled={count === 0} onClick={() => setApplied(count)}>Apply checked ({count})</button>
      </div>
      <p className="scd-note" role="status" data-testid="review-note">
        {applied === null ? 'Nothing changes until you press Apply checked.' : `Applied ${applied} edit${applied === 1 ? '' : 's'} in one step. Undo once to revert them all. This is a demo: nothing was changed.`}
      </p>
    </section>
  );
}

// ---- Product library ------------------------------------------------------------------------------------------------------------
export const POINTS = ['Self-cleaning in 30 seconds', 'Three speeds', 'Quiet motor', 'Dishwasher-safe jar'];

function ProductDemo() {
  const [on, setOn] = useState<Record<string, boolean>>({ [POINTS[0]]: true, [POINTS[1]]: true });
  const picked = POINTS.filter((p) => on[p]);
  const brief = `Make a 15 second vertical product video for the Aero Blender. ${picked.length ? `Lead with: ${picked.join('; ')}.` : 'Pick at least one selling point.'}`;
  return (
    <section data-testid="demo-product" aria-labelledby="scd-h-product">
      <h2 id="scd-h-product">Videos that stay on message</h2>
      <p className="scd-sub">Save a product once, with its selling points and pictures, then pick it in chat.</p>
      <article className="scd-product">
        <div className="scd-photo" aria-hidden="true">Aero Blender</div>
        <div>
          <strong>Aero Blender</strong>
          <p className="scd-sub">Choose the selling points this video should lead with.</p>
          {POINTS.map((p) => (
            <label className="scd-check" key={p}><input type="checkbox" checked={!!on[p]} onChange={(e) => setOn({ ...on, [p]: e.target.checked })} />{p}</label>
          ))}
        </div>
      </article>
      <p className="scd-brief" data-testid="product-brief">{brief}</p>
      <p className="scd-fine">The product library lives in the editor and can be exported and imported as a file. This sample only builds the message the agent would receive.</p>
    </section>
  );
}

const CSS = `
.scd{--scd-accent:#d9ff00;background:#0b0d12;color:#e7e9ee;min-height:100%;font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.scd *{box-sizing:border-box}
.scd-wrap{max-width:1080px;margin:0 auto;padding:28px 20px 64px}
.scd-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-bottom:18px;border-bottom:1px solid #232734}
.scd-brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:20px}.scd-brand b{color:var(--scd-accent)}
.scd a.scd-btn{text-decoration:none;display:inline-block}
.scd h1{font-size:clamp(26px,4vw,38px);line-height:1.15;margin:28px 0 8px;letter-spacing:-.02em}
.scd h2{font-size:22px;margin:24px 0 4px}
.scd-lead{color:#aab1c2;max-width:64ch;margin:0 0 6px}
.scd-hero{position:relative;margin:18px 0 8px;border:1px solid #232734;border-radius:16px;overflow:hidden;aspect-ratio:16/7.5;min-height:220px;background:#0b0d12 center top/cover no-repeat}
.scd-hero-text{position:absolute;left:32px;bottom:28px;max-width:34%}.scd-hero h1{margin:0}.scd-hero h1 b{color:var(--scd-accent)}.scd-hero p{margin:8px 0 0;color:#aab1c2}
.scd-banner{margin:16px 0;padding:10px 14px;border:1px solid #2c3550;background:#121829;border-radius:10px;color:#c9d2ee;font-size:14px}
.scd-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;list-style:none;padding:0;margin:20px 0}
.scd-steps li{border:1px solid #232734;border-radius:12px;padding:12px 14px;background:#10131b}.scd-steps strong{display:block;margin-bottom:2px}.scd-steps span{color:#aab1c2;font-size:14px}
.scd-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:22px 0 8px}
.scd-tab{background:transparent;color:#c9d0e0;border:1px solid #2f364b;border-radius:999px;padding:8px 16px;cursor:pointer;font:inherit}
.scd-tab[aria-selected=true]{border-color:var(--scd-accent);color:var(--scd-accent);box-shadow:inset 3px 0 0 var(--scd-accent)}
.scd-tab:focus-visible,.scd-btn:focus-visible,.scd input:focus-visible{outline:2px solid var(--scd-accent);outline-offset:2px}
.scd-panel{border:1px solid #232734;border-radius:14px;background:#0f121a;padding:6px 18px 20px}
.scd-sub{color:#aab1c2;margin:0 0 14px}.scd-fine{color:#8b93a7;font-size:13px;margin:12px 0 0}
.scd-note{margin:12px 0;color:#cfe3ff;font-size:14px}.scd-empty{color:#8b93a7;margin:0}
.scd-btn{background:transparent;color:#e7e9ee;border:1px solid var(--scd-accent);box-shadow:inset 3px 0 0 var(--scd-accent);border-radius:10px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer;text-align:left}
.scd-btn:hover{box-shadow:inset 3px 0 0 var(--scd-accent),0 0 0 1px var(--scd-accent)}
.scd-btn[disabled]{opacity:.45;cursor:not-allowed}.scd-ghost{border-color:#2f364b;box-shadow:none;color:#c9d0e0}
.scd-row{display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin:12px 0}
.scd-field{display:flex;flex-direction:column;gap:4px;font-size:14px;color:#c9d0e0;flex:1 1 240px}
.scd-chat{border:1px solid #232734;border-radius:12px;background:#10131b;padding:12px 14px;min-height:96px;max-height:340px;overflow:auto}
.scd-turn{margin-bottom:12px}.scd-user{margin:0;padding:8px 12px;border:1px solid #2f364b;border-radius:10px;background:#161a25;width:fit-content;max-width:100%}
.scd-tools{margin:4px 0 0;font:12px ui-monospace,Menlo,monospace;color:#8b93a7}.scd-agent{margin:4px 0 0;color:#e7e9ee}
.scd-tl{border:1px solid #232734;border-radius:12px;background:#10131b;padding:10px;margin:14px 0 8px}
.scd-lane{display:grid;grid-template-columns:78px 1fr;align-items:center;gap:8px;margin:4px 0}.scd-lane>span{font-size:12px;color:#8b93a7}
.scd-lane>div{position:relative;height:30px;border-radius:6px;background:#0b0d12;border:1px dashed #232734}
.scd-clip{position:absolute;top:2px;bottom:2px;border-radius:5px;border:1px solid var(--scd-accent);padding:0 6px;font-size:12px;line-height:24px;font-style:normal;color:#e7e9ee;overflow:hidden;white-space:nowrap;background:transparent}
.scd-c-broll{border-color:#7aa2ff}.scd-c-title{border-color:#f0cf73}.scd-c-sfx{border-color:#7be0ad}
.scd-join{position:absolute;top:0;bottom:0;width:10px;margin-left:-5px;border-left:1px solid var(--scd-accent);border-right:1px solid var(--scd-accent);background:repeating-linear-gradient(45deg,transparent 0 3px,#ffffff22 3px 6px)}
.scd-chips{display:flex;gap:8px;flex-wrap:wrap;list-style:none;padding:0;margin:8px 0}
.scd-chips li{border:1px solid #2f364b;border-radius:999px;padding:3px 12px;font-size:13px;color:#aab1c2}.scd-chips .scd-on{border-color:var(--scd-accent);color:var(--scd-accent)}
.scd-wave{position:relative;height:56px;border:1px solid #232734;border-radius:10px;background:repeating-linear-gradient(90deg,#1b2030 0 2px,transparent 2px 6px)}
.scd-pause{position:absolute;top:6px;bottom:6px;border:1px dashed #8a6a1c;border-radius:6px;background:#8a6a1c22;font-size:11px;font-style:normal;color:#f0cf73;display:grid;place-items:center;overflow:hidden}
.scd-gone{border-color:var(--scd-accent);background:#0b0d12;color:var(--scd-accent);text-decoration:line-through}
.scd-plan{list-style:none;padding:0;margin:8px 0;display:grid;gap:6px}.scd-check{display:flex;gap:8px;align-items:flex-start;font-size:14px;margin:4px 0}
.scd-product{display:grid;grid-template-columns:150px 1fr;gap:14px;border:1px solid #232734;border-radius:12px;padding:12px;background:#10131b}
.scd-photo{border:1px solid #2f364b;border-radius:10px;display:grid;place-items:center;min-height:110px;color:var(--scd-accent);font-weight:700;text-align:center}
.scd-brief{border:1px solid var(--scd-accent);border-radius:10px;padding:10px 14px;margin:14px 0 0}
.scd-cta{margin-top:28px;display:flex;gap:12px;flex-wrap:wrap}
.scd-foot{margin-top:30px;color:#8b93a7;font-size:13px;border-top:1px solid #232734;padding-top:16px}
@media (max-width:700px){.scd-hero{aspect-ratio:16/10}.scd-hero-text{left:18px;bottom:16px;max-width:90%}}
@media (max-width:560px){.scd-product{grid-template-columns:1fr}.scd-lane{grid-template-columns:56px 1fr}}
@media (prefers-reduced-motion:no-preference){.scd-btn,.scd-tab{transition:box-shadow .15s}}
`;

export default function SmartChatDemo({ openUrl = '/studio/smartchat', aboutUrl = '/studios/smartchat/', accent = '#d9ff00', headerSrc }: SmartChatDemoProps) {
  const [tab, setTab] = useState<TabId>('chat');
  return (
    <div className="scd" data-testid="smartchat-demo" style={{ ['--scd-accent' as string]: accent }}>
      <style>{CSS}</style>
      <div className="scd-wrap">
        <header className="scd-top">
          <div className="scd-brand"><span>Smart<b>Chat</b></span></div>
          <a className="scd-btn" href={openUrl}>Open SmartChat</a>
        </header>
        {headerSrc && (
          <div className="scd-hero" data-testid="demo-header" style={{ backgroundImage: `url(${headerSrc})` }}>
            <div className="scd-hero-text">
              <h1>Try Smart<b>Chat</b></h1>
              <p>Say what you want. The agent edits the timeline.</p>
            </div>
          </div>
        )}
        {!headerSrc && <h1>Try SmartChat</h1>}
        <p className="scd-lead">Four small working samples of the chat-driven video editor: build a short video by chatting, cut the dead air, get a second opinion from review agents and keep product videos on message.</p>
        <p className="scd-banner" data-testid="demo-banner">This is a demo with made-up sample data. Nothing is uploaded, edited, generated or exported, and you do not need to sign in.</p>
        <ol className="scd-steps">{STEPS.map((s) => <li key={s.title}><strong>{s.title}</strong><span>{s.body}</span></li>)}</ol>
        <div className="scd-tabs" role="tablist" aria-label="Demos">
          {TABS.map((t) => (
            <button key={t.id} id={`scd-tab-${t.id}`} role="tab" type="button" className="scd-tab" aria-selected={tab === t.id} aria-controls="scd-panel" onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div className="scd-panel" id="scd-panel" role="tabpanel" aria-labelledby={`scd-tab-${tab}`}>
          {tab === 'chat' && <ChatDemo />}
          {tab === 'silence' && <SilenceDemo />}
          {tab === 'review' && <ReviewDemo />}
          {tab === 'product' && <ProductDemo />}
        </div>
        <div className="scd-cta">
          <a className="scd-btn" href={openUrl}>Open SmartChat</a>
          <a className="scd-btn scd-ghost" href={aboutUrl}>About SmartChat</a>
        </div>
        <p className="scd-foot">SmartChat is built on the open-source OpenChatCut editor (AGPL-3.0). Access comes with SmartVideo full access.</p>
      </div>
    </div>
  );
}
