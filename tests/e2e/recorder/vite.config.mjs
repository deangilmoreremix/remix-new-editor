// The app's own Vite config with the file watcher off: the test never edits files, and on a machine with many dev servers the
// watcher can hit the system's file-watch limit (ENOSPC) and stop the server.
import base from '../../../vite.config.js';

export default { ...base, server: { ...base.server, watch: null, hmr: false } };
