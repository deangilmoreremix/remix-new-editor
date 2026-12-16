'use client';

/**
 * SmartSales AI Academy: 22 sales modules in three tracks. Progress, knowledge-check results and exercise answers are
 * saved on this device under the signed-in customer (IndexedDB, see Storage.ts).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LESSONS } from '../../data/smartsales/lessons.js';
import { type LessonProgress } from './Storage';
import { useSmartSalesStorage } from './useSmartSalesStorage';

export const SMARTSALES_TRACKS = ['beginner', 'intermediate', 'advanced'] as const;
type Track = (typeof SMARTSALES_TRACKS)[number];
const TRACK_LABELS: Record<Track, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const DIFFICULTY_LABELS: Record<string, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

interface Lesson {
  id: string; number: number; title: string; track: Track; objective: string; lesson: string; example: string; script: string;
  mistakes: string[]; exercise: string; practice: { industry: string; objection: string; difficulty: string }; evaluation: string[];
  knowledgeCheck: { question: string; options: string[]; answer: string; explanation: string }; next: string | null;
}
const ALL = LESSONS as unknown as Lesson[];
const BY_ID = new Map(ALL.map((l) => [l.id, l]));
const inTrack = (t: Track) => ALL.filter((l) => l.track === t);

export interface AcademyPracticeContext { industryId: string; objectionId: string; difficulty: string; lessonId: string; source: 'academy' }
export interface SmartSalesAcademyProps {
  customerId: string;
  onPractice?: (ctx: AcademyPracticeContext) => void;
  /** Opens a module (Progress' "Open module"). `n` changes per request so the same module can be asked for twice. */
  openLesson?: { id: string; n: number } | null;
}

