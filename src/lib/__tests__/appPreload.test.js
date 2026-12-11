// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../components/DirectorPage.js', () => ({ DirectorPage: () => document.createElement('div'), opensBeforeClerk: true }));
vi.mock('../../components/MediaHubPage.js', () => ({ MediaHubPage: () => document.createElement('div') }));
vi.mock('../../components/studios/SmartWarmupAIStudio/SmartWarmupAIStudio.js', () => ({ SmartWarmupAIStudio: () => document.createElement('div') }));

import { isAppPage, preloadAppPages, isKnownPage, appOpensBeforeClerk } from '../router.js';

describe('Beam-backed apps open at once', () => {
  it('knows the apps, their aliases and deep links, and nothing else', () => {
    for (const page of ['smartwarmupai', 'smartwarmupai/inbox', 'smartwarmupai/help/start', 'director', 'media-hub', 'smartviddownloader']) {
      expect(isAppPage(page)).toBe(true);
      expect(isKnownPage(page)).toBe(true);
    }
    for (const page of ['image', 'landing', 'website-builder', 'settings', undefined]) expect(isAppPage(page)).toBe(false);
  });

  it('preloads their code without opening anything', async () => {
    const before = document.body.innerHTML;
    const modules = await preloadAppPages();
    expect(modules).toHaveLength(3);
    expect(modules.every(Boolean)).toBe(true);
    expect(document.body.innerHTML).toBe(before);
  });

  it('opens before Clerk only the apps whose page says it can', async () => {
    expect(await appOpensBeforeClerk('director')).toBe(true);
    expect(await appOpensBeforeClerk('media-hub')).toBe(false);
    expect(await appOpensBeforeClerk('smartwarmupai')).toBe(false);
    expect(await appOpensBeforeClerk('image')).toBe(false);
  });
});
