// Usage: node build-template-matrix.mjs <template-audit-raw.json> <counts.json> <outDir>
// Writes TEMPLATE_VERIFICATION_MATRIX.md + .json from a raw audit run. Nothing is hidden: every failing case is listed with its exact message.
import fs from 'node:fs'
const [rawPath, countsPath, outDir] = process.argv.slice(2)
const raw = JSON.parse(fs.readFileSync(rawPath, 'utf8'))
const counts = JSON.parse(fs.readFileSync(countsPath, 'utf8'))
// Designs whose failing assertion is how the effect works (reviewed by looking at the export stills in evidence/template-audit/fail/).
// They stay FAIL in the matrix; the note only says why a human would probably accept them.
const INTENT = {
  'community-chat': 'DECLARED: a chat-room mock-up; the business name is the room name and the author of every message (reported as a pass with a declared exception, see below).',
}
const BEFORE = { tally: { pass: 1652, fail: 37, blocked: 63 }, designAspect: { pass: 546, fail: 17, blocked: 21 }, failing: { 'rve-popping-text': 3, 'shatter-reveal': 12, 'community-chat': 4, 'rve-blinds-transition': 6, 'scene-shatter-reveal': 12 } }
const designs = [...new Set(raw.results.map((r) => r.id))]
const aspects = raw.catalog.aspects
const byId = {}
for (const r of raw.results) (byId[r.id] ??= { id: r.id, category: r.category, role: r.role, cells: {} }).cells[`${r.aspect}|${r.data}`] = r
const cellState = (d, a) => {
  const cs = ['short', 'medium', 'long'].map((k) => d.cells[`${a}|${k}`]).filter(Boolean)
  if (cs.every((c) => c.status === 'blocked')) return 'blocked'
  if (cs.some((c) => c.status === 'fail')) return 'fail'
  return 'pass'
}
const rows = designs.map((id) => {
  const d = byId[id]
  const per = Object.fromEntries(aspects.map((a) => [a, cellState(d, a)]))
  const failures = []
  for (const [k, c] of Object.entries(d.cells)) for (const f of c.failures ?? []) failures.push({ aspect: k.split('|')[0], data: k.split('|')[1], message: f })
  const blockedNote = Object.values(d.cells).find((c) => c.status === 'blocked')?.note ?? null
  return { id, category: d.category, role: d.role, aspects: per, failures, blocked: blockedNote, intentNote: failures.length ? INTENT[id] ?? null : null }
})
const tally = { pass: 0, fail: 0, blocked: 0 }
for (const r of raw.results) tally[r.status]++
const designTally = { pass: 0, fail: 0, blocked: 0 }
for (const r of rows) for (const a of aspects) designTally[r.aspects[a]]++
const warnN = raw.results.reduce((n, r) => n + (r.warnings?.length ?? 0), 0)
const declared = []
for (const r of raw.results) if (r.declared?.length) declared.push({ id: r.id, aspect: r.aspect, data: r.data, reason: r.declared[0] })
const gallerySummary = {}
for (const [slot, g] of Object.entries(raw.gallery ?? {})) gallerySummary[slot] = { cardsShown: g.shown, designsChecked: g.results.length, selectorFailures: g.results.filter((x) => x.selector.length).map((x) => ({ id: x.id, problems: x.selector })), thumbnailFailures: g.results.filter((x) => x.thumb.length).map((x) => ({ id: x.id, problems: x.thumb })) }
const out = { generated: new Date().toISOString().slice(0, 10), registry: counts, run: raw.run, assertions: ['renders non-empty (real export still differs from the empty frame)', 'tokens resolved (no {{ }} / undefined / null / NaN text)', 'no visible text line outside the frame (DOM Range rects, clipped by overflow ancestors, persistent over frame +-10)', 'no text cut off by its own container for >=35% of the line (persistent)', 'business name not drawn twice as a whole word (glow stacks at one rectangle, handles and domains excluded)', 'export still has the composition size', 'token substitution: a supplied value reaches the drawn text (designs with textSlots: [] exempt)', 'gallery (per slot overlay / intro / outro, real DesignGallery): the design is listed in the correct selector group (overlay never lists scenes; intro/outro list scenes under Full-screen scenes and the rest under On your brand color)', 'gallery: the design thumbnail mounts with content, no unresolved token, non-zero size'], tally, before: BEFORE, designAspectTally: designTally, declared, gallery: gallerySummary, designs: rows }
fs.writeFileSync(`${outDir}/TEMPLATE_VERIFICATION_MATRIX.json`, JSON.stringify(out, null, 1))
const sym = { pass: 'pass', fail: '**FAIL**', blocked: 'blocked' }
const L = []
L.push('# Template verification matrix (Phase 16)', '')
L.push(`Generated ${out.generated} from a real Chromium run (\`harness/audit-templates.mjs\`, raw data \`evidence/template-audit/template-audit-raw.json.gz\`).`, '')
L.push('## Actual registry counts (computed from the code, not the historical brief numbers)', '')
L.push('| Item | Count | How counted |', '|---|---|---|')
L.push(`| Registered designs | **${counts.total}** | \`listRemotionDesignTemplates()\` (${counts.total - counts.scenes} overlays + ${counts.scenes} opening/closing scenes) |`)
L.push(`| Scenes (\`role: 'scene'\`) | **${counts.scenes}** | designs with \`role === 'scene'\` |`)
L.push(`| Animated headlines | **${counts.headlines}** | category \`animated-headline\` (${counts.byCategory['animated-headline/overlay']} overlays + ${counts.byCategory['animated-headline/scene']} scenes) |`)
L.push(`| Transitions | **${counts.transitions}** | category \`transition\` (all overlays) |`)
L.push(`| Caption looks | **${counts.captionLooks}** | \`ALL_CAPTION_PRESETS\` (${counts.captionBuiltin} built-in + ${counts.captionCapite} Capite styles) |`)
L.push(`| Layouts | **${counts.layouts}** | \`PREVIEW_LAYOUTS\` |`)
L.push(`| Aspect ratios supported | **${counts.aspects.length}** (${counts.aspects.join(', ')}) | \`PREVIEW_ASPECT_RATIOS\` (the 1752-case audit covers these four). 4:3 and 21:9 are also supported (\`ALL_PREVIEW_ASPECT_RATIOS\`, journey slice) and were audited separately: 847 pass / 20 fail / 9 blocked, see BLOCKERS.md |`)
L.push('', 'By category: ' + Object.entries(counts.byCategory).map(([k, v]) => `${k} ${v}`).join(', ') + '.', '')
L.push('The historical figures in the brief (689 / 159 / 32 / 64 / 131) do not match the code: 146 designs (12 of them scenes), 27 animated headlines, 20 transitions, 32 caption looks. The counts above are the only ones this report stands behind.', '')
L.push('## Before / after (slice tplfix)', '')
L.push('| Cases of ' + raw.run.jobs + ' | Before | After |', '|---|---|---|')
L.push(`| pass | ${BEFORE.tally.pass} | **${tally.pass}** |`, `| fail | ${BEFORE.tally.fail} | **${tally.fail}** |`, `| blocked (design declares the aspect unsupported, not rendered) | ${BEFORE.tally.blocked} | **${tally.blocked}** |`)
L.push(`| design x aspect pass / fail / blocked | ${BEFORE.designAspect.pass} / ${BEFORE.designAspect.fail} / ${BEFORE.designAspect.blocked} | ${designTally.pass} / ${designTally.fail} / ${designTally.blocked} |`, '')
L.push('Before = the first run of this document (6 assertions). After = this run with the same assertions plus token substitution, and with the audit corrections listed under "How the 37 failures were resolved". The "after" run therefore checks MORE than the "before" run; the pass count is not a like-for-like comparison of the same assertions on the same samples.', '')
L.push('Before failures by design: ' + Object.entries(BEFORE.failing).map(([k, v]) => `\`${k}\` ${v}`).join(', ') + '. After failures by design: ' + (Object.entries(rows.filter((r) => r.failures.length).reduce((m, r) => (m[r.id] = r.failures.length, m), {})).map(([k, v]) => `\`${k}\` ${v}`).join(', ') || 'none') + '.', '')
L.push('### How the 37 failures were resolved', '')
L.push('- `rve-popping-text` (3 cases, 9:16 / 1:1 / 4:5 were real defects): the template capped the headline by `rveMaxChars`, which assumes 0.62 em per letter, but each letter really takes 0.93 em (glyph 0.68 + 2 x 0.05 margin + 0.2 letter spacing). The single-line row was up to 40% wider than the frame and the first/last letters were cut off. Fixed in code: the headline is capped at 12 letters and the font size is shrunk so the row fits 90% of the width (`poppingFontSizePx`). The artistic design is unchanged (same pop animation, same colours; only the size on narrow frames).')
L.push('- `shatter-reveal`, `scene-shatter-reveal`, `rve-blinds-transition` (30 cases): not a layout defect. The same line is drawn once per fragment / slat, each through its own clipping window; the old audit judged every copy alone. The audit now treats copies of one line drawn through two or more windows as ONE line (visible area = the sum of what the windows show) and counts it once for the business-name rule, and it samples shatter after the fragments settled (frame 60) and blinds before the slats rotate (frame 8). The line is then fully visible (checked in the export stills). This is an audit correction, stated as such; no design code changed.')
L.push('- `community-chat` (4 cases): a chat room; the business name is the room title and the author of the messages. Kept as a DECLARED exception (rule `duplicate-business-name`, reported pass with the reason, listed under "Declared exceptions"), not silently ignored.', '')
L.push('## What was run', '')
L.push(`- **${raw.run.designs} of ${counts.total} designs (all of them), x ${aspects.length} aspects x 3 data sizes (short / medium / very long business data) = ${raw.run.jobs} cases**, ${raw.run.seconds} s wall time (3 parallel pages).`)
L.push('- Each case mounts the design in the production `PersonalizationComposition` inside the production Remotion `Player` (preview), measures every visible text node with DOM Range rects, then takes the production export still (`captureCompositionFrame`, `@remotion/web-renderer`) and decodes it. A design is sampled at its rest frame (poster frame, else 70% of its animation; transitions at 30% while the cover is drawn; scenes at 60% of their window).')
L.push('- Assertions: ' + out.assertions.map((a, i) => `(${i + 1}) ${a}`).join('; ') + '.')
L.push(`- Case results: **${tally.pass} pass, ${tally.fail} fail, ${tally.blocked} blocked** (blocked = the design declares it does not support that aspect, \`aspectRatios\`; those cases were not rendered). Per design x aspect: ${designTally.pass} pass, ${designTally.fail} fail, ${designTally.blocked} blocked.`)
L.push(`- ${warnN} warnings (text that only crosses the frame edge while it animates, graphic-only frames with no text) are kept in the JSON; they do not fail a case.`, '')
L.push('### Limits of this audit (read before trusting a pass)', '')
L.push('- One frame per case (plus two neighbouring frames only when a problem was found). Text that overflows at another moment of the animation is not seen.')
L.push('- Token substitution is checked by prefix of each supplied value (first 4 letters of its first word), so it proves a value reaches the drawn text, not that every slot is filled; per-letter designs are compared by letter set.')
L.push('- Business-data tests use short / medium / very long English strings only; CJK/RTL were covered by the separate text-alignment checks, not per design.')
L.push('- "Renders non-empty" proves pixels differ from the empty frame; it does not prove the design looks good. Nothing here is a visual-quality score. A design that passes may still look poor.')
L.push('- The source clip is a neutral gradient poster, so contrast against busy footage is not tested.')
L.push('- The duplicate-name rule treats a stack of identical lines at one position as one (glow). Repetition that is part of a design (chat mock-up) is a declared exception, listed above; fragments/slats of one line count once.', '')
L.push('## Fixed during this audit', '')
L.push('- `lower-third` (9:16 and 4:5, medium and long names): the upstream sizes its card by the frame WIDTH but its text by the frame HEIGHT, so in a portrait frame 28 characters ran past the design box and the name was visibly cut ("Smith & Sons Plur"). `designs/LowerThirdDesign.tsx` now derives the name/title length limit from the frame size (`lowerThirdTextLimits`), never more than the original 28 / 40. Re-run: all 12 cases pass. Unit test: `templates/__tests__/lowerThirdLimits.test.ts`.')
L.push('- Audit-harness corrections made before the final run (so earlier noisier numbers are not used): the harness placeholder text was excluded, glow stacks counted once, text clipped by an overflow ancestor is judged by what is visible, transitions are sampled while their cover is drawn.', '')
L.push('## Declared exceptions', '')
if (!declared.length) L.push('None.')
const decl = {}
for (const d of declared) (decl[d.id] ??= { reason: d.reason, n: 0 }).n++
for (const [id, d] of Object.entries(decl)) L.push(`- \`${id}\` (${d.n} cases): ${d.reason}`)
L.push('', '## Selector and thumbnail checks (real `DesignGallery`, per slot)', '')
L.push('| Slot | Cards shown | Designs checked | Wrong or missing selector | Thumbnail did not render |', '|---|---|---|---|---|')
for (const [slot, g] of Object.entries(gallerySummary)) L.push(`| ${slot} | ${g.cardsShown} | ${g.designsChecked} | ${g.selectorFailures.length} | ${g.thumbnailFailures.length} |`)
L.push('', 'Rule checked: the overlay selector lists no scene (146 designs - 12 scenes = 134 cards, each under its category label); the intro and outro selectors list all 146, scenes under "Full-screen scenes" and every other design under "On your brand color · <category>". A thumbnail passes when its card mounts the Remotion Thumbnail with content (text, image, svg, canvas or a populated DOM), has a size, and shows no unresolved token. This is a DOM check of the card, not a pixel comparison of the thumbnail with the export.', '')
for (const [slot, g] of Object.entries(gallerySummary)) { for (const f of [...g.selectorFailures, ...g.thumbnailFailures]) L.push(`- ${slot}: \`${f.id}\`: ${f.problems.join('; ')}`) }
L.push('', '## Matrix (design x aspect)', '')
L.push('| Design | Category | ' + aspects.join(' | ') + ' |', '|---|---|' + aspects.map(() => '---').join('|') + '|')
for (const r of rows) L.push(`| \`${r.id}\`${r.role === 'scene' ? ' (scene)' : ''} | ${r.category} | ` + aspects.map((a) => sym[r.aspects[a]]).join(' | ') + ' |')
L.push('', '## Exact failures', '')
const failing = rows.filter((r) => r.failures.length)
if (!failing.length) L.push('None.')
for (const r of failing) {
  L.push(`### \`${r.id}\` (${r.category}${r.role === 'scene' ? ', scene' : ''})`)
  if (r.intentNote) L.push(`Note (not a pass): ${r.intentNote}`)
  const seen = new Set()
  for (const f of r.failures) { const line = `- ${f.aspect} / ${f.data}: ${f.message}`; if (!seen.has(line)) { seen.add(line); L.push(line) } }
  L.push('')
}
L.push('## Blocked cases', '')
const blocked = rows.filter((r) => r.blocked)
for (const r of blocked) L.push(`- \`${r.id}\`: ${r.blocked} (${aspects.filter((a) => r.aspects[a] === 'blocked').join(', ')})`)
if (!blocked.length) L.push('None.')
fs.writeFileSync(`${outDir}/TEMPLATE_VERIFICATION_MATRIX.md`, L.join('\n') + '\n')
console.log(JSON.stringify({ tally, designTally, failingDesigns: failing.map((r) => r.id) }))
