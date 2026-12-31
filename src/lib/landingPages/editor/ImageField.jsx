import { rememberPictureLabel } from './altFill.js';
/**
 * Image field for the page editor: a link box plus "Choose from my library", which lists images
 * made in any studio (generation history). Only https images are offered; the page still runs the
 * value through its own safe-image check when it renders.
 */
import { useEffect, useState } from 'react';
import { parseEmbed, readEmbedMeta, EMBED_LABEL } from '../enhance/embedProviders.js';
import { usePage, useProfileImages, useProfileVideos } from './context.js';
import { readBrief } from './tokenFields.jsx';

const labelStyle = { display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 4 };
const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: '1px solid var(--lp-field-border, #cbd5e1)', borderRadius: 6, background: 'var(--lp-field-bg, #fff)', color: 'var(--lp-field-text, inherit)', font: 'inherit' };
const btnStyle = { marginTop: 6, padding: '6px 10px', border: '1px solid var(--lp-field-border, #cbd5e1)', borderRadius: 6, background: 'var(--lp-field-bg-alt, #f8fafc)', color: 'var(--lp-field-text, inherit)', cursor: 'pointer', font: 'inherit', fontSize: 12 };

/** The picture fields that act as a video's cover: the designer is offered beside them. */
const THUMB_LABEL = /video slot|poster|thumbnail|cover picture/i;

export const isHttpsImage = (e) => e && e.type !== 'video' && e.type !== 'audio' && typeof e.url === 'string' && /^https:\/\//i.test(e.url);
export const isHttpsVideo = (e) => e && e.type === 'video' && typeof e.url === 'string' && /^https:\/\//i.test(e.url);

