/**
 * Studio skills for GTM Boost.
 *
 * Each skill is a Markdown file at src/lib/gtmSkills/<name>/SKILL.md, in the
 * same shape as github.com/gtm-skills/gtm (MIT): frontmatter (name,
 * description, version, license, source), then "Rules", "Process" and
 * "Output format" sections. The description reads "<what it does>. Use when
 * <...>. Not for <...>." so the picker can show when a skill fits.
 *
 * Extra frontmatter key `kind` ties a skill to a studio kind (video, image,
 * avatar, lipsync, audio, storyboard — see gtmStudioProfiles.js).
 */

const RAW = import.meta.glob('./gtmSkills/*/SKILL.md', { query: '?raw', import: 'default', eager: true });

function listItems(block) {
  return String(block || '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^(-|\d+\.)\s+/.test(l))
    .map((l) => l.replace(/^(-|\d+\.)\s+/, '').trim());
}

/**
 * Parse one SKILL.md. Returns null when it has no `name`.
 * @param {string} md
 */
export function parseSkillMarkdown(md) {
  const text = String(md || '').replace(/\r\n/g, '\n');
  const fm = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!fm) return null;
  const meta = {};
  for (const line of fm[1].split('\n')) {
    const m = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].trim();
  }
  if (!meta.name) return null;

  const body = fm[2];
  const title = (body.match(/^#\s+(.+)$/m) || [])[1] || meta.name;
  const sections = {};
  const parts = body.split(/^##\s+/m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf('\n');
    sections[part.slice(0, nl).trim().toLowerCase()] = part.slice(nl + 1);
  }

  const d = meta.description || '';
  const when = d.match(/Use (?:when|for)\s+([\s\S]*?)(?:\s+Not for\s+([\s\S]*))?$/);

  return {
    name: meta.name,
    title,
    description: d,
    kind: meta.kind || '',
    version: meta.version || '',
    license: meta.license || '',
    source: meta.source || '',
    useWhen: when ? when[1].trim() : '',
    notFor: when && when[2] ? when[2].trim() : '',
    rules: listItems(sections.rules),
    process: listItems(sections.process),
    outputFormat: (sections['output format'] || '').trim(),
  };
}

const SKILLS = Object.values(RAW).map(parseSkillMarkdown).filter(Boolean);

export function getGtmSkillsForKind(kind) {
  return SKILLS.filter((s) => s.kind === kind);
}

export function getGtmSkill(name) {
  return SKILLS.find((s) => s.name === name) || null;
}

/** Text block that gives the model a skill's rules and process. */
export function renderSkillForPrompt(skill) {
  if (!skill) return '';
  return [
    `STUDIO SKILL: ${skill.title} (${skill.name})`,
    skill.useWhen ? `When it applies: ${skill.useWhen}` : null,
    'Rules (follow every one):',
    ...skill.rules.map((r) => `- ${r}`),
    skill.process.length ? 'Process:' : null,
    ...skill.process.map((p, i) => `${i + 1}. ${p}`),
  ].filter(Boolean).join('\n');
}
