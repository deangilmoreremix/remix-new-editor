'use client';

// The public demo for personalized thumbnails: how one video becomes a different thumbnail for every contact.
// It draws with the same engine as the designer (compileThumbnail + renderProject), so what you see here is what the
// designer exports. Nothing here calls an AI model or a server; the pictures are this site's own demo images.
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Hint } from '../../features/personalization/components/social-publishing/thumbnail/designer/designerUi';
import { loadImage, makeMeasure, naturalSize } from '../../features/personalization/components/social-publishing/thumbnail/designer/designerAssets';
import { renderProject, type DrawableImage } from '../../features/personalization/components/social-publishing/thumbnail/designer/render';
import { SAMPLE_DATA, TEMPLATES, TIPS, compileThumbnail, getTemplate, useTemplateFonts, type ThumbData, type ThumbTemplate, type TipKey } from '../../features/personalization/components/social-publishing/thumbnail/designer/personalized';

// The full designer is loaded only when someone opens it, so the demo page stays light.
const Designer = lazy(() => import('../../features/personalization/components/social-publishing/thumbnail/designer/ThumbnailDesigner'));

/** The pictures used by the demo. They are the app's own demo images, labelled as samples on the page. */
const PICTURES = {
  logo: '/icon-512.png',
  screenshot: '/landing-previews/app-window.jpg',
  photo: '/academy/07-ai-product-photography/images/perfume-bottle-studio.jpg',
  presenter: '/academy/10-ai-headshots-and-portraits/images/creative-studio-headshot.jpg',
} as const;

interface Contact { id: string; name: string; business: string; industry: string; offer: string; color: string; site: string }
/** Made-up sample contacts, shown as such on the page. */
export const SAMPLE_CONTACTS: Contact[] = [
  { id: 'priya', name: 'Priya', business: 'Nair Dental', industry: 'dental', offer: 'Free first consult', color: '#0e7490', site: 'nairdental.example' },
  { id: 'marcus', name: 'Marcus', business: 'Keystone Realty', industry: 'real estate', offer: 'Free home valuation', color: '#b45309', site: 'keystone.example' },
  { id: 'elena', name: 'Elena', business: 'Casa Verde', industry: 'restaurant', offer: 'Free dessert this week', color: '#15803d', site: 'casaverde.example' },
  { id: 'dev', name: 'Dev', business: 'Brightside Fitness', industry: 'fitness', offer: 'First week free', color: '#be123c', site: 'brightside.example' },
  { id: 'sofia', name: 'Sofía', business: 'Luma Studio', industry: 'beauty', offer: '', color: '#7c3aed', site: 'luma.example' },
  { id: 'tom', name: 'Tom', business: 'Hartley Accounting', industry: 'professional services', offer: 'Free tax check-up', color: '#1d4ed8', site: 'hartley.example' },
];

const STEPS: { title: string; body: string }[] = [
  { title: '1. One video', body: 'Record or upload your video once. It never changes.' },
  { title: '2. Your contacts', body: 'Bring a CSV, Lead Finder results or saved businesses. Names, logos, websites and offers use the same fields as the Personalization Modal.' },
  { title: '3. One layout', body: 'Pick one of 30 layouts, or take the suggested one. Simple rules choose by industry and the pictures you have.' },
  { title: '4. A thumbnail for each contact', body: 'Each contact gets their own still or animated thumbnail, drawn in your browser. Anything you do not have is left off, never invented.' },
];

const VARIABLES: { name: string; example: string; tip: TipKey }[] = [
  { name: 'First name', example: 'Hi Priya!', tip: 'firstName' },
  { name: 'Business name', example: 'Created for Nair Dental', tip: 'businessName' },
  { name: 'Website', example: 'nairdental.example', tip: 'website' },
  { name: 'Industry', example: 'Dental: picks a professional layout', tip: 'industry' },
  { name: 'Offer', example: 'Free first consult', tip: 'offer' },
  { name: 'Call to action', example: 'Watch your video', tip: 'cta' },
  { name: 'Landing page link', example: 'A QR code to their personal page', tip: 'landingUrl' },
  { name: 'Brand colour', example: 'The business\'s own colour', tip: 'brandColor' },
  { name: 'Brand font', example: 'Their approved typeface', tip: 'brandFont' },
  { name: 'Website screenshot', example: 'The real site beside you', tip: 'screenshot' },
  { name: 'Presenter photo', example: 'You, over the layout', tip: 'presenter' },
  { name: 'Business logo', example: 'Placed in the logo spot', tip: 'logo' },
];

