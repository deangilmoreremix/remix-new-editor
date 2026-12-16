/**
 * "Copilot response ready" desktop notification. It is shown only when the person has already allowed notifications
 * (bell → Settings → Allow desktop notifications). It never asks for permission by itself: a prompt that appears without a
 * click is easy to refuse, and a refusal cannot be undone from the page.
 */
export function notifyCopilotResponseReady(): void {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  new Notification('Copilot', { body: 'Your response is ready in the LLM tab.' });
}
