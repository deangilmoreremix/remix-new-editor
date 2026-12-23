// Adapters that let the ported OpenHiggsBolt tests run against remix: OpenHiggsBolt keeps a page's data on `config.puck` and its
// designs on `template.puckData` (ids `puck-*`); remix keeps them on `config.editor` and `template.editorData` (ids `editable-*`).
// The enhance/ logic accepts both shapes (see applySiteProfile.js, creationSummary.js, templateMatch.js), so these wrappers only
// hand the tests a config that carries the data under both names.
import { defaultConfig as remixDefaultConfig, sanitizeConfig as remixSanitizeConfig, TEMPLATES as REMIX_TEMPLATES } from '../../templates.js';
import { sanitizePuck } from '../../enhance/sanitizePuck.js';

const both = (c) => (c && c.editor !== undefined ? { ...c, puck: c.editor } : c);
export const defaultConfig = (...a) => both(remixDefaultConfig(...a));
export const sanitizeConfig = (c) => both(remixSanitizeConfig(c && c.puck !== undefined ? { ...c, editor: c.puck } : c));
// Every OpenHiggsBolt design is a Puck page; remix also ships classic (non-editable) designs, which carry no page data and are left out here.
export const TEMPLATES = REMIX_TEMPLATES.filter((t) => t.editorData).map((t) => ({ ...t, puckData: t.editorData }));
export { sanitizePuck };
