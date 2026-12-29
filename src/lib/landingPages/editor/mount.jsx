/**
 * Mount helpers so the vanilla-DOM app (studio + public page) can host the React-based page editor.
 *   mountEditablePage   public page: renders saved page data with the page's video, tokens and tracking handlers
 *   mountPageEditor studio: the full visual editor over the same components
 */
import { createRoot } from 'react-dom/client';
// the library's editor component is exported under its own name; it is used under a neutral one here
import { Puck as PageEditor, Render } from '@page-editor/core';
import '@page-editor/core/no-external.css';
import '../../../../styles/page-editor.css';
import '../../../../styles/page-editor-theme.css'; // dark chrome (.rx-editor) + the shared accent variables
// One stylesheet per design (styles/page-editor/NN-name.css), loaded AFTER the base styles so a design can override them.
import './designCss.js';
import { PageContext, ProfileImagesContext, ProfileVideosContext } from './context.js';
import { approvedProfileImages } from '../enhance/profileImages.js';
import { approvedProfileVideos } from '../enhance/profileVideos.js';
import { pageStyleHint } from './styleHint.js';
import { editorConfig } from './config.jsx';
import { watchTokens } from '../tokenSweep.js';

/** `personalLink`: the visitor came by a contact's own link (sections shown only on, or only off, a personal link follow it). */
export function mountEditablePage(container, { page, data, tokens = {}, handlers = {}, preview = false, personalLink = false, playerSearch, playerParams = null }) {
  const root = createRoot(container);
  root.render(
    <PageContext.Provider value={{ page, tokens, handlers, preview, personalLink: personalLink === true, playerSearch, playerParams }}>
      <Render config={editorConfig} data={data} />
    </PageContext.Provider>,
  );
  // Whatever field a {{token}} was typed in, the page that is read never shows braces (alt text, labels, form fields and all).
  const stop = watchTokens(container, { ...tokens, sender: String(page?.config?.sender?.name || page?.config?.brand?.name || ''), brand: String(page?.config?.brand?.name || ''), duration: '' });
  return { destroy: () => { stop(); root.unmount(); } };
}

/** The business pictures and videos the owner approved, from the profile kept on the page's config (nothing unapproved is offered). */
const profileMedia = (page) => { const p = page?.config?.businessProfile; return { images: p ? approvedProfileImages(p) : [], videos: p ? approvedProfileVideos(p) : [] }; };

export function mountPageEditor(container, { page, data, tokens = {}, onChange, onPublish, getTray = () => [] }) {
  const root = createRoot(container);
  // The page's current look (accent, background, text, dark or light), kept up to date as it is edited, for the AI buttons.
  const look = { current: pageStyleHint(data?.root) };
  const media = profileMedia(page);
  const track = (d) => { look.current = pageStyleHint(d?.root); onChange?.(d); };
  root.render(
    <PageContext.Provider value={{ page, tokens, handlers: {}, preview: true, getStyle: () => look.current, getTray }}>
      <ProfileImagesContext.Provider value={media.images}>
        <ProfileVideosContext.Provider value={media.videos}>
          <PageEditor config={editorConfig} data={data} onChange={track} onPublish={onPublish} />
        </ProfileVideosContext.Provider>
      </ProfileImagesContext.Provider>
    </PageContext.Provider>,
  );
  return { destroy: () => root.unmount() };
}
