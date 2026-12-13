/**
 * Services that charge for each call. Used to check that a session which was meant to run free (local voices, local timing, local
 * translation, in-browser render) did not contact one. Only the address is ever kept; never a request body or the text of a script.
 */
export const PAID_SERVICES: ReadonlyArray<{ name: string; test: RegExp }> = [
  { name: 'OpenAI', test: /api\.openai\.com|openai-enhance/i },
  { name: 'MiniMax', test: /minimax/i },
  { name: 'ElevenLabs', test: /elevenlabs/i },
  { name: 'MuAPI', test: /muapi/i },
  { name: 'The app\'s paid generation routes', test: /\/api\/agent-audio|\/api\/api\/v1\/|\/api\/v1\/upload_file|personalization\/(image-edit|image-smart-edit|image-analyze|recast)/i },
]

export interface PaidCall { service: string; count: number; /** Example address, without its query string. */ example: string }
export interface PaidReport { calls: PaidCall[]; inspected: number; /** False when the browser had already dropped older entries, so the list may be incomplete. */ complete: boolean }

/** Groups the paid-service requests among `urls`. Query strings and fragments are dropped before anything is kept. */
export function findPaidCalls(urls: readonly string[]): PaidCall[] {
  const by = new Map<string, PaidCall>()
  for (const raw of urls) {
    const url = raw.split(/[?#]/)[0]
    const hit = PAID_SERVICES.find((s) => s.test.test(url))
    if (!hit) continue
    const prev = by.get(hit.name)
    if (prev) prev.count++
    else by.set(hit.name, { service: hit.name, count: 1, example: url.length > 90 ? `${url.slice(0, 87)}...` : url })
  }
  return [...by.values()]
}
