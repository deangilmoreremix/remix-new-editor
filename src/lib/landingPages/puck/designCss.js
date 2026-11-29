// Loads every styles/puck/*.css (fonts, family rules, one file per design). Imported after puck-pages.css.
try { import.meta.glob('../../../../styles/puck/*.css', { eager: true }); } catch { /* not running under Vite: no stylesheets to load */ }
