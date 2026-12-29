// The pod's own video report page: the studio with the video screen carried in this bundle (the audit and market screens come with it so the "back" link works).
import { start } from '../src/ui/standalone.js';
start('video', { bundled: ['audit', 'market', 'video'] });
