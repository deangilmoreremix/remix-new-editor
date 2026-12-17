/// <reference types="vite/client" />
/**
 * Loads host modules (bulkVideoFactory.ts, openverseMedia.ts and their real Openverse fixtures) when they exist at the paths
 * either host app uses. This folder is identical in both repos, so tests that need the real thing look in both places and are
 * skipped (visibly) where neither exists. Nothing in the tools themselves imports these.
 */
const mods = import.meta.glob(
  [
    '../../../../src/features/personalization/shared/personalization/{bulkVideoFactory,openverseMedia}.ts',
    '../../../../src/shared/personalization/{bulkVideoFactory,openverseMedia}.ts',
  ],
  { eager: true },
) as Record<string, any>;
const fixtures = import.meta.glob(
  [
    '../../../../src/features/personalization/shared/personalization/__tests__/fixtures/openverse-*.real.json',
    '../../../../src/shared/personalization/__tests__/fixtures/openverse-*.real.json',
  ],
  { eager: true, import: 'default' },
) as Record<string, any>;

const pick = (name: string) => Object.entries(mods).find(([p]) => p.endsWith(`/${name}.ts`))?.[1];
const fixture = (name: string) => Object.entries(fixtures).find(([p]) => p.endsWith(`/${name}.real.json`))?.[1];

export const hostBulkFactory = pick('bulkVideoFactory') as undefined | { buildFactoryProjects: (...a: any[]) => any };
export const hostOpenverse = pick('openverseMedia') as undefined | { normalizeOpenverseResults: (kind: 'images' | 'audio', body: unknown) => any[] };
export const openverseImagesFixture = fixture('openverse-images');
export const openverseAudioFixture = fixture('openverse-audio');

// The sibling MuAPI module (services/postmill/muapi), when it is present next to this folder. Used only to prove the approval
// documents the tools accept are the ones that module mints and validates.
const muapi = import.meta.glob('../../muapi/src/{spend,publish/approval}.ts', { eager: true }) as Record<string, any>;
const m = (name: string) => Object.entries(muapi).find(([p]) => p.endsWith(`/${name}.ts`))?.[1];
export const muapiSpend = m('spend') as undefined | { validateSpendAuthorization: (auth: any, plan: any, nowMs: number) => string[] };
export const muapiApproval = m('approval') as undefined | {
  computeContentHash: (c: any) => string;
  createPublishNowApproval: (c: any, who: { approvedBy: string; nowMs: number; ttlMs?: number; signature?: string }) => any;
  assertValidApproval: (a: any, c: any, t: { source: string }, o: { nowMs: number; verifyApproval?: (a: any) => boolean | Promise<boolean> }) => Promise<void>;
};
