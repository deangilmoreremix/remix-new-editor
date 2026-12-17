// @vitest-environment node
// Opt-in live run of a real model through Transformers.js on this machine's CPU (no browser): LOCAL_LLM_LIVE=<repo>|<dtype> npx vitest run ...
// Skipped in normal runs. Needs the model files in LOCAL_LLM_DIR (default /tmp/claude-0/hfmodels/<repo>/...), because Node's fetch here
// does not go through the sandbox proxy. Used to record the timings in docs/slices/local-llm.md.
import { describe, it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { writeLocalDraft, LOCAL_TASK_IDS } from '../localWriter.js';

const spec = process.env.LOCAL_LLM_LIVE;
const log = (m) => appendFileSync(process.env.LOCAL_LLM_OUT || '/dev/stderr', `${m}\n`);
const [repo, dtype] = String(spec || '').split('|');
const facts = [
  { key: 'firstname', label: 'Prospect first name', value: 'Dana', from: 'contact' },
  { key: 'company', label: 'Prospect company', value: 'Harbor Dental', from: 'contact' },
  { key: 'businessname', label: 'Business name', value: 'Harbor Dental', from: 'research' },
  { key: 'service', label: 'Service', value: 'family dentistry', from: 'research' },
  { key: 'city', label: 'City', value: 'Tampa', from: 'research' },
];
const userText = 'I make short personal videos for local businesses. I want to offer to record a 60 second video showing patients what a first visit looks like, and ask for a 15 minute call.';
const transcript = [{ at: '0:00', text: 'Hi Dana, I made this for Harbor Dental.' }, { at: '0:20', text: 'Here is how a first visit video could look for new patients.' }, { at: '0:45', text: 'If it helps, pick a time for a short call.' }];

describe.skipIf(!spec)('live local model', () => {
  it('writes every kind', async () => {
    const { pipeline, env } = await import('@huggingface/transformers');
    env.allowRemoteModels = false; env.allowLocalModels = true; env.localModelPath = process.env.LOCAL_LLM_DIR || '/tmp/claude-0/hfmodels/';
    const t0 = Date.now();
    const gen = await pipeline('text-generation', repo, { dtype, device: 'cpu' });
    log(`LOAD ${repo} ${dtype}: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    let tok = 0; let ms = 0;
    const generate = async (messages, { maxNewTokens }) => {
      const s0 = Date.now();
      const out = await gen(messages, { max_new_tokens: maxNewTokens, do_sample: false, repetition_penalty: 1.1 });
      const reply = out[0].generated_text.at(-1).content;
      const n = (await gen.tokenizer(reply)).input_ids.dims.at(-1);
      tok += n; ms += Date.now() - s0; last = { ms: Date.now() - s0, n };
      return reply;
    };
    let last = null;
    for (const task of LOCAL_TASK_IDS) {
      try {
        const out = await writeLocalDraft(task, { facts, userText, transcript }, { generate });
        log(`--- ${task} (${last.ms} ms, ${last.n} tok)\n${out.text}\nGROUNDING: ${out.message}\nFLAGS: ${JSON.stringify(out.grounding.flags.map((f) => `${f.kind}:${f.text}`))}${out.droppedTimestamps.length ? `\nDROPPED TIMES: ${out.droppedTimestamps}` : ''}`);
      } catch (err) { log(`--- ${task} FAILED: ${err.message}`); }
    }
    log(`TOTAL ${repo} ${dtype}: ${tok} tok in ${(ms / 1000).toFixed(1)}s = ${(tok / (ms / 1000)).toFixed(1)} tok/s`);
  }, 900000);
});
