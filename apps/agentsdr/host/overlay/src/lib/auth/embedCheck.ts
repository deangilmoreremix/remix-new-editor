/**
 * Whether a sign-in request really comes from the SmartVideo page (host layer, see host/README.md).
 *
 * The token exchange sets a session, so a link in an email or on another site must not be able to start it (it would sign a visitor in
 * to someone else's workspace). Browsers label every request: a SmartVideo page framing this app sends
 * `Sec-Fetch-Dest: iframe` and `Sec-Fetch-Site: same-site`. A proxy in front of the app may drop those labels, so without them the
 * request must carry a Referer from a SmartVideo origin instead. Anything else is refused.
 */
// Replaced with the origins in host/hosts.json (frameAncestors) when host/apply.mjs runs. Unreplaced, it matches nothing: fail closed.
export const SMARTVIDEO_ORIGINS: readonly string[] = ["__SMARTVIDEO_ORIGINS__"];

type HeaderReader = { get(name: string): string | null };

export function startedByEmbeddingSite(headers: HeaderReader | undefined, origins: readonly string[] = SMARTVIDEO_ORIGINS): boolean {
  const dest = headers?.get("sec-fetch-dest") ?? null;
  const site = headers?.get("sec-fetch-site") ?? null;
  if (dest && dest !== "iframe") return false; // a top-level page load, an image, a fetch...
  if (site && site !== "same-site" && site !== "same-origin") return false; // framed by another site
  if (dest === "iframe" && site) return true; // complete browser labels, and they pass
  // Partial or no labels (an old browser, or a proxy that dropped them): the Referer has to be a SmartVideo page.
  const referer = headers?.get("referer");
  if (!referer) return false;
  try {
    return origins.includes(new URL(referer).origin);
  } catch {
    return false;
  }
}
