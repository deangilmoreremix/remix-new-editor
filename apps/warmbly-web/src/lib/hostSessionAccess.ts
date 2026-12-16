// SmartVideo paid access (local to this build, see ../../UPSTREAM.md). The backend refuses anyone without SmartVideo full
// access with HTTP 403 and code "not_entitled", both at the Clerk exchange and on any later request once access lapses.
// That is not a sign-in failure: the studio around this same-origin iframe owns the upgrade screen, so the dashboard tells
// it and stops asking.

export const NOT_ENTITLED = "not_entitled";

/** The message the studio (src/components/studios/SmartWarmupAIStudio) listens for. */
export const NOT_ENTITLED_MESSAGE = { source: "smartwarmupai", type: NOT_ENTITLED } as const;

/** True for the backend's paid-access refusal. */
export function isNotEntitled(err: unknown): boolean {
    const e = err as { status?: number; code?: string } | null;
    return !!e && e.status === 403 && e.code === NOT_ENTITLED;
}

/**
 * Tells the host page to show its upgrade screen, only when that page is on this same origin (reading its location throws
 * otherwise), and only to that origin. Returns false when there is no same-origin host to tell, as when the dashboard is
 * opened on its own or framed by another site.
 */
export function tellHostNotEntitled(win: Window = window): boolean {
    try {
        const host = win.parent;
        if (!host || host === win) return false;
        const origin = win.location.origin;
        if (!origin || origin === "null" || host.location.origin !== origin) return false;
        host.postMessage(NOT_ENTITLED_MESSAGE, origin);
        return true;
    } catch {
        return false;
    }
}
