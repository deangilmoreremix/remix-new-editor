// The video report screen, loaded only when it is opened. React, Remotion and its web renderer are imported by name (react, react-dom/client, remotion,
// @remotion/web-renderer, @remotion/media) and resolved by the host's bundler; they are not part of the studio's first load.
export async function mountVideo(ctx) {
  var app;
  try { app = await import('./video-app.jsx'); } catch (e) { ctx.root.appendChild(ctx.h('p', { class: 'muted' }, 'The video maker is not available in this build.')); return { destroy: function () {} }; }
  return app.mountVideoApp(ctx);
}
