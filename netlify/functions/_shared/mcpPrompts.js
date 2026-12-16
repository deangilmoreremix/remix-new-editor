// Prompt helpers for the MCP: the app's own GTM Boost prompt builder (src/lib/gtmResponses.js), run with the key owner's own
// stored OpenAI key. No operator key is ever used: without a saved OpenAI key the call stops with a clear message.
import { generateGTMVariants, refineGTMPrompt, resolveGtmModel } from '../../../src/lib/gtmResponses.js';
export const PROMPT_ACTIONS = { variants: 'write', refine: 'write' };
const reply = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const err = (statusCode, message) => reply(statusCode, { error: { message } });
const short = (v, n = 600) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);

export function createPromptsStudio({ variants = generateGTMVariants, refine = refineGTMPrompt } = {}) {
  return async function promptsStudio(body, who) {
    if (!who?.userId || who.userId === 'byok') return err(401, 'This needs a signed-in SmartVid MCP key.');
    const action = String(body?.action || '');
    if (!Object.hasOwn(PROMPT_ACTIONS, action)) return err(400, 'Unknown action.');
    const apiKey = who.keys?.openai;
    if (!apiKey) return err(400, 'Prompt helpers use your own OpenAI key. Save it in SmartVid → Settings → API keys, then create a new MCP key.');
    const model = resolveGtmModel(short(body?.model, 60));
    try {
      if (action === 'variants') {
        const basePrompt = short(body?.prompt, 4000);
        if (!basePrompt) return err(400, 'Give the prompt to improve.');
        const params = {
          basePrompt, model, appTheme: short(body?.studio, 40) || 'image-studio',
          role: short(body?.role, 80), industry: short(body?.industry, 80), methodology: short(body?.methodology, 80),
          tonality: short(body?.tonality, 80), angle: short(body?.angle, 80),
          focus: Array.isArray(body?.focus) ? body.focus.slice(0, 6).map((x) => String(x).slice(0, 60)) : [],
        };
        const count = Math.min(Math.max(parseInt(body?.count, 10) || 3, 1), 4);
        const out = await variants(params, { count, apiKey });
        return reply(200, { variants: out.map((v) => ({ prompt: v.prompt, response_id: v.responseId })) });
      }
      const rid = short(body?.response_id, 120); const instruction = short(body?.instruction, 1000);
      if (!rid || !instruction) return err(400, 'Give a response_id from a previous result and an instruction.');
      const out = await refine(rid, instruction, { model, appTheme: short(body?.studio, 40) || 'image-studio', apiKey });
      return reply(200, { prompt: out.prompt, response_id: out.responseId });
    } catch (e) {
      const m = String(e?.message || '');
      if (/401|invalid_api_key|Incorrect API key/i.test(m)) return err(401, 'Your OpenAI key was rejected. Check it in SmartVid → Settings → API keys.');
      return err(502, 'The prompt helper could not finish right now.');
    }
  };
}
