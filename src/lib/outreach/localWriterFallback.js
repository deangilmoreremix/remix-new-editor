// src/lib/outreach/localWriterFallback.js
//
// What "Write with a model on this device" uses when this device cannot run a model well (no WebGPU, little memory, no storage) or the person
// would rather not download one: the same built-in, fixed templates the rest of Video Outreach already has. No model, no network, no invented facts.
import { buildText, SCRIPT_TEMPLATES, suggestScriptId, researchValues } from './research/personalize.js';
import { suggestHeaders, suggestMessages, suggestCtas, suggestEmail } from './copySuggest.js';
import { clock } from './transcript.js';

/**
 * A fixed-template draft for one kind of text.
 * @param {string} task one of LOCAL_TASK_IDS
 * @param {{ contact?:object, research?:object|null, lines?:{startMs:number,endMs:number,text:string}[], now?:number }} o
 * @returns {Promise<{ text:string, chapters:{at:string,title:string}[]|null }>}
 */
export async function templateDraft(task, { contact = {}, research = null, lines = [], now = Date.now() } = {}) {
  const industry = research ? researchValues(research, { now }).values.industry : '';
  const scriptId = suggestScriptId(industry) || 'intro';
  const fromTemplate = () => buildText(SCRIPT_TEMPLATES[scriptId]?.text || SCRIPT_TEMPLATES.intro.text, contact, research, { now }).text;
  switch (task) {
    case 'script':
    case 'promo':
    case 'teleprompter':
      return { text: `[pause]\n${fromTemplate().replace(/^Hi [^,]+,\s*/i, '').split(/(?<=[.!?])\s+/).join('\n')}\nIf it sounds useful, pick a time on the page and we will talk.`, chapters: null };
    case 'intro': return { text: fromTemplate(), chapters: null };
    case 'headline': case 'landing': return { text: suggestHeaders()[0], chapters: null };
    case 'description': return { text: suggestMessages('intro').join(' '), chapters: null };
    case 'cta': return { text: suggestCtas()[0], chapters: null };
    case 'emailIntro': return { text: suggestEmail('intro').body, chapters: null };
    case 'message': return { text: `${suggestMessages('intro')[0]}\n{{link}}`, chapters: null };
    case 'thumbnail': return { text: 'A video for {{company}}', chapters: null };
    case 'summary': {
      const text = lines.slice(0, 2).map((l) => l.text).join(' ').trim();
      return { text: text || '', chapters: null };
    }
    case 'chapters': {
      const { chaptersFromLines } = await import('./editTools.js'); // loaded only for chapters: it pulls in the editor
      const ch = chaptersFromLines(lines).map((c) => ({ at: clock(c.startMs), title: c.title }));
      return { text: ch.map((c) => `${c.at} ${c.title}`).join('\n'), chapters: ch };
    }
    default: throw new Error(`Unknown kind: ${task}`);
  }
}
