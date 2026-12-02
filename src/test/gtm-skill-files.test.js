import { describe, it, expect } from 'vitest';
import {
  parseSkillMarkdown,
  getGtmSkillsForKind,
  getGtmSkill,
  renderSkillForPrompt,
} from '../lib/gtmSkillsLoader.js';
import { buildGTMInput, buildInstructions } from '../lib/gtmResponses.js';
import { getGtmStudioProfile } from '../lib/gtmStudioProfiles.js';

const KINDS = ['video', 'image', 'avatar', 'lipsync', 'audio', 'storyboard'];

describe('parseSkillMarkdown', () => {
  const md = `---\nname: demo-skill\ndescription: Does a thing. Use when X. Not for Y.\nkind: video\nversion: 1.0.0\n---\n\n# Demo\n\nIntro.\n\n## Rules\n\n- One\n- Two\n\n## Process\n\n1. A\n2. B\n`;

  it('reads frontmatter and the Rules / Process sections', () => {
    const s = parseSkillMarkdown(md);
    expect(s).toMatchObject({ name: 'demo-skill', kind: 'video', version: '1.0.0', title: 'Demo' });
    expect(s.rules).toEqual(['One', 'Two']);
    expect(s.process).toEqual(['A', 'B']);
  });

  it('splits the description into use-when and not-for', () => {
    const s = parseSkillMarkdown(md);
    expect(s.useWhen).toBe('X.');
    expect(s.notFor).toBe('Y.');
  });

  it('returns null for a file without a name', () => {
    expect(parseSkillMarkdown('# no frontmatter')).toBeNull();
  });
});

describe('bundled studio skills', () => {
  it('every studio kind has at least one skill', () => {
    for (const k of KINDS) expect(getGtmSkillsForKind(k).length, k).toBeGreaterThan(0);
  });

  it('every skill says when to use it, when not to, and has concrete rules', () => {
    for (const k of KINDS) {
      for (const s of getGtmSkillsForKind(k)) {
        expect(s.useWhen, s.name).toBeTruthy();
        expect(s.notFor, s.name).toBeTruthy();
        expect(s.rules.length, s.name).toBeGreaterThanOrEqual(4);
        expect(s.kind).toBe(k);
      }
    }
  });

  it('looks a skill up by name', () => {
    expect(getGtmSkill('video-cold-open').kind).toBe('video');
    expect(getGtmSkill('nope')).toBeNull();
  });
});

describe('selected skill reaches the model', () => {
  it('buildGTMInput includes the skill rules and process', () => {
    const skill = getGtmSkill('video-cold-open');
    const input = buildGTMInput({ basePrompt: 'x', appTheme: 'video-studio', skill: 'video-cold-open' });
    expect(input).toContain('STUDIO SKILL');
    expect(input).toContain(skill.rules[0]);
    expect(input).toContain(renderSkillForPrompt(skill).split('\n')[0]);
  });

  it('ignores an unknown skill and one for a different kind of studio', () => {
    expect(buildGTMInput({ basePrompt: 'x', appTheme: 'video-studio', skill: 'nope' })).not.toContain('STUDIO SKILL');
    expect(buildGTMInput({ basePrompt: 'x', appTheme: 'image-studio', skill: 'video-cold-open' })).not.toContain('STUDIO SKILL');
  });

  it('instructions tell the model to follow the skill rules', () => {
    const profile = getGtmStudioProfile('video-studio');
    expect(profile.kind).toBe('video');
    expect(buildInstructions('video-studio')).toMatch(/STUDIO SKILL/);
  });
});
