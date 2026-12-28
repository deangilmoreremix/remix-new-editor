// [remix] Demo clips for the editor's assistant. The same manifest as the hover help, the landing page and Ask SmartVideo
// (src/data/timelineClips.json), matched on the user's question so the answer can show the right clip.
// @ts-expect-error plain JS data module
import { allClips, clipsForQuestion, formatClipDuration as fmt } from '../../../lib/timelineClips.js';
import type { HelpClipData } from '../../components/ui/help-clip';

export const formatClipDuration = fmt as (seconds: number) => string;

/** Up to two clips for a question asked inside the Timeline Editor (empty when nothing matches). */
export function clipsForAssistantQuestion(question: string | undefined | null): HelpClipData[] {
  return clipsForQuestion(question ?? '', [], 'timeline') as HelpClipData[];
}

/** One line per clip for the assistant's system prompt, so it can name the right clip. The app attaches the player itself. */
export function demoClipsKnowledge(): string {
  const lines = (allClips() as HelpClipData[]).map((c) => `- ${c.title}: ${c.summary ?? ''}`.trim());
  return [
    '## Demo clips (shown by the app)',
    'The app can show a short demo clip (most are silent with on-screen captions; some include a voice-over) under your answer when the question matches one of these. You may recommend one by its exact title ("Watch the demo: <title>"). Never write video addresses or links yourself.',
    ...lines,
  ].join('\n');
}
