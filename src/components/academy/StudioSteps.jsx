// Step-by-step Learn view for the studio lessons (tracks 17-23): numbered step cards, each with a copyable example,
// what you should see, a slice of the real studio tour (or a screenshot), and a Done box. Lessons without `steps`
// (the older tracks) never reach this file.
import React, { useEffect, useRef, useState } from 'react';
import { navigate } from '../../lib/router.js';
import { Icon } from './icons.jsx';
import { cardCls, GhostBtn, PrimaryBtn, ProgressBar } from './ui.jsx';

const STEPS_KEY = 'academy_steps';

function readAll() {
  try {
    const raw = localStorage.getItem(STEPS_KEY);
    const data = raw ? JSON.parse(raw) : {};
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

/** Forget every ticked step (the hub's "Reset progress"). */
export function clearStepProgress() {
  try { localStorage.removeItem(STEPS_KEY); } catch { /* storage unavailable */ }
}

// Which steps of a lesson are ticked, kept in this browser only. Storage can be missing or blocked, so every access is guarded.
export function useStepProgress(lessonId) {
  const [done, setDone] = useState(() => { const saved = readAll()[lessonId]; return Array.isArray(saved) ? saved : []; });
  useEffect(() => {
    const saved = readAll()[lessonId];
    setDone(Array.isArray(saved) ? saved : []);
  }, [lessonId]);
  const toggle = (n) => {
    setDone((prev) => {
      const next = prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n].sort((a, b) => a - b);
      try {
        const all = readAll();
        all[lessonId] = next;
        localStorage.setItem(STEPS_KEY, JSON.stringify(all));
      } catch { /* storage unavailable: progress lasts for this visit only */ }
      return next;
    });
  };
  return { done, toggle };
}

// A slice of the studio tour: a poster until Play is pressed (nothing downloads on open), then the tour video
// from the step's start time, paused again when the slice ends.
export function SegmentPlayer({ media }) {
  const [playing, setPlaying] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const v = ref.current;
    if (!playing || !v) return undefined;
    const onTime = () => {
      if (v.currentTime >= media.end) {
        v.pause();
        v.currentTime = media.start;
      }
    };
    v.addEventListener('timeupdate', onTime);
    return () => v.removeEventListener('timeupdate', onTime);
  }, [playing, media.start, media.end]);
  if (playing) {
    return (
      // The tour already has its captions burned in, so no caption track is added on top.
      <video
        ref={ref}
        className="w-full aspect-video rounded-xl bg-black"
        src={`${media.src}#t=${media.start},${media.end}`}
        poster={media.poster}
        controls
        autoPlay
        playsInline
      />
    );
  }
  return (
    <button
      onClick={() => setPlaying(true)}
      aria-label={`Play this step in the studio tour: ${media.label}`}
      className="group relative block w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/10"
    >
      <img src={media.poster} alt="" className="absolute inset-0 w-full h-full object-cover" loading="lazy" decoding="async" />
      <span className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/15 transition">
        <span className="rounded-full bg-white text-neutral-900 w-12 h-12 flex items-center justify-center shadow-xl group-hover:scale-105 transition">
          <Icon name="Play" size={18} />
        </span>
      </span>
      <span className="absolute left-2 bottom-2 text-[11px] font-medium bg-black/70 text-white px-2 py-0.5 rounded-full">
        Watch this step · {Math.max(1, Math.round(media.end - media.start))}s
      </span>
    </button>
  );
}

// A finished example for a step that produces a result (the tour slices only show the controls). Poster first; the video is
// created when it is played. Labeled as an example because the learner's own result will differ.
function ExampleResult({ media }) {
  const [playing, setPlaying] = useState(false);
  const isClip = media.kind === 'clip' && media.src;
  return (
    <div>
      {isClip && playing ? (
        <video className="w-full aspect-video rounded-xl bg-black" src={media.src} poster={media.poster} controls autoPlay playsInline />
      ) : isClip ? (
        <button
          onClick={() => setPlaying(true)}
          aria-label={`Play an example result: ${media.label}`}
          className="group relative block w-full aspect-video rounded-xl overflow-hidden bg-black border border-white/10"
        >
          <img src={media.poster} alt="" className="absolute inset-0 w-full h-full object-cover" loading="lazy" decoding="async" />
          <span className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/15 transition">
            <span className="rounded-full bg-white text-neutral-900 w-12 h-12 flex items-center justify-center shadow-xl group-hover:scale-105 transition">
              <Icon name="Play" size={18} />
            </span>
          </span>
        </button>
      ) : (
        <img src={media.poster} alt={media.label || ''} className="w-full rounded-xl border border-white/10" loading="lazy" decoding="async" />
      )}
      <p className="text-xs text-white/50 mt-1.5">Example of a finished result. Yours will differ with your inputs.</p>
    </div>
  );
}

