// Loads every styles/page-editor/*.css (fonts, family rules, one file per design). Imported after page-editor.css.
try { import.meta.glob('../../../../styles/page-editor/*.css', { eager: true }); } catch { /* not running under Vite: no stylesheets to load */ }
import '../../../../styles/timeline-addons.css';
