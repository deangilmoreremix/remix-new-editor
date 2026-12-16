// Build-time wrapper for the vendored upstream config (the Dockerfile moves upstream's next.config.js to next.config.upstream.js and puts this
// file in its place; the vendored sources in apps/phantomreach are never edited). Upstream's own settings are kept as they are.
//
// Why: upstream's PDF export (@react-pdf/renderer) fails in a production build with "Minified React error #31". Next's app router runs its own
// bundled React, so the PDF renderer must be loaded from node_modules (served external) and node_modules must hold the same major React;
// the Dockerfile installs react@19 for that. Verified: without this the PDF route answers 500, with it a valid multi-page PDF.
const upstream = require("./next.config.upstream.js");

module.exports = {
  ...upstream,
  serverExternalPackages: [...(upstream.serverExternalPackages || []), "@react-pdf/renderer"],
};