type Loaded = Partial<Record<keyof typeof PICTURES, { img: DrawableImage; w: number; h: number; src: string }>>;
const blank = (): ThumbData => ({ ...SAMPLE_DATA, isSample: false, firstName: '', lastName: '', fullName: '', businessName: '', website: '', domain: '', offer: '', cta: '', durationSeconds: null, location: '', landingUrl: '', logoUrl: '', screenshotUrl: '', presenterUrl: '', contactPhotoUrl: '', photoUrls: [], productUrls: [], serviceUrls: [], qrUrl: '' });

function dataFor(c: Contact, has: { name: boolean; logo: boolean; screenshot: boolean; presenter: boolean; offer: boolean }, pics: Loaded): ThumbData {
  return {
    ...blank(),
    firstName: has.name ? c.name : '', fullName: has.name ? c.name : '', businessName: c.business, website: `https://${c.site}`, domain: c.site, industry: c.industry,
    offer: has.offer ? c.offer : '', cta: 'Watch your video', durationSeconds: 90, brandColor: c.color,
    logoUrl: has.logo ? pics.logo?.src ?? '' : '', screenshotUrl: has.screenshot ? pics.screenshot?.src ?? '' : '', presenterUrl: has.presenter ? pics.presenter?.src ?? '' : '', photoUrls: pics.photo ? [pics.photo.src] : [],
  };
}

function Thumb({ tpl, data, pics, width = 960, height = 540, label, testId }: { tpl: ThumbTemplate; data: ThumbData; pics: Loaded; width?: number; height?: number; label: string; testId?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const measure = useMemo(() => makeMeasure(), []);
  const assets = useMemo(() => Object.fromEntries(Object.values(pics).filter(Boolean).map((p) => [p!.src, p!.img])) as Record<string, DrawableImage>, [pics]);
  const sizes = useMemo(() => Object.fromEntries(Object.values(pics).filter(Boolean).map((p) => [p!.src, { w: p!.w, h: p!.h }])), [pics]);
  const fonts = useTemplateFonts();
  const compiled = useMemo(() => compileThumbnail(tpl, data, { width, height, measure, assetSizes: sizes }), [tpl, data, width, height, measure, sizes, fonts]);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (ctx) renderProject(ctx, compiled.project, assets);
  }, [compiled, assets]);
  return <canvas ref={ref} width={width} height={height} aria-label={label} data-testid={testId} className="block h-auto w-full rounded-lg" style={{ aspectRatio: `${width} / ${height}`, background: '#000' }} />;
}

/** Layouts worth showing in the picker: one clear example of each way a thumbnail can be built. */
const PICKS = ['website-spotlight', 'personal-greeting', 'cinematic-spotlight', 'restaurant', 'special-offer', 'brand-spotlight'];

