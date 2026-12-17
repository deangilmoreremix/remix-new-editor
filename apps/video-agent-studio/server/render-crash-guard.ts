// [smartvideo] Keep the server alive when a server-side Remotion render fails.
//
// Closing a headless browser (which every failed or aborted still/video render does, in `finally`) makes
// @remotion/renderer reject every CDP call still in flight with
// `ProtocolError: Protocol error (Target.closeTarget): Target closed`. One of those promises is created inside
// Remotion and never awaited or caught by anyone, so Node reports an unhandled rejection and, by default, exits.
// That took chat, uploads and every other request down with a single failed preview render.
//
// The rejection cannot be caught at its source (we never see the promise), so it is handled process-wide, but
// only for this exact teardown error. Every other unhandled rejection is re-thrown and crashes as before.

const TEARDOWN_MESSAGE = /^Protocol error \(.+\): (Target|Session|Connection) closed\b/;

export function isBrowserTeardownRejection(reason: unknown): boolean {
  if (!reason || typeof reason !== 'object') return false;
  const { name, message } = reason as { name?: unknown; message?: unknown };
  return name === 'ProtocolError' && typeof message === 'string' && TEARDOWN_MESSAGE.test(message);
}

let installed = false;

/** Idempotent. `serverPlugins()` calls it, so dev server and embedded desktop server are both covered. */
export function installRenderCrashGuard(): void {
  if (installed) return;
  installed = true;
  process.on('unhandledRejection', (reason) => {
    if (isBrowserTeardownRejection(reason)) {
      const message = (reason as Error).message;
      console.warn(`[render] ignored browser-teardown rejection from the renderer: ${message}`);
      return;
    }
    // Registering a listener disables Node's default crash-on-unhandled-rejection, so restore it for everything else.
    throw reason instanceof Error ? reason : new Error(`Unhandled rejection: ${String(reason)}`);
  });
}
