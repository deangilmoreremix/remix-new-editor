// src/lib/outreach/mouthGreetings.js (VO-09 gap C follow-up)
//
// The greetings the "Greeting vs mouth" check compares the mouth with: each prospect's OWN greeting, found the same way the campaign finds
// it (the greeting text with that prospect's details filled in, spoken with the draft's voice settings, looked up in draft.voiceCache, which
// is where the Voice step and the campaign keep voiced greetings). It never makes a voice request and never changes the draft. A prospect
// with no voiced greeting yet falls back to the single Voice-step greeting (draft.voice.fallbackUrl), exactly as the campaign plays it.
import { contactProfile as defaultProfile, cachedVoice } from './draft.js';
import { resolveLineFor } from '../editor/personalize/perContact.js';
import { spokenText, respellingsFor } from './localVoiceover.js';
import { collectGreetings } from './mouthCheck.js';
import { hasUsableClip } from './nameClips.js';

const nameOf = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ') || c?.email || String(c?.id ?? '');

/** @returns the collectGreetings() result for this draft, plus `single` (the Voice-step greeting or null). deps are injectable for tests. */
export function draftGreetings(draft, { contactProfile = defaultProfile, resolve = resolveLineFor, lookup = cachedVoice, cap } = {}) {
  const v = draft?.voice || {};
  const single = v.fallbackUrl && Number(v.fallbackDuration) > 0 ? { url: v.fallbackUrl, seconds: Number(v.fallbackDuration) } : null;
  const local = v.mode === 'local';
  const contacts = (draft?.contacts || []).map((c) => ({ id: String(c.id), name: nameOf(c), raw: c }));
  const text = String(draft?.greeting || '').trim();
  const out = collectGreetings({
    contacts, fallback: single, ...(cap ? { cap } : {}),
    // A prospect whose own recorded clip plays (nameClips.js; not with lip-sync) has no synthetic greeting: not checked.
    skip: (c) => !v.lipsync && hasUsableClip(draft, c.raw),
    lineFor: text ? (c) => { const line = resolve(text, contactProfile(c.raw)); return line ? (local ? spokenText(line, respellingsFor(draft, c.id)) : line) : null; } : () => null,
    lookup: (spoken) => lookup(draft, spoken),
  });
  return { ...out, single };
}

