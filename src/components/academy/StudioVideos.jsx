// Academy: studio video guides. For every studio that has a tour video, a page that explains what you are watching,
// using the same content as the studio's guide page (/studios/<slug>): what it is, when to use it, and each feature's
// definition, why to use it, what it needs and its limits. The Timeline Editor also has a demo clip per feature, so its
// page has one section per clip. Lessons in the Academy catalog are generated from an upstream repo, so this is a
// hand-written section next to them (hub list + #/academy/studio/<slug>) rather than an edit to the catalog.
import React, { useEffect, useState } from 'react';
import GUIDE_INDEX from '../../data/studioGuideIndex.json';
import GUIDE_VIDEOS from '../../data/guideVideos.json';
import { clipsForStudio, formatClipDuration } from '../../lib/timelineClips.js';

const cardCls = 'rounded-2xl border border-white/10 bg-white/[0.03] p-4';
const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String((s || 0) % 60).padStart(2, '0')}`;

/** Studios that have a tour video, headline first: [{slug, name, shortDescription, seconds, poster, clips}]. */
export function studiosWithVideos() {
  const out = [];
  for (const cat of GUIDE_INDEX) {
    for (const g of cat.guides) {
      const tour = GUIDE_VIDEOS.studios?.[g.slug];
      const clips = clipsForStudio(g.slug);
      if (!tour && !clips.length) continue;
      out.push({
        slug: g.slug, name: g.name, shortDescription: g.shortDescription, features: g.features,
        seconds: tour?.seconds || 0,
        poster: tour ? `${tour.base || GUIDE_VIDEOS.base}/${g.slug}/poster.webp` : clips[0]?.poster,
        thumbnail: g.thumbnail, clips: clips.length,
      });
    }
  }
  // Studios with demo clips first, then alphabetical.
  return out.sort((a, b) => (b.clips ? 1 : 0) - (a.clips ? 1 : 0) || a.name.localeCompare(b.name));
}

/** Hub section: the studios with videos, as cards that open the studio's video guide. */
export function StudioVideosHub({ onOpenStudio }) {
  const studios = React.useMemo(studiosWithVideos, []);
  const [showAll, setShowAll] = useState(false);
  if (!studios.length) return null;
  const shown = showAll ? studios : studios.slice(0, 6);
  return (
    <div className="mt-8" data-testid="academy-studio-videos">
      <div className="flex items-end justify-between gap-3 mb-3">
        <div>
          <p className="text-sm font-semibold text-white">Studio video guides</p>
          <p className="text-xs text-white/50 mt-0.5">
            Watch each studio in action and read what every feature does. {studios.length} studios have videos.
          </p>
        </div>
        {studios.length > 6 ? (
          <button
            onClick={() => setShowAll((v) => !v)}
            className="text-xs text-white/60 hover:text-white px-3 py-1.5 rounded-xl border border-white/10 hover:border-white/25 transition shrink-0"
          >
            {showAll ? 'Show fewer' : `Show all ${studios.length}`}
          </button>
        ) : null}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {shown.map((s) => (
          <button
            key={s.slug}
            onClick={() => onOpenStudio(s.slug)}
            data-help-name={`${s.name} video guide`}
            data-help-text={s.clips ? `Open the ${s.name} video guide: the tour plus ${s.clips} feature demos.` : `Open the ${s.name} video guide.`}
            className={cardCls + ' text-left hover:border-white/25 transition overflow-hidden p-0'}
          >
            <span className="relative block aspect-video bg-black">
              <img src={s.poster || s.thumbnail} alt="" loading="lazy" decoding="async" className="absolute inset-0 w-full h-full object-cover opacity-80" />
              <span className="absolute bottom-1.5 right-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                {s.clips ? `${s.clips} demos` : mmss(s.seconds)}
              </span>
            </span>
            <span className="block p-3">
              <span className="block text-sm font-semibold text-white">{s.name}</span>
              <span className="block text-xs text-white/50 mt-1 line-clamp-2">{s.shortDescription}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

const Row = ({ label, text }) => (text ? (
  <p className="text-xs text-white/60 mt-1.5"><span className="font-semibold text-white/80">{label}: </span>{text}</p>
) : null);

function Video({ src, poster, label }) {
  return <video controls preload="none" playsInline poster={poster} src={src} aria-label={label} className="w-full aspect-video rounded-xl border border-white/10 bg-black" />;
}

/** One studio's video guide: the tour, an overview, and each feature explained (with its clip when it has one). */
export function StudioVideoView({ slug, onBack }) {
  const [guide, setGuide] = useState(undefined);

  useEffect(() => {
    let live = true;
    import('../../data/studioGuides.js')
      .then((m) => { if (live) setGuide(m.getGuide(slug) || null); })
      .catch(() => { if (live) setGuide(null); });
    return () => { live = false; };
  }, [slug]);

  if (guide === undefined) return <div className="w-full max-w-4xl text-sm text-white/50">Loading the video guide…</div>;
  if (!guide) {
    return (
      <div className="w-full max-w-4xl">
        <button onClick={onBack} className="text-sm text-white/60 hover:text-white mb-4">← All Academy tracks</button>
        <p className="text-sm text-white/70">There is no video guide for “{slug}”.</p>
      </div>
    );
  }

  const clipSections = guide.clips || [];
  const featuresWithoutClip = guide.features.filter((f) => !(f.clips && f.clips.length));

  return (
    <div className="w-full max-w-4xl" data-testid="academy-studio-video-view">
      <button onClick={onBack} className="text-sm text-white/60 hover:text-white mb-4">← All Academy tracks</button>
      <p className="text-xs uppercase tracking-wide text-white/40">Studio video guide</p>
      <h1 className="text-3xl font-black text-white tracking-tight mt-1">{guide.name}</h1>
      <p className="text-sm text-white/60 mt-2 max-w-2xl">{guide.fullDescription || guide.description || guide.shortDescription}</p>
      <div className="flex flex-wrap gap-2 mt-4">
        <a href={`/studios/${guide.slug}/`} className="inline-flex items-center rounded-xl border border-white/15 text-white/80 text-xs px-3 py-1.5 hover:bg-white/5 hover:text-white transition">Read the full guide</a>
        <a href={`/${guide.route}`} className="inline-flex items-center rounded-xl border border-white/15 text-white/80 text-xs px-3 py-1.5 hover:bg-white/5 hover:text-white transition">Open {guide.name}</a>
      </div>

      {guide.tour ? (
        <div className="mt-6">
          <p className="text-sm font-semibold text-white mb-2">Watch the {guide.name} tour · {mmss(guide.tour.seconds)}</p>
          <Video src={guide.tour.video} poster={guide.tour.poster} label={`${guide.name} tour video`} />
        </div>
      ) : null}

      {guide.whenToUse.length ? (
        <div className={cardCls + ' mt-6'}>
          <p className="text-sm font-semibold text-white mb-2">When to use it</p>
          <ul className="list-disc pl-5 space-y-1 text-sm text-white/70">{guide.whenToUse.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      ) : null}

      {clipSections.length ? (
        <div className="mt-8">
          <p className="text-sm font-semibold text-white">Feature demos ({clipSections.length})</p>
          <p className="text-xs text-white/50 mt-0.5 mb-4">Short screen recordings made in the real editor, each followed by what its features do.</p>
          <div className="space-y-6">
            {clipSections.map((c) => {
              const feats = guide.features.filter((f) => (f.clips || []).some((x) => x.id === c.id));
              return (
                <section key={c.id} id={`demo-${c.id}`} className={cardCls} data-testid={`academy-demo-${c.id}`}>
                  <h2 className="text-lg font-bold text-white">{c.title} <span className="text-xs font-semibold text-white/40 ml-1">{formatClipDuration(c.seconds)}</span></h2>
                  <p className="text-sm text-white/60 mt-1 mb-3">{c.summary}</p>
                  <Video src={c.video} poster={c.poster} label={`${c.title} demo video`} />
                  {feats.map((f) => (
                    <div key={f.id} className="mt-4 border-t border-white/10 pt-3">
                      <p className="text-sm font-semibold text-white">{f.name}</p>
                      <p className="text-sm text-white/70 mt-1">{f.definition}</p>
                      <Row label="Why use it" text={f.whyToUse} />
                      <Row label="What you need" text={f.inputRequired} />
                      <Row label="Limits" text={f.restrictions} />
                      <a href={`/studios/${guide.slug}/#feature-${f.id}`} className="inline-block mt-2 text-xs text-cyan-300 hover:text-cyan-200">Open this feature in the guide →</a>
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
        </div>
      ) : null}

      {(clipSections.length ? featuresWithoutClip : guide.features).length ? (
        <div className="mt-8">
          <p className="text-sm font-semibold text-white mb-3">{clipSections.length ? 'More features' : `Every ${guide.name} feature, explained`}</p>
          <div className="space-y-2">
            {(clipSections.length ? featuresWithoutClip : guide.features).map((f) => (
              <details key={f.id} className={cardCls + ' py-3'}>
                <summary className="cursor-pointer text-sm font-semibold text-white">{f.name}</summary>
                <p className="text-sm text-white/70 mt-2">{f.definition}</p>
                <Row label="Why use it" text={f.whyToUse} />
                <Row label="What you need" text={f.inputRequired} />
                <Row label="Limits" text={f.restrictions} />
              </details>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
