// Loads every styles/page-editor/*.css (fonts, family rules, one file per design). Imported after page-editor.css.
import.meta.glob('../../../../styles/page-editor/*.css', { eager: true });
import '../../../../styles/timeline-addons.css';
// Website-to-page blocks (profile cards, gallery, questions, contact details, countdown) and embedded video players.
import '../../../../styles/page-editor-profile.css';
import '../../../../styles/page-editor-touch.css';
import '../../../../styles/page-editor-visibility.css';
