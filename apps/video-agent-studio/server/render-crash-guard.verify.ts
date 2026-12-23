import assert from 'node:assert/strict';
import { isBrowserTeardownRejection, installRenderCrashGuard } from './render-crash-guard.ts';

class ProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProtocolError';
  }
}

// The exact error that used to kill the server.
assert.equal(
  isBrowserTeardownRejection(new ProtocolError('Protocol error (Target.closeTarget): Target closed. https://www.remotion.dev/docs/target-closed')),
  true,
);
assert.equal(isBrowserTeardownRejection(new ProtocolError('Protocol error (Page.navigate): Session closed.')), true);

// Anything else must keep crashing like Node's default.
assert.equal(isBrowserTeardownRejection(new Error('Protocol error (Target.closeTarget): Target closed.')), false);
assert.equal(isBrowserTeardownRejection(new ProtocolError('Protocol error (Page.navigate): net::ERR_FAILED')), false);
assert.equal(isBrowserTeardownRejection(new TypeError('x is not a function')), false);
assert.equal(isBrowserTeardownRejection('Target closed'), false);
assert.equal(isBrowserTeardownRejection(null), false);

// Install is idempotent: one listener, however many times plugins are assembled.
const before = process.listenerCount('unhandledRejection');
installRenderCrashGuard();
installRenderCrashGuard();
assert.equal(process.listenerCount('unhandledRejection'), before + 1);

// End to end: a teardown rejection is swallowed (the process survives), a different one still reaches
// uncaughtException (i.e. still crashes).
const warnings: string[] = [];
const originalWarn = console.warn;
console.warn = (...args: unknown[]) => { warnings.push(args.join(' ')); };
void Promise.reject(new ProtocolError('Protocol error (Target.closeTarget): Target closed.'));
await new Promise((resolve) => setTimeout(resolve, 50));
console.warn = originalWarn;
assert.equal(warnings.length, 1, 'teardown rejection should be logged once and ignored');

const uncaught = new Promise<Error>((resolve) => {
  process.once('uncaughtException', (error) => resolve(error));
});
void Promise.reject(new Error('real bug'));
const crashed = await uncaught;
assert.equal(crashed.message, 'real bug');

console.log('render-crash-guard verification passed');
