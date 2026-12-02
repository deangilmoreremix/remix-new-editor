import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../lib/supabase.js', () => ({
  supabase: { functions: { invoke: vi.fn() } },
  isSupabaseConfigured: vi.fn(() => true),
  getSupabaseUrl: vi.fn(),
  getUserKey: vi.fn(),
}));

import { GTMPromptModal } from '../components/modals/GTMPromptModal.jsx';
import { getGtmContext } from '../lib/gtmContextStore.js';

describe('GTM Boost remembers the audience you picked, per studio', () => {
  beforeEach(() => { window.localStorage.clear(); });

  it('saves role, industry, methodology, tonality and goals for the studio', () => {
    const m = new GTMPromptModal({ appTheme: 'video-studio' });
    m.selectedRole = 'sdr';
    m.selectedIndustry = 'saas';
    m.selectedMethodology = 'spin';
    m.selectedTonality = 'professional';
    m.focusAreas = ['lead-gen'];
    m._persistContext();
    const saved = getGtmContext('video-studio');
    expect(saved).toMatchObject({
      role: 'sdr', industry: 'saas', methodology: 'spin', tonality: 'professional', focus: ['lead-gen'],
    });
  });

  it('restores them in a new modal for the same studio, not for another', () => {
    const a = new GTMPromptModal({ appTheme: 'video-studio' });
    a.selectedRole = 'ae';
    a.selectedIndustry = 'fintech';
    a.focusAreas = ['demo'];
    a._persistContext();

    const same = new GTMPromptModal({ appTheme: 'video-studio' });
    expect(same.selectedRole).toBe('ae');
    expect(same.selectedIndustry).toBe('fintech');
    expect(same.focusAreas).toEqual(['demo']);

    const other = new GTMPromptModal({ appTheme: 'image-studio' });
    expect(other.selectedRole).toBe('');
    expect(other.focusAreas).toEqual([]);
  });

  it('a template-provided context wins over the remembered one', () => {
    const a = new GTMPromptModal({ appTheme: 'video-studio' });
    a.selectedRole = 'ae';
    a._persistContext();
    const b = new GTMPromptModal({ appTheme: 'video-studio', templateContext: { role: 'revops' } });
    expect(b.selectedRole).toBe('revops');
  });

  it('ignores a stored value the dropdown no longer offers', () => {
    window.localStorage.setItem('gtm:context:video-studio', JSON.stringify({ role: 'not-a-role', focus: ['bogus', 'awareness'] }));
    const m = new GTMPromptModal({ appTheme: 'video-studio' });
    expect(m.selectedRole).toBe('');
    expect(m.focusAreas).toEqual(['awareness']);
  });
});

describe('GTM Boost studio skill picker', () => {
  beforeEach(() => { window.localStorage.clear(); });

  it('lists only the skills written for the studio kind', () => {
    const video = new GTMPromptModal({ appTheme: 'video-studio' }).renderBody();
    expect(video).toContain('data-value="video-cold-open"');
    expect(video).not.toContain('data-value="image-hero-conversion"');
    const image = new GTMPromptModal({ appTheme: 'image-studio' }).renderBody();
    expect(image).toContain('data-value="image-hero-conversion"');
    expect(image).not.toContain('data-value="video-cold-open"');
  });

  it('picking a skill sets it, shows when to use it and when not to, and sends it', () => {
    const m = new GTMPromptModal({ appTheme: 'video-studio' });
    m._toggleSkill('video-cold-open');
    expect(m._gtmParams().skill).toBe('video-cold-open');
    const html = m.renderBody();
    expect(html).toContain('Use when');
    expect(html).toContain('Not for');
    m._toggleSkill('video-cold-open');
    expect(m._gtmParams().skill).toBe('');
  });

  it('remembers the skill per studio and drops one from another kind', () => {
    const a = new GTMPromptModal({ appTheme: 'video-studio' });
    a._toggleSkill('video-problem-solution');
    expect(new GTMPromptModal({ appTheme: 'video-studio' }).selectedSkill).toBe('video-problem-solution');
    window.localStorage.setItem('gtm:context:image-studio', JSON.stringify({ skill: 'video-cold-open' }));
    expect(new GTMPromptModal({ appTheme: 'image-studio' }).selectedSkill).toBe('');
  });
});