function StepMedia({ media }) {
  if (!media) return null;
  if (media.type === 'example') return <ExampleResult media={media} />;
  if (media.type === 'clip') return <SegmentPlayer media={media} />;
  return <img src={media.src} alt={media.label || ''} className="w-full rounded-xl border border-white/10" loading="lazy" decoding="async" />;
}

function CopyExample({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    try {
      navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {});
    } catch { /* clipboard unavailable */ }
  };
  return (
    <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-black/30 px-3 py-2">
      <p className="flex-1 text-sm text-white/70 leading-relaxed">
        <span className="text-white/40 text-xs uppercase tracking-wide mr-2">Example</span>
        {text}
      </p>
      <button onClick={copy} className="shrink-0 text-xs text-white/50 hover:text-white transition">
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

// One step, in the Academy's list style: a small round check like the lesson rows, a text-sm title, text-sm body.
function StepItem({ step, isDone, onToggle, openRoute }) {
  // The studio to open from this step: the step's own studio (workflow lessons), else the lesson's studio on step 1.
  const target = step.studio || (step.n === 1 ? openRoute : null);
  const targetName = step.studioName || 'the studio';
  return (
    <li className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
      <button
        onClick={onToggle}
        role="checkbox"
        aria-checked={isDone}
        aria-label={`Step ${step.n} done`}
        title={isDone ? 'Mark as not done' : 'Mark as done'}
        className={
          'shrink-0 flex items-center justify-center w-6 h-6 rounded-full border text-xs font-semibold transition ' +
          (isDone
            ? 'bg-emerald-400/20 border-emerald-400/40 text-emerald-400 hover:bg-emerald-400/30'
            : 'border-white/20 text-white/60 hover:border-white/40')
        }
      >
        {isDone ? <Icon name="Check" size={14} /> : step.n}
      </button>
      <div className="flex-1 min-w-0 space-y-2.5">
        <p className="text-sm font-semibold text-white">{step.title}</p>
        <p className="text-sm text-white/70 leading-relaxed">{step.body}</p>
        {step.example ? <CopyExample text={step.example} /> : null}
        {step.expect ? (
          <p className="text-sm text-white/60 leading-relaxed">
            <span className="text-emerald-400 font-medium">You should see: </span>
            {step.expect}
          </p>
        ) : null}
        <StepMedia media={step.media} />
        {target ? (
          <GhostBtn onClick={() => navigate(target)} icon="ArrowRight">Open {targetName}</GhostBtn>
        ) : null}
      </div>
    </li>
  );
}

export function StepList({ lessonId, steps, openRoute, status, onToggleCompleted }) {
  const { done, toggle } = useStepProgress(lessonId);
  const total = steps.length;
  const count = steps.filter((s) => done.includes(s.n)).length;
  return (
    <div className={cardCls}>
      <div className="flex items-center justify-between gap-3 mb-2">
        <p className="text-sm font-semibold text-white">Do it</p>
        <span className="text-xs text-white/60">{count} of {total} done</span>
      </div>
      <ProgressBar completed={count} total={total} />
      <p className="text-xs text-white/50 mt-2 mb-4">Follow along in the studio and tick each step.</p>
      <ol className="divide-y divide-white/10">
        {steps.map((step) => (
          <StepItem key={step.n} step={step} isDone={done.includes(step.n)} onToggle={() => toggle(step.n)} openRoute={openRoute} />
        ))}
      </ol>
      {count === total && total > 0 && status !== 'completed' ? (
        <div className="mt-4 pt-4 border-t border-white/10">
          <PrimaryBtn onClick={onToggleCompleted} icon="Check">Mark lesson complete</PrimaryBtn>
        </div>
      ) : null}
    </div>
  );
}
