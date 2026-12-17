# Website to page

What exists in code today for turning a business website into an editable Video Page. Status of every part is in `SMARTVIDEO_OUTREACH_PAGES_IMPLEMENTATION_TRACKER.md` (rows PG-01 to PG-04). Nothing here has been run at smartvid.app.

## What happens

1. **Research.** The Research card in Video Outreach reads a prospect's website (`src/components/outreach/ResearchPanel.js`, `src/lib/outreach/research/`). Quick reads use the free in-repo engine. Deep and Complete scans need the Scrapling worker on Beam, which is not deployed, so today every scan stays on the Quick path. Every fact keeps the page it came from, the method and the date.
2. **Approve.** Only facts and pictures you approve can reach a page. Testimonials need recorded permission. Offers are placed only while fresh (a day).
3. **Build.** `src/lib/landingPages/businessPage.js` turns the approved profile into editor data that uses the page editor's existing components (navigation, hero, text, feature cards, FAQ, quote, contact band, call to action, footer). A section appears only when the profile holds the facts for it. What was left out is reported. Page text is original layout and copy, never copied website HTML.
4. **Recommend a design.** `src/lib/landingPages/templateMatch.js` scores the shipped designs by industry (a plumber falls back to local-service designs) and gives reasons and warnings, for example a testimonial design for a business with no usable testimonials. No model is used.
5. **Check.** `src/lib/landingPages/pageChecks.js` finds unsafe links, empty required form fields, links to missing sections (errors) and missing alt text, low contrast, long headlines and tokens with no fallback (warnings). It checks the page's data; it does not load the page or test that a link answers.
6. **One prospect, one page.** `src/lib/outreach/prospectPage.js` makes a page for a single prospect from their research and puts the campaign's personal player on it. It never publishes by itself, and it adds a picture only if you chose it on the Research card. The link is returned only after you publish.

## Limits you will meet

- No paste-a-URL flow inside Video Pages itself; the profile comes from Outreach research.
- Fonts: a discovered font name maps to an open-licence family from a fixed list. A business's own font is never copied.
- Pages are made one prospect at a time. Bulk page creation and bulk publish are not built.
- Product, service and offer pages, reusable sections and business variants are not built.
- Tests are jsdom only (`src/lib/landingPages/__tests__/businessPage.test.js`, `businessPageModal.test.js`, `src/lib/outreach/__tests__/research/prospectpage.test.ts`). The flow has not been run in a real browser.
