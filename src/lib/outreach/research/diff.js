// apps/video-outreach/src/lib/outreach/research/diff.js
//
// What changed between two readings of the same business's website, shown to the user after a refresh. Pure; compares what was found, never what the user approved or typed
// (those are separate and a refresh never touches them).
const t = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const LISTS = [
  ['Product', (p) => (p.products || []).map((f) => t(f.value?.name))],
  ['Product price', (p) => (p.products || []).filter((f) => f.value?.price).map((f) => `${t(f.value.name)}: ${t(f.value.price)}`)],
  ['Service', (p) => (p.services || []).map((f) => t(f.value?.name))],
  ['Offer', (p) => (p.offers || []).map((f) => t(f.value?.text || f.value?.name || f.value))],
  ['Location', (p) => (p.locations || []).map((f) => t(f.value?.address))],
  ['Contact', (p) => (p.contacts || []).map((f) => `${t(f.value?.kind)}: ${t(f.value?.value)}`)],
  ['Colour', (p) => (p.brand?.colors || []).map((f) => t(f.value))],
  ['Logo', (p) => (p.brand?.logos || []).map((f) => t(f.value?.url))],
  ['Wording', (p) => (p.brand?.messaging || []).map((f) => `${t(f.value?.kind)}: ${t(f.value?.text)}`)],
  ['Testimonial', (p) => (p.testimonials || []).map((f) => t(f.value?.quote))],
  ['Person', (p) => (p.people || []).map((f) => t(f.value?.name))],
  ['Call to action', (p) => (p.ctas || []).map((f) => `${t(f.value?.text)}: ${t(f.value?.url)}`)],
  ['Business name', (p) => [t(p.businessName?.value)]],
];

/** @returns {{ added:{kind:string,text:string}[], removed:{kind:string,text:string}[], same:number }} */
export function diffProfiles(before, after) {
  const added = []; const removed = []; let same = 0;
  for (const [kind, get] of LISTS) {
    const a = new Set(get(before || {}).filter(Boolean)); const b = new Set(get(after || {}).filter(Boolean));
    for (const x of b) { if (a.has(x)) same += 1; else added.push({ kind, text: x.slice(0, 200) }); }
    for (const x of a) if (!b.has(x)) removed.push({ kind, text: x.slice(0, 200) });
  }
  return { added: added.slice(0, 30), removed: removed.slice(0, 30), same };
}