/** Copies text; resolves false when the browser blocks the clipboard. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

const paragraphs = (t: string) => t.split(/\n\n+/).filter(Boolean);

export function SmartSalesAcademy({ customerId, onPractice, openLesson }: SmartSalesAcademyProps) {
  const { storage, error } = useSmartSalesStorage(customerId);
  const [progress, setProgress] = useState<Record<string, LessonProgress>>({});
  const [loaded, setLoaded] = useState(false);
  const [track, setTrack] = useState<Track>('beginner');
  const [activeId, setActiveId] = useState<string>(ALL[0].id);
  const [pick, setPick] = useState<{ lessonId: string; index: number } | null>(null);
  const [draft, setDraft] = useState<{ lessonId: string; text: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    if (!storage) { setProgress({}); setLoaded(true); return; }
    (async () => {
      try {
        const [all, lastId] = await Promise.all([storage.allProgress(), storage.getSetting<string>('academy:active')]);
        if (cancelled) return;
        setProgress(all);
        if (lastId && BY_ID.has(lastId)) { setActiveId(lastId); setTrack(BY_ID.get(lastId)!.track); }
      } catch { if (!cancelled) setNotice('Your saved progress could not be read.'); }
      if (!cancelled) setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [storage]);

  const lesson = BY_ID.get(activeId) || ALL[0];
  const p = progress[lesson.id] || {};
  const exerciseText = draft && draft.lessonId === lesson.id ? draft.text : p.exercise?.answer || '';

  const save = useCallback(async (id: string, patch: Partial<LessonProgress>) => {
    setProgress((cur) => ({ ...cur, [id]: { ...(cur[id] || {}), ...patch } }));
    if (!storage) { setNotice('Sign in to keep your progress between visits.'); return; }
    try { await storage.saveLessonProgress(id, patch); setNotice(null); } catch (e) { setNotice(e instanceof Error ? e.message : 'Could not save.'); }
  }, [storage]);

  const open = (id: string) => {
    const l = BY_ID.get(id);
    if (!l) return;
    setActiveId(id); setTrack(l.track); setPick(null);
    storage?.setSetting('academy:active', id).catch(() => undefined);
    setTimeout(() => titleRef.current?.focus(), 0);
  };
  const lastOpenRequest = useRef(0);
  useEffect(() => {
    if (!openLesson || openLesson.n === lastOpenRequest.current || !loaded) return;
    lastOpenRequest.current = openLesson.n;
    open(openLesson.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openLesson, loaded]);
  const [copied, setCopied] = useState<string | null>(null);
  const copyScript = async () => { setCopied((await copyText(lesson.script)) ? lesson.id : 'failed'); };
  const openTrack = (t: Track) => {
    const ls = inTrack(t);
    open((ls.find((l) => !progress[l.id]?.completed) || ls[0]).id);
  };

  const answer = (index: number) => {
    const chosen = lesson.knowledgeCheck.options[index];
    const correct = chosen === lesson.knowledgeCheck.answer;
    setPick({ lessonId: lesson.id, index });
    const prev = p.quiz;
    void save(lesson.id, { quiz: { answer: chosen, correct, attempts: (prev?.attempts || 0) + 1, bestCorrect: !!prev?.bestCorrect || correct, at: Date.now() } });
  };

  const stats = (t: Track) => { const ls = inTrack(t); const done = ls.filter((l) => progress[l.id]?.completed).length; return { done, total: ls.length, pct: Math.round((done / ls.length) * 100) }; };
  const overallDone = ALL.filter((l) => progress[l.id]?.completed).length;
  const ts = stats(track);
  const quizDone = ALL.filter((l) => progress[l.id]?.quiz?.bestCorrect).length;
  const answered = pick && pick.lessonId === lesson.id ? pick : null;

  const practice = () => onPractice?.({ industryId: lesson.practice.industry, objectionId: lesson.practice.objection, difficulty: lesson.practice.difficulty, lessonId: lesson.id, source: 'academy' });
  const reset = async () => {
    if (typeof window !== 'undefined' && !window.confirm('Reset all Academy progress on this device?')) return;
    try { await storage?.resetProgress(); } catch { /* ignore */ }
    setProgress({}); setDraft(null); setPick(null); setActiveId(ALL[0].id); setTrack('beginner');
  };

  const lessonList = useMemo(() => inTrack(track), [track]);
  const sec = 'flex flex-col gap-2 border-t border-ss-line pt-4';
  const h4 = 'text-sm font-bold text-ss-brandtext';

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4 p-4 text-ss-ink sm:p-8 lg:px-12 lg:py-10" data-smartsales-academy>
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="ss-display text-3xl font-bold leading-tight sm:text-4xl">SmartSales Academy</h2>
            <p className="text-sm text-ss-ink2">Twenty-two practical modules on selling smart video and AI video services. Read the lesson, do the exercise, answer the check, then practise the scenario.</p>
          </div>
          <button type="button" onClick={reset} className="self-start rounded-full border border-ss-line2 px-3 py-1.5 text-xs font-bold text-ss-ink2 hover:border-ss-ink3 hover:text-ss-ink">Reset progress</button>
        </div>
        {error ? <p role="alert" className="rounded-xl border border-ss-warn/40 bg-ss-warn/10 px-3 py-2 text-sm text-ss-warn">{error}</p> : null}
        {notice ? <p role="status" className="text-xs text-ss-warn">{notice}</p> : null}
        <div className="flex flex-col gap-2" data-progress>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ss-ink2">
            <span className="font-semibold text-ss-ink">{TRACK_LABELS[track]} track: {ts.done} of {ts.total} complete</span>
            <span>Academy total: {overallDone} of {ALL.length}. Knowledge checks passed: {quizDone}.</span>
          </div>
          <div role="progressbar" aria-label={`${TRACK_LABELS[track]} track progress`} aria-valuemin={0} aria-valuemax={ts.total} aria-valuenow={ts.done} aria-valuetext={`${ts.done} of ${ts.total} ${TRACK_LABELS[track]} lessons complete`} className="h-2 w-full overflow-hidden rounded-full bg-ss-sunken">
            <div className="h-full rounded-full bg-ss-action transition-[width] duration-300" style={{ width: `${ts.pct}%` }} />
          </div>
        </div>
      </header>

      <nav aria-label="Academy tracks" className="flex flex-wrap gap-2">
        {SMARTSALES_TRACKS.map((t) => {
          const s = stats(t);
          return (
            <button key={t} type="button" data-track={t} aria-pressed={t === track} onClick={() => openTrack(t)} className={t === track ? 'rounded-full border border-ss-action bg-ss-action/15 px-3 py-1.5 text-xs font-bold text-ss-brandtext' : 'rounded-full border border-ss-line px-3 py-1.5 text-xs font-bold text-ss-ink2 hover:border-ss-ink3 hover:text-ss-ink'}>
              {TRACK_LABELS[t]} · {s.done}/{s.total}
            </button>
          );
        })}
      </nav>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="min-w-0 rounded-2xl border border-ss-line bg-ss-surface p-2">
          <h3 className="px-2 pb-2 pt-1 text-xs font-bold uppercase tracking-wide text-ss-ink3">{TRACK_LABELS[track]} modules</h3>
          <ol aria-label={`${TRACK_LABELS[track]} modules`} className="flex flex-col gap-1">
            {lessonList.map((l) => {
              const done = !!progress[l.id]?.completed;
              const current = l.id === lesson.id;
              return (
                <li key={l.id}>
                  <button type="button" data-lesson-id={l.id} aria-current={current ? 'true' : undefined} aria-label={`Module ${l.number}: ${l.title}${done ? ' (completed)' : ''}`} onClick={() => open(l.id)} className={current ? 'flex w-full items-start gap-3 rounded-xl bg-ss-sunken px-3 py-2 text-left text-sm font-semibold text-ss-ink' : 'flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left text-sm text-ss-ink2 hover:bg-ss-sunken hover:text-ss-ink'}>
                    <span aria-hidden="true" className={done ? 'grid h-6 w-6 flex-none place-items-center rounded-full border border-ss-action text-xs font-bold text-ss-brandtext' : 'grid h-6 w-6 flex-none place-items-center rounded-full border border-ss-line2 text-xs text-ss-ink3'}>{done ? '✓' : l.number}</span>
                    <span className="min-w-0 flex-1 break-words">{l.title}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <article data-lesson-detail={lesson.id} className="min-w-0 rounded-2xl border border-ss-line bg-ss-surface p-4 sm:p-6">
          <div className="flex flex-col gap-1">
            <p className="text-xs font-bold uppercase tracking-wide text-ss-ink3">Module {lesson.number} of {ALL.length} · {TRACK_LABELS[lesson.track]}</p>
            <h3 ref={titleRef} tabIndex={-1} data-lesson-title className="text-lg font-bold text-ss-ink focus:outline-none sm:text-xl">{lesson.title}</h3>
            <p className="text-sm font-semibold text-ss-brandtext">{lesson.objective}</p>
          </div>
          <div className="mt-4 flex flex-col gap-4">
            <section data-section="lesson" className={sec}><h4 className={h4}>The lesson</h4>{paragraphs(lesson.lesson).map((t, i) => <p key={i} className="text-sm leading-relaxed text-ss-ink">{t}</p>)}</section>
            <section data-section="example" className={sec}><h4 className={h4}>Worked example</h4>{paragraphs(lesson.example).map((t, i) => <p key={i} className="text-sm leading-relaxed text-ss-ink">{t}</p>)}</section>
            <section data-section="script" className={sec}><h4 className={h4}>Say it like this</h4><blockquote className="rounded-xl border-l-2 border-ss-action/70 bg-ss-surface px-4 py-3 text-sm italic leading-relaxed text-ss-ink">{lesson.script}</blockquote>
              <div className="flex items-center gap-3"><button type="button" data-copy-script onClick={() => void copyScript()} className="self-start rounded-full border border-ss-line2 px-3 py-1 text-xs font-bold text-ss-ink hover:border-ss-ink3">Copy script</button>
                {copied === lesson.id ? <span role="status" className="text-xs text-ss-good">Copied.</span> : copied === 'failed' ? <span role="alert" className="text-xs text-ss-warn">Your browser blocked copying. Select the text and copy it.</span> : null}</div></section>
            <section data-section="mistakes" className={sec}><h4 className={h4}>Common mistakes</h4><ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed text-ss-ink">{lesson.mistakes.map((m) => <li key={m}>{m}</li>)}</ul></section>
            <section data-section="exercise" className={sec}>
              <h4 className={h4}>Your exercise</h4>
              {paragraphs(lesson.exercise).map((t, i) => <p key={i} className="text-sm leading-relaxed text-ss-ink">{t}</p>)}
              <label htmlFor={`ex-${lesson.id}`} className="mt-1 text-xs font-semibold text-ss-ink2">Your answer</label>
              <textarea id={`ex-${lesson.id}`} rows={5} value={exerciseText} onChange={(e) => setDraft({ lessonId: lesson.id, text: e.target.value })} onBlur={() => { if (draft && draft.lessonId === lesson.id && draft.text !== (p.exercise?.answer || '')) void save(lesson.id, { exercise: { answer: draft.text, savedAt: Date.now() } }); }} placeholder="Write your answer here. It saves when you leave the box." className="w-full resize-y rounded-xl border border-ss-line bg-ss-surface px-3 py-2 text-sm text-ss-ink placeholder:text-ss-ink3 focus:border-ss-action focus:outline-none" />
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" data-save-exercise onClick={() => void save(lesson.id, { exercise: { answer: exerciseText, savedAt: Date.now() } })} className="rounded-full border border-ss-line2 px-4 py-1.5 text-xs font-bold text-ss-ink hover:border-ss-ink3">Save my answer</button>
                {p.exercise ? <span data-exercise-saved className="text-xs text-ss-good">Saved {new Date(p.exercise.savedAt).toLocaleDateString()}</span> : null}
              </div>
            </section>
            <section data-section="practice" className={sec}>
              <h4 className={h4}>Practice scenario</h4>
              <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
                {[['Industry', lesson.practice.industry.replace(/-/g, ' ')], ['Objection', lesson.practice.objection.replace(/-/g, ' ')], ['Difficulty', DIFFICULTY_LABELS[lesson.practice.difficulty] || lesson.practice.difficulty]].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-ss-surface px-3 py-2"><dt className="text-xs uppercase tracking-wide text-ss-ink3">{k}</dt><dd className="font-semibold capitalize text-ss-ink">{v}</dd></div>
                ))}
              </dl>
              <button type="button" data-practice disabled={!onPractice} title={onPractice ? undefined : 'Practice is unavailable here.'} onClick={practice} className="mt-1 self-start rounded-full bg-ss-action px-4 py-2 text-sm font-bold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">Practise this scenario</button>
            </section>
            <section data-section="evaluation" className={sec}><h4 className={h4}>How your practice call is graded</h4><ul className="flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed text-ss-ink">{lesson.evaluation.map((c) => <li key={c}>{c}</li>)}</ul></section>
            <section data-section="knowledge-check" className={sec}>
              <h4 className={h4}>Knowledge check</h4>
              <p id={`q-${lesson.id}`} className="text-sm font-semibold text-ss-ink">{lesson.knowledgeCheck.question}</p>
              <div role="group" aria-labelledby={`q-${lesson.id}`} className="flex flex-col gap-2">
                {lesson.knowledgeCheck.options.map((o, i) => {
                  const chosen = answered?.index === i;
                  const ok = o === lesson.knowledgeCheck.answer;
                  const cls = chosen ? (ok ? 'border-ss-action bg-ss-action/10 font-semibold text-ss-brandtext' : 'border-ss-bad/70 bg-ss-bad/10 font-semibold text-ss-bad') : 'border-ss-line text-ss-ink hover:border-ss-ink3 hover:text-ss-ink';
                  return <button key={o} type="button" data-option={i} aria-pressed={chosen} onClick={() => answer(i)} className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${cls}`}>{o}</button>;
                })}
              </div>
              <div data-check-feedback role={answered || p.quiz ? 'status' : undefined} className="flex flex-col gap-1">
                {answered ? <p className={`text-sm font-bold ${answered.index >= 0 && lesson.knowledgeCheck.options[answered.index] === lesson.knowledgeCheck.answer ? 'text-ss-brandtext' : 'text-ss-bad'}`}>{lesson.knowledgeCheck.options[answered.index] === lesson.knowledgeCheck.answer ? 'Correct.' : 'Not quite. Try again.'}</p> : p.quiz?.bestCorrect ? <p className="text-sm font-bold text-ss-brandtext">Correct. You already passed this check.</p> : null}
                {(answered || p.quiz?.bestCorrect) ? <p data-check-explanation className="text-sm leading-relaxed text-ss-ink2">{lesson.knowledgeCheck.explanation}</p> : null}
                {p.quiz ? <p className="text-xs text-ss-ink3">Attempts: {p.quiz.attempts}. Best result: {p.quiz.bestCorrect ? 'correct' : 'not yet correct'}.</p> : null}
              </div>
            </section>
          </div>
          <div className="mt-4 flex flex-col gap-2 border-t border-ss-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" data-complete-toggle aria-pressed={!!p.completed} disabled={!loaded} onClick={() => void save(lesson.id, { completed: !p.completed })} className={p.completed ? 'rounded-full border border-ss-action bg-ss-action/15 px-4 py-2 text-sm font-bold text-ss-brandtext' : 'rounded-full border border-ss-line2 px-4 py-2 text-sm font-bold text-ss-ink hover:border-ss-ink3 hover:text-ss-ink'}>{p.completed ? 'Completed — click to undo' : 'Mark lesson complete'}</button>
            <button type="button" data-next disabled={!lesson.next} onClick={() => lesson.next && open(lesson.next)} className="rounded-full bg-ss-ink px-4 py-2 text-sm font-bold text-ss-bg hover:opacity-90 disabled:cursor-not-allowed disabled:bg-ss-sunken disabled:text-ss-ink3">{lesson.next ? 'Next lesson' : 'End of this track'}</button>
          </div>
        </article>
      </div>
    </div>
  );
}

export default SmartSalesAcademy;
