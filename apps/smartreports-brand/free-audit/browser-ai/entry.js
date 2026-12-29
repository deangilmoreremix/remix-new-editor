// The pod's own Browser AI page: the studio with the Browser AI screen carried in this bundle. The two model libraries are separate files (engine-*.js), fetched
// from this server only when a person starts a download, so the page itself stays small.
import { start } from '../src/ui/standalone.js';
start('ai', { bundled: ['audit', 'market', 'ai'], aiLoadEngine: (file) => import(`/_gate/free-audit/ai/${file}.js`) });