function Library({ onPick, onClose, kind = 'image' }) {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  const profilePics = useProfileImages();   // approved, rights-cleared pictures of the business profile (images only)
  const profileVideos = useProfileVideos();   // approved, rights-cleared videos of the business profile (video fields only)
  if (items === null && !err) {
    import('../../generationHistory.js')
      .then((m) => m.loadGenerationHistory())
      .then((all) => setItems((all || []).filter(kind === 'video' ? isHttpsVideo : isHttpsImage).slice(0, 60)))
      .catch(() => setErr('Could not load your library.'));
  }
  return (
    <div style={{ marginTop: 8, padding: 8, border: '1px solid var(--lp-field-border, #e2e8f0)', borderRadius: 8, background: 'var(--lp-field-bg, #fff)' }}>
      {kind === 'image' && profilePics.length ? (
        <div data-profile-images style={{ marginBottom: 8 }}>
          <p style={{ fontSize: 12, fontWeight: 600, margin: '0 0 4px' }}>From your business profile</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, maxHeight: 160, overflowY: 'auto' }}>
            {profilePics.map((e) => (
              <button key={e.id} type="button" data-profile-image={e.id} onClick={() => onPick(e.url, { prompt: e.alt || e.name })} title={e.name || ''} style={{ padding: 0, border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden', cursor: 'pointer', background: '#f1f5f9' }}>
                <img src={e.url} alt={e.name || 'Business picture'} loading="lazy" style={{ display: 'block', width: '100%', height: 64, objectFit: 'cover' }} />
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {kind === 'video' && profileVideos.length ? (
        <div data-profile-videos style={{ marginBottom: 8 }}>
          <p style={{ fontSize: 12, fontWeight: 600, margin: '0 0 4px' }}>From your business profile (approved, rights confirmed)</p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6, maxHeight: 200, overflowY: 'auto' }}>
            {profileVideos.map((v) => (
              <li key={v.id} data-profile-video={v.id} data-playable={v.playable ? 'true' : 'false'} style={{ display: 'flex', gap: 8, alignItems: 'center', border: '1px solid #e2e8f0', borderRadius: 6, padding: 4, background: '#f8fafc' }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 12, overflowWrap: 'anywhere' }}><strong>{v.name}</strong><span style={{ display: 'block', color: '#64748b' }} data-profile-video-source>{v.kind === 'embed' ? `${EMBED_LABEL[v.provider] || 'Embedded'} video` : 'Video file'}{v.sourcePage ? <> · from <a href={v.sourcePage} target="_blank" rel="noopener noreferrer">{(() => { try { return new URL(v.sourcePage).hostname.replace(/^www\./, ''); } catch { return 'its page'; } })()}</a></> : null}</span></span>
                {v.playable
                  ? <button type="button" data-use-profile-video={v.id} onClick={() => onPick(v.useUrl || v.url, { title: v.name })} style={{ ...btnStyle, marginTop: 0 }}>Use</button>
                  : <a href={v.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12 }} title="The page's video player cannot play this address, so it is offered as a link.">Open link</a>}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {err ? <p style={{ fontSize: 12, color: '#f87171' }}>{err}</p> : null}
      {items && !items.length && !(kind === 'image' && profilePics.length) && !(kind === 'video' && profileVideos.length) ? <p style={{ fontSize: 12 }}>No {kind === 'video' ? 'videos' : 'images'} in your library yet. Make one in any studio and it will appear here.</p> : null}
      {items === null && !err ? <p style={{ fontSize: 12 }}>Loading…</p> : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
        {(items || []).map((e) => (
          <button key={e.url} type="button" onClick={() => onPick(e.url, e)} title={e.prompt || ''} style={{ padding: 0, border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden', cursor: 'pointer', background: '#f1f5f9' }}>
            {kind === 'video' && !e.thumbnail_url
              ? <video src={`${e.url}#t=0.5`} muted preload="metadata" style={{ display: 'block', width: '100%', height: 64, objectFit: 'cover', background: '#000' }} />
              : <img src={e.thumbnail_url || e.url} alt={e.prompt || `Library ${kind}`} loading="lazy" style={{ display: 'block', width: '100%', height: 64, objectFit: 'cover' }} />}
          </button>
        ))}
      </div>
      <button type="button" onClick={onClose} style={btnStyle}>Close</button>
    </div>
  );
}

const aiBtnStyle = { marginTop: 6, marginLeft: 6, padding: '6px 10px', border: '1px solid var(--lp-accent, #d9ff00)', borderRadius: 6, background: 'transparent', color: 'var(--lp-accent, #d9ff00)', fontWeight: 700, cursor: 'pointer', font: 'inherit', fontSize: 12 };

/** The items a studio sent to this page, offered first in every picture / video field. */
export function TrayRow({ items, current, saving, onUse }) {
  return (
    <div data-tray-row style={{ marginTop: 6 }}>
      <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8, marginBottom: 4 }}>From your studio</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {items.map((it) => (
          <button key={it.url} type="button" data-tray-item disabled={!!saving} onClick={() => onUse(it)} title={it.title || ''} aria-label={`Use ${it.title || (it.type === 'video' ? 'this video' : 'this picture')}`}
            style={{ padding: 0, width: 56, height: 40, overflow: 'hidden', borderRadius: 6, cursor: saving ? 'wait' : 'pointer', background: '#000', border: it.url === current ? '2px solid var(--lp-accent, #d9ff00)' : '1px solid var(--lp-field-border, #cbd5e1)', opacity: saving && saving !== it.url ? 0.5 : 1 }}>
            {it.type === 'video' && !it.posterUrl
              ? <video src={`${it.url}#t=0.5`} muted preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              : <img src={it.posterUrl || it.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
          </button>
        ))}
      </div>
      {saving ? <p data-tray-saving style={{ margin: '4px 0 0', fontSize: 11 }}>Saving to your account…</p> : null}
    </div>
  );
}

/** The earlier thumbnails made for this page's field (kept in this browser): click one to bring it back. */
function EarlierThumbs({ page, field, current, onUse }) {
  const [list, setList] = useState([]);
  useEffect(() => {
    let live = true;
    import('../../../components/thumbnail-free/thumbProjects.js').then((m) => { if (live) setList(m.thumbHistory(page?.id, { field, limit: 6 }).filter((e) => e.url !== current)); }).catch(() => {});
    return () => { live = false; };
  }, [page?.id, field, current]);
  if (!list.length) return null;
  return (
    <div data-earlier-thumbs style={{ marginTop: 8 }}>
      <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.8, marginBottom: 4 }}>Earlier thumbnails</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {list.map((e, i) => (
          <button key={e.url} type="button" data-earlier-thumb onClick={() => onUse(e.url)} aria-label={`Bring back earlier thumbnail ${i + 1}`} title={new Date(e.at).toLocaleString()} style={{ padding: 0, width: 64, height: 36, overflow: 'hidden', borderRadius: 6, cursor: 'pointer', background: '#000', border: '1px solid #475569' }}>
            <img src={e.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** What the video slot holds when it is a YouTube / Vimeo / Wistia video: which one, where it came from, and a way to take it out. */
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
function EmbedSummary({ value, onRemove }) {
  const e = parseEmbed(value); const meta = readEmbedMeta(value);
  if (!e) return null;
  return (
    <p data-embed-summary style={{ fontSize: 12, margin: '6px 0 0', overflowWrap: 'anywhere' }}>
      {EMBED_LABEL[e.provider]} video{meta.title ? `: ${meta.title}` : ''}. Plays on the page after the visitor presses play.
      {meta.sourcePage ? <> Source: <a href={meta.sourcePage} target="_blank" rel="noopener noreferrer">{hostOf(meta.sourcePage) || 'source page'}</a>.</> : null}
      {' '}<button type="button" data-remove-embed onClick={onRemove} style={{ ...btnStyle, marginTop: 0 }}>Remove video</button>
    </p>
  );
}

export function imageField(label, kind = 'image') {
  return {
    type: 'custom',
    label,
    slotKind: kind === 'video' ? 'video' : 'image',      // a place on the page that takes a picture / video (see contentTray.js listSlots)
    render: ({ value, onChange, name }) => {
      const [open, setOpen] = useState(false); // eslint-disable-line react-hooks/rules-of-hooks
      const { page, getStyle, getTray, tokens } = usePage(); // eslint-disable-line react-hooks/rules-of-hooks
      const tray = (getTray?.() || []).filter((t) => (kind === 'video' ? t.type === 'video' : t.type === 'image')); // eslint-disable-line react-hooks/rules-of-hooks
      const [saving, setSaving] = useState(''); // eslint-disable-line react-hooks/rules-of-hooks
      const [designing, setDesigning] = useState(false); // eslint-disable-line react-hooks/rules-of-hooks
      const [designErr, setDesignErr] = useState(''); // eslint-disable-line react-hooks/rules-of-hooks
      const wantGif = /animated cover/i.test(label);
      const [trayError, setTrayError] = useState(''); // eslint-disable-line react-hooks/rules-of-hooks
      const useItem = async (item) => { // eslint-disable-line react-hooks/rules-of-hooks
        setTrayError('');
        try {
          const { useTrayItem } = await import('../trayUse.js');
          setSaving(item.url);
          const url = await useTrayItem(item);
          rememberPictureLabel(url, item.title || item.prompt);
          onChange(url);
        } catch (e) { setTrayError(e?.message || 'Could not use that one.'); }
        setSaving('');
      };
      return (
        <div>
          <label style={labelStyle} htmlFor={name}>{label}</label>
          <input id={name} style={inputStyle} value={value || ''} placeholder={kind === 'video' ? 'https://…/video.mp4 or choose from your library' : 'https://… or choose from your library'} onChange={(e) => onChange(e.target.value)} />
          {tray.length ? <TrayRow items={tray} current={value} saving={saving} onUse={useItem} /> : null}
          {kind === 'video' && parseEmbed(value)?.https ? <EmbedSummary value={value} onRemove={() => onChange('')} /> : null}
          {trayError ? <p data-tray-error style={{ margin: '6px 0 0', fontSize: 12, color: '#f87171' }}>{trayError}</p> : null}
          <button type="button" style={btnStyle} onClick={() => setOpen((o) => !o)}>{open ? 'Hide library' : kind === 'video' ? 'Choose a video I made' : 'Choose from my library'}</button>
          {kind !== 'video' ? <button type="button" data-ai-image style={aiBtnStyle} onClick={() => { import('../aiImageModal.js').then((mod) => mod.openAiImageModal({ label, pageTitle: page?.title || '', brief: readBrief(page), style: getStyle?.() || null, onUse: (url, info) => { rememberPictureLabel(url, info?.prompt); onChange(url); } })); }}>Create with AI</button> : null}
          {kind !== 'video' && THUMB_LABEL.test(label) ? (
            <button type="button" data-design-thumbnail data-want={wantGif ? 'gif' : 'still'} style={aiBtnStyle} disabled={designing} onClick={async () => {
              setDesignErr(''); setDesigning(true);
              try {
                const [{ openThumbnailDesigner }, { rememberThumbProject, thumbProjectFor }, { designerContextFor }] = await Promise.all([import('../../../components/thumbnail-free/designerDialog.js'), import('../../../components/thumbnail-free/thumbProjects.js'), import('../thumbContext.js')]);
                const r = await openThumbnailDesigner(designerContextFor({ page, tokens, field: name, want: wantGif ? 'gif' : 'still', initialProject: thumbProjectFor(value) }));
                if (r?.url) { rememberThumbProject(r.url, r.project, undefined, { page: page?.id, field: name }); rememberPictureLabel(r.url, wantGif ? 'Animated cover' : 'Thumbnail'); onChange(r.url); }
              } catch (e) { setDesignErr(e?.message || 'The thumbnail designer could not open.'); }
              setDesigning(false);
            }}>{designing ? 'Designing…' : wantGif ? (value ? 'Edit / redesign animated cover' : 'Make an animated cover') : value ? 'Edit / redesign thumbnail' : 'Design a thumbnail'}</button>
          ) : null}
          {kind !== 'video' && THUMB_LABEL.test(label) && (tokens?.firstname || tokens?.company) ? <p data-design-note style={{ margin: '6px 0 0', fontSize: 11, opacity: 0.8 }}>The designer opens with {[tokens.firstname, tokens.company].filter(Boolean).join(' at ')} from "Preview as". This picture is shared by everyone who opens the page; each contact's own picture (set in Video Outreach) still wins on their personal link.</p> : null}
          {kind !== 'video' && THUMB_LABEL.test(label) ? <EarlierThumbs page={page} field={name} current={value} onUse={(u) => { rememberPictureLabel(u, 'Thumbnail'); onChange(u); }} /> : null}
          {designErr ? <p data-design-error style={{ margin: '6px 0 0', fontSize: 12, color: '#f87171' }}>{designErr}</p> : null}
          {open ? <Library kind={kind} onPick={(u, entry) => { rememberPictureLabel(u, entry?.prompt || entry?.title); onChange(u); setOpen(false); }} onClose={() => setOpen(false)} /> : null}
        </div>
      );
    },
  };
}

/** Swap every text field that asks for an image link for the library-aware field. */
export function withImagePickers(components) {
  const isVid = (f) => f && f.type === 'text' && /video you made/i.test(f.label || '');
  const isImg = (f) => f && f.type === 'text' && /image|photo|picture|logo|avatar/i.test(f.label || '') && !/#hex|colou?r|alt text|screen.?reader|description|pixels|tallest|widest/i.test(f.label || '');
  for (const comp of Object.values(components)) {
    const fields = comp.fields || {};
    for (const [k, f] of Object.entries(fields)) {
      if (isVid(f)) fields[k] = imageField(f.label, 'video');
      else if (isImg(f)) fields[k] = imageField(f.label);
      else if (f?.type === 'array' && f.arrayFields) {
        for (const [ak, af] of Object.entries(f.arrayFields)) if (isImg(af)) f.arrayFields[ak] = imageField(af.label);
      }
    }
  }
  return components;
}
