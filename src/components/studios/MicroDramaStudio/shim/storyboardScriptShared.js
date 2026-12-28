// Stands in for aid-studio's storyboardScriptShared helpers, for the panels our adapter builds.
const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const displayPanelTitle = (panel, index) => `Shot ${String(index + 1).padStart(2, '0')}`;
export const getPanelCoverImage = (panel) => panel.images[0] || null;
export const getPanelCoverImageIndex = (panel) => (panel.images.length ? 0 : -1);
export const getPanelReferencePreviewImages = (panel) => panel.referenceImages;
export const getPanelReferencePreviewTitle = (panel) => panel.referenceImages[0]?.name || 'Reference';
/** The views set this as HTML, so the shot's text is escaped here. */
export const renderStoryboardScriptContent = (content) => (content || '').split('\n').map((line) => `<p>${escape(line)}</p>`).join('');
