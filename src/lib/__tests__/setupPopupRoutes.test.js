import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { skipsSetupPopup } from '../setupPopupRoutes.js';

describe('first-visit API key window', () => {
  it('stays closed over Director, SmartVidDownloader, SmartWarmupAI, SmartAgentSDR and the Website Builder', () => {
    for (const page of ['director', 'media-hub', 'smartviddownloader', 'smartwarmupai', 'smartwarmupai/inbox', 'agentsdr', 'website-builder', '#/director', '/media-hub?x=1']) {
      expect(skipsSetupPopup(page), page).toBe(true);
    }
  });

  it('still opens on other pages', () => {
    for (const page of ['dashboard', 'motion-director', 'image', 'outreach', '', undefined]) {
      expect(skipsSetupPopup(page), String(page)).toBe(false);
    }
  });

  it('main.js asks the list before opening it', () => {
    // Comments and whitespace removed, so only the order of the code matters, not how main.js is formatted.
    const code = readFileSync(join(process.cwd(), 'src/main.js'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
    const check = code.indexOf('skipsSetupPopup(initialPage)');
    const open = code.indexOf('showSetupModalOnce();');
    expect(check).toBeGreaterThan(-1);
    expect(open).toBeGreaterThan(check);
  });
});