export default function ThumbnailDemo({ videoSrc, posterSrc, captionsSrc }: { videoSrc?: string; posterSrc?: string; captionsSrc?: string }) {
  const [contactId, setContactId] = useState('priya');
  const [templateId, setTemplateId] = useState('website-spotlight');
  const [has, setHas] = useState({ name: true, logo: true, screenshot: true, presenter: true, offer: true });
  const [pics, setPics] = useState<Loaded>({});
  const [loadError, setLoadError] = useState<string | null>(null);
  const [designerOpen, setDesignerOpen] = useState(false);
  const [made, setMade] = useState<{ url: string; w: number; h: number; type: string } | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const next: Loaded = {};
        for (const [k, src] of Object.entries(PICTURES)) {
          const img = await loadImage(src);
          const s = naturalSize(img);
          next[k as keyof typeof PICTURES] = { img, w: s.w, h: s.h, src };
        }
        if (live) setPics(next);
      } catch { if (live) setLoadError('The sample pictures could not load. The layouts still draw, without them.'); }
    })();
    return () => { live = false; };
  }, []);

  const contact = SAMPLE_CONTACTS.find((c) => c.id === contactId) ?? SAMPLE_CONTACTS[0];
  const tpl = getTemplate(templateId) ?? TEMPLATES[0];
  const data = useMemo(() => dataFor(contact, has, pics), [contact, has, pics]);
  const measure = useMemo(() => makeMeasure(), []);
  const compiled = useMemo(() => compileThumbnail(tpl, data, { width: 960, height: 540, measure, assetSizes: Object.fromEntries(Object.values(pics).filter(Boolean).map((p) => [p!.src, { w: p!.w, h: p!.h }])) }), [tpl, data, measure, pics]);
  const toggle = (k: keyof typeof has) => setHas((h) => ({ ...h, [k]: !h[k] }));
  const picks = PICKS.map((id) => getTemplate(id)).filter(Boolean) as ThumbTemplate[];

  const sheet = 'rounded-xl p-4';
  const sheetStyle: React.CSSProperties = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)' };
  const chip = (on: boolean): React.CSSProperties => ({ background: on ? 'rgba(217,255,0,0.14)' : 'rgba(255,255,255,0.05)', border: `1px solid ${on ? 'rgba(217,255,0,0.55)' : 'rgba(255,255,255,0.12)'}`, color: on ? '#d9ff00' : 'rgba(255,255,255,0.75)' });

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 p-4 text-white md:p-8" data-testid="thumbnail-demo">
      <header className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-[#d9ff00]">Free · runs in your browser · no AI credits</p>
        <h1 className="text-2xl font-bold md:text-4xl">One video. A personal thumbnail for every contact.</h1>
        <p className="max-w-3xl text-sm text-white/70 md:text-base">Send the same video to a hundred businesses and give each one a thumbnail with their own name, logo, website and offer on it. The thumbnails are drawn on your device, so there is no per-thumbnail charge and nothing is sent to an AI model.</p>
      </header>

      <section aria-labelledby="how" className="space-y-3">
        <h2 id="how" className="text-lg font-semibold">How the personalization works</h2>
        <ol className="grid gap-3 md:grid-cols-4">{STEPS.map((s) => <li key={s.title} className={sheet} style={sheetStyle}><strong className="block text-sm">{s.title}</strong><span className="text-xs text-white/65">{s.body}</span></li>)}</ol>
      </section>

      <section aria-labelledby="live" className="space-y-3">
        <h2 id="live" className="text-lg font-semibold">Try it: change the contact and see the thumbnail change</h2>
        <p className="text-xs text-white/55">The contacts and pictures below are samples made for this demo. The presenter is a synthetic stock portrait, and the website screenshot is this app, standing in for a prospect's site.</p>
        {loadError && <p role="alert" className="text-xs text-amber-200">{loadError}</p>}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-2">
            <Thumb tpl={tpl} data={data} pics={pics} label={`${tpl.name} thumbnail for ${contact.business}`} testId="demo-canvas" />
            <p className="text-xs text-white/60" data-testid="demo-text">On the thumbnail: <strong className="text-white">{compiled.text.headline || '(no headline)'}</strong>{compiled.text.subtitle ? ` · ${compiled.text.subtitle}` : ''}{compiled.text.badge ? ` · ${compiled.text.badge}` : ''}</p>
          </div>
          <div className="space-y-3">
            <div className={sheet} style={sheetStyle}>
              <h3 className="mb-2 text-sm font-semibold">Contact</h3>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Sample contact">
                {SAMPLE_CONTACTS.map((c) => <button key={c.id} type="button" role="radio" aria-checked={c.id === contactId} onClick={() => setContactId(c.id)} className="rounded-full px-2.5 py-1 text-[11px]" style={chip(c.id === contactId)}>{c.name} · {c.business}</button>)}
              </div>
            </div>
            <div className={sheet} style={sheetStyle}>
              <h3 className="mb-2 text-sm font-semibold">Layout</h3>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Layout">
                {picks.map((t) => <button key={t.id} type="button" role="radio" aria-checked={t.id === templateId} onClick={() => setTemplateId(t.id)} className="rounded-full px-2.5 py-1 text-[11px]" style={chip(t.id === templateId)}>{t.name}</button>)}
              </div>
            </div>
            <div className={sheet} style={sheetStyle}>
              <h3 className="mb-1 text-sm font-semibold">What do you have for this contact?</h3>
              <p className="mb-2 text-[11px] text-white/55">Switch things off to see what happens when information is missing.</p>
              {([['name', 'First name', 'firstName'], ['logo', 'Business logo', 'logo'], ['screenshot', 'Website screenshot', 'screenshot'], ['presenter', 'Presenter photo', 'presenter'], ['offer', 'Offer', 'offer']] as const).map(([k, label, tip]) => (
                <div key={k} className="flex items-center justify-between py-1 text-xs">
                  <label className="flex items-center gap-2"><input type="checkbox" checked={has[k]} onChange={() => toggle(k)} className="accent-[#d9ff00]" />{label}</label>
                  <Hint tip={TIPS[tip]} />
                </div>
              ))}
              <p className="mt-2 text-[11px] text-white/60" data-testid="demo-missing">{compiled.missing.length ? `Not on this thumbnail: ${compiled.missing.map((m) => (m === 'screenshot' ? 'website screenshot' : m)).join(', ')}. It is left off, never made up.` : 'Everything this layout can show is on it.'}</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="many" className="space-y-3">
        <h2 id="many" className="text-lg font-semibold">The same layout for six contacts</h2>
        <p className="text-xs text-white/55">This is the whole idea: the video stays the same, and each contact sees a thumbnail made for them. Sofía has no offer on file: layouts that show an offer, such as Special offer, leave that line off for her instead of making one up.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3" data-testid="demo-grid">
          {SAMPLE_CONTACTS.map((c) => (
            <figure key={c.id} className="space-y-1">
              <Thumb tpl={tpl} data={dataFor(c, { ...has, offer: has.offer && !!c.offer }, pics)} pics={pics} width={480} height={270} label={`${tpl.name} thumbnail for ${c.business}`} />
              <figcaption className="text-[11px] text-white/60">{c.name} · {c.business}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section aria-labelledby="vars" className="space-y-3">
        <h2 id="vars" className="text-lg font-semibold">What can be personalized</h2>
        <p className="text-xs text-white/55">These use the same fields as the Personalization Modal, so contacts from Lead Finder and your CSV files work as they are. Select a ? for what each one does.</p>
        <div className="overflow-x-auto"><table className="w-full text-left text-xs">
          <thead><tr className="text-white/50"><th className="py-1.5 pr-3 font-medium">Field</th><th className="py-1.5 pr-3 font-medium">Example on a thumbnail</th><th className="py-1.5 font-medium"><span className="sr-only">More</span></th></tr></thead>
          <tbody>{VARIABLES.map((v) => <tr key={v.name} style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}><td className="py-1.5 pr-3 text-white/85">{v.name}</td><td className="py-1.5 pr-3 text-white/60">{v.example}</td><td className="py-1.5"><Hint tip={TIPS[v.tip]} /></td></tr>)}</tbody>
        </table></div>
      </section>

      <section aria-labelledby="make" className="space-y-3">
        <h2 id="make" className="text-lg font-semibold">Make one yourself</h2>
        <p className="text-xs text-white/55">This is the same free designer used in Social Publishing, the Thumbnail Studio and Video Outreach. It starts with {contact.business}&rsquo;s details; change anything, pick frames from your own video, and download the result. Nothing is uploaded.</p>
        {!designerOpen ? (
          <button type="button" onClick={() => setDesignerOpen(true)} data-testid="open-designer" className="rounded-lg border border-[#d9ff00]/55 px-4 py-2 text-sm font-semibold text-[#d9ff00]" style={{ background: 'transparent' }}>Open the free designer</button>
        ) : (
          <div className={sheet} style={sheetStyle} data-testid="demo-designer">
            <Suspense fallback={<p className="text-xs text-white/60" role="status">Opening the designer…</p>}>
              <Designer
                aspectRatio="16:9"
                personalization={{ firstName: contact.name, businessName: contact.business, website: `https://${contact.site}`, industry: contact.industry, offer: contact.offer, cta: 'Watch your video', brandColor: contact.color }}
                onDone={(r) => { setMade({ url: r.dataUrl, w: r.width, h: r.height, type: r.type }); setDesignerOpen(false); }}
                onCancel={() => setDesignerOpen(false)}
              />
            </Suspense>
          </div>
        )}
        {made && (
          <figure className="space-y-2" data-testid="demo-made">
            <img src={made.url} alt="The thumbnail you made" className="w-full max-w-xl rounded-lg" />
            <figcaption className="text-xs text-white/65">{made.w} × {made.h}. <a href={made.url} download={`thumbnail.${made.type === 'image/png' ? 'png' : made.type === 'image/webp' ? 'webp' : 'jpg'}`} className="text-[#d9ff00] underline">Download it</a></figcaption>
          </figure>
        )}
      </section>

      {videoSrc && (
        <section aria-labelledby="deep" className="space-y-3">
          <h2 id="deep" className="text-lg font-semibold">Deep dive video</h2>
          <video controls preload="metadata" poster={posterSrc} className="w-full rounded-xl bg-black" data-testid="demo-video">
            <source src={videoSrc} type="video/mp4" />
            {captionsSrc && <track kind="captions" src={captionsSrc} srcLang="en" label="English" default />}
            Your browser cannot play this video.
          </video>
        </section>
      )}

      <section aria-labelledby="where" className="space-y-2">
        <h2 id="where" className="text-lg font-semibold">Where to use it</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-white/75">
          <li><strong>Video Outreach</strong>: after you record, choose a layout and make a still or GIF for each contact, then copy the linked picture into your email.</li>
          <li><strong>Social Publishing and Thumbnail Studio</strong>: open the free designer from the thumbnail step.</li>
          <li><strong>Bulk</strong>: make a thumbnail for every contact in a campaign in one run, with cancel and retry.</li>
        </ul>
      </section>
    </div>
  );
}
