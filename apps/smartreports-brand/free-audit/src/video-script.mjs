// The words and scenes of a personalized video report, built from one finished audit. It is the single source for the on-screen captions and for the
// optional voiceover, so what is spoken is always what is shown. Everything here comes from the audit's own report (which includes text taken from the
// audited site), so it is only ever drawn as text by the video page and never run or turned into markup.
const cut = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const sentence = (s) => { const t = cut(s, 200); return /[.!?…]$/.test(t) ? t : `${t}.`; };
const spoken = (s) => String(s ?? '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();

export const VIDEO = { width: 1280, height: 720, fps: 30, minSceneSeconds: 4, maxSceneSeconds: 9, maxSeconds: 75 };

/** Reading speed for the on-screen duration when there is no voiceover (words a second, a little slower than speech so it can be read). */
const WORDS_PER_SECOND = 2.6;
const wordCount = (s) => (String(s).match(/\S+/g) || []).length;

/**
 * Builds the scenes. Returns null for an audit that has nothing to say yet (no score, no fixes).
 * scene: { id, heading, lines[], image|null, narration, seconds }
 */
export function videoScript(report) {
  if (!report || typeof report !== 'object' || !Array.isArray(report.categories)) return null;
  const host = cut(report.host || 'your website', 60);
  const score = Number.isFinite(report.overall) ? Math.round(report.overall) : null;
  const grade = cut(report.grade || '', 3);
  const summary = report.summary || {};
  const fixes = (Array.isArray(report.priorityFixes) ? report.priorityFixes : []).filter((f) => f && f.text).slice(0, 3);
  const strengths = (Array.isArray(summary.strengths) ? summary.strengths : []).slice(0, 2);
  const opportunities = (Array.isArray(summary.opportunities) ? summary.opportunities : []).slice(0, 3);
  const hasShot = (Array.isArray(report.screenshots) ? report.screenshots : []).some((s) => s && s.name === 'desktop-fold.jpg');
  if (score === null && !fixes.length) return null;

  // A provisional audit (the browser could not measure speed or the mobile look) says so in the video too, in the captions and in the voice.
  const provisional = Boolean(report.partial) && score !== null;
  const unmeasured = (Array.isArray(report.missing) ? report.missing : []).map((m) => cut(m && m.title, 40)).filter(Boolean);
  const unmeasuredText = unmeasured.length ? unmeasured.join(' and ') : 'Some checks';
  const scoreLine = score === null ? 'Website and marketing check' : `Website and marketing check: ${score} out of 100${grade ? `, grade ${grade}` : ''}${provisional ? ' (provisional)' : ''}`;
  const scenes = [];
  scenes.push({
    id: 'title', heading: host, lines: provisional ? [scoreLine, `${unmeasuredText} could not be measured, so this covers the other checks only.`] : [scoreLine], image: null,
    narration: score === null ? `Here is a quick check of ${spoken(host)}.`
      : provisional ? `Here is a quick check of ${spoken(host)}. On the checks we could run, it scores ${score} out of a hundred. ${spoken(unmeasuredText)} could not be measured, so treat that score as provisional.`
        : `Here is a quick check of ${spoken(host)}. It scores ${score} out of a hundred.`,
  });
  if (hasShot) scenes.push({ id: 'screen', heading: 'What visitors see first', lines: ['This is the first screen a visitor gets on a computer.'], image: 'desktop-fold.jpg', narration: 'This is the first screen a visitor sees when they land on your site.' });
  if (strengths.length) {
    scenes.push({
      id: 'good', heading: 'What is working', lines: strengths.map((s) => `${cut(s.title, 50)}: ${Math.round(Number(s.score) || 0)}/100`), image: null,
      narration: `Some things are working well: ${strengths.map((s) => spoken(cut(s.title, 50)).toLowerCase()).join(' and ')}.`,
    });
  }
  if (fixes.length) {
    scenes.push({
      id: 'fixes', heading: fixes.length === 1 ? 'The first thing to fix' : `The top ${fixes.length} things to fix`, lines: fixes.map((f) => cut(f.text, 110)), image: null,
      narration: `Here is what to fix first. ${fixes.map((f, i) => `${['One', 'Two', 'Three'][i]}: ${sentence(spoken(f.text))}`).join(' ')}`,
    });
  }
  if (opportunities.length) {
    scenes.push({
      id: 'plan', heading: 'How we can help', lines: opportunities.map((o) => cut(o.service, 60)), image: null,
      narration: `We can help with ${opportunities.map((o) => spoken(cut(o.service, 60)).toLowerCase()).join(', ')}.`,
    });
  }
  scenes.push({ id: 'next', heading: 'Want these fixed?', lines: ['Reply to this video and we will talk it through.'], image: null, narration: 'If you would like these fixed, just reply and we will talk it through.' });

  for (const s of scenes) {
    const read = wordCount([s.heading, ...s.lines].join(' ')) / WORDS_PER_SECOND;
    const talk = wordCount(s.narration) / 2.4;
    s.seconds = Math.round(Math.max(VIDEO.minSceneSeconds, Math.min(VIDEO.maxSceneSeconds, Math.max(read, talk) + 1.5)) * 10) / 10;
  }
  const narration = scenes.map((s) => s.narration).join(' ');
  return { host, score, grade, scenes, narration, seconds: Math.round(scenes.reduce((a, s) => a + s.seconds, 0) * 10) / 10 };
}
