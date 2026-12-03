// The "See" tab of the Timeline Editor lesson: one section per demo clip, each with the guide's explanation of the
// features it shows. Data-driven from src/data/timelineClips.json (clips) and src/data/askKb/timeline.json (text), the
// same sources as the landing section and the guide page.
import React from 'react';
import { allClips, formatClipDuration } from '../../lib/timelineClips.js';
import { slugify } from '../../data/studioGuides.core.js';
import { navigate } from '../../lib/router.js';
import { goTo } from '../../lib/routeUrl.js';
import TIMELINE_KB from '../../data/askKb/timeline.json';

const cardCls = 'rounded-2xl border border-white/10 bg-white/[0.03] p-4';
const FEATURES = new Map((TIMELINE_KB.featureExplanations || []).map((f) => [slugify(f.feature), f]));

const Row = ({ label, text }) => (text ? (
  <p className="text-xs text-white/60 mt-1.5"><span className="font-semibold text-white/80">{label}: </span>{text}</p>
) : null);

export function LessonClips() {
  const clips = allClips();
  if (!clips.length) return null;
  return (
    <div data-testid="lesson-clips">
      <p className="text-sm text-white/60 mb-3">
        {clips.length} short screen recordings made in the real editor, one per feature. Each is followed by what the feature does.
      </p>
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          onClick={() => navigate('timeline')}
          className="inline-flex items-center rounded-xl border border-white/15 text-white text-sm px-3 py-2 hover:bg-white/5 transition"
        >
          Open Timeline Editor
        </button>
        <button
          onClick={() => goTo('academy/studio/timeline-editor')}
          className="inline-flex items-center rounded-xl border border-white/15 text-white/80 text-sm px-3 py-2 hover:bg-white/5 transition"
        >
          Studio video guide
        </button>
      </div>
      <div className="space-y-6">
        {clips.map((c, i) => {
          const features = (c.featureIds || []).map((id) => (FEATURES.has(id) ? { id, ...FEATURES.get(id) } : null)).filter(Boolean);
          return (
            <section key={c.id} id={`clip-${c.id}`} className={cardCls} data-testid={`lesson-clip-${c.id}`}>
              <p className="text-xs uppercase tracking-wide text-white/40">Demo {i + 1} of {clips.length}</p>
              <h3 className="text-lg font-bold text-white">
                {c.title} <span className="text-xs font-semibold text-white/40 ml-1">{formatClipDuration(c.seconds)}</span>
              </h3>
              <p className="text-sm text-white/60 mt-1 mb-3">{c.summary}</p>
              <video
                controls
                preload="none"
                playsInline
                poster={c.poster}
                src={c.video}
                aria-label={`${c.title} demo video`}
                className="w-full aspect-video rounded-xl border border-white/10 bg-black"
              />
              {features.map((f) => (
                <div key={f.id} className="mt-4 border-t border-white/10 pt-3">
                  <p className="text-sm font-semibold text-white">{f.feature}</p>
                  <p className="text-sm text-white/70 mt-1">{f.explanation}</p>
                  <Row label="Why use it" text={f.whyToUse} />
                  <Row label="What you need" text={f.inputRequired} />
                  <Row label="Limits" text={f.restrictions} />
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
