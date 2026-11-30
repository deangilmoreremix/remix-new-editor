// Avatar and Lip Sync settings match MuAPI's live catalog.
import { describe, test, expect } from 'vitest';
import { avatarModels, lipsyncModels } from '../lib/models.js';
import { isV2VSetting } from '../lib/studioControls.js';
import live from '../lib/muapi/liveModels.json';

const liveByName = new Map(live.models.map((m) => [m.name, m]));
const liveFor = (m) => liveByName.get(m.endpoint || m.id) || liveByName.get(m.id);
const isMediaUrl = (key) => /_urls?$|_list$/.test(key);

describe('every setting the live list declares is listed', () => {
  for (const [name, list] of [['avatar', avatarModels], ['lip sync', lipsyncModels]]) {
    test(name, () => {
      const missing = [];
      for (const m of list) {
        const L = liveFor(m);
        if (!L?.declared) continue;
        for (const key of L.declared) {
          if (isMediaUrl(key) || !isV2VSetting(key, L.fields.find((f) => f.name === key))) continue;
          if (!m.inputs?.[key]) missing.push(`${m.id}.${key}`);
        }
      }
      expect(missing).toEqual([]);
    });
  }

  test('values and defaults are ones the live request schema allows', () => {
    for (const m of [...avatarModels, ...lipsyncModels]) {
      const L = liveFor(m);
      if (!L) continue;
      for (const [key, def] of Object.entries(m.inputs || {})) {
        const f = L.fields.find((x) => x.name === key);
        if (!f?.enum || !def.enum) continue;
        const allowed = f.enum.map((v) => String(v).toLowerCase());
        for (const v of def.enum) expect(allowed, `${m.id}.${key}=${v}`).toContain(String(v).toLowerCase());
      }
    }
  });

  test('spot checks', () => {
    const avatar = (id) => avatarModels.find((m) => m.id === id);
    expect(avatar('infinitetalk-image-to-video').inputs.resolution.enum).toEqual(['480p', '720p']);
    expect(avatar('ltx-2.3-lipsync').inputs.resolution.enum).toEqual(['480p', '720p', '1080p']);
    expect(avatar('ltx-2.3-lipsync').inputs.seed).toBeTruthy();
    expect(lipsyncModels.find((m) => m.id === 'volcengine-video-to-video-lip-sync').inputs.separate_vocal.type).toBe('boolean');
    expect(lipsyncModels.find((m) => m.id === 'omnihuman-1-5').inputs.pe_fast_mode.type).toBe('boolean');
  });
});
