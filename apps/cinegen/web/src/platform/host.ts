// Bridge to the SmartVideo app that embeds CineGen.
//
// CineGen Studio serves this build from the same site and sets
// `window.__cinegenHost` before loading it. When that bridge is present,
// CineGen keeps projects and media in Supabase with the signed-in user's
// session instead of calling the CineGen server.

import { createClient } from '@supabase/supabase-js';
import { createSupabaseStore, type SupabaseLike, type SupabaseStore } from './supabase-store';

export interface CineGenHost {
  supabaseUrl: string;
  supabaseAnonKey: string;
  /** Verified Supabase access token for the signed-in user, or null. */
  getAccessToken: () => Promise<string | null>;
  /** Signed-in Clerk user id, or null. */
  getUserId: () => string | null;
}

function findHost(): CineGenHost | null {
  if (typeof window === 'undefined') return null;
  const candidates: Array<Window | null> = [window];
  try {
    if (window.parent && window.parent !== window) candidates.push(window.parent);
  } catch {
    // Cross-origin parent: not our host.
  }
  for (const candidate of candidates) {
    try {
      const host = (candidate as (Window & { __cinegenHost?: CineGenHost }) | null)?.__cinegenHost;
      if (host?.supabaseUrl && host.supabaseAnonKey && typeof host.getAccessToken === 'function') return host;
    } catch {
      // Cross-origin access throws; ignore.
    }
  }
  return null;
}

/** True when running inside SmartVideo, where there is no CineGen server. */
export function hasCineGenHost(): boolean {
  return findHost() !== null;
}

let cached: { host: CineGenHost; store: SupabaseStore } | null | undefined;

export function getHostStore(): SupabaseStore | null {
  if (cached === undefined) {
    const host = findHost();
    if (!host) {
      cached = null;
    } else {
      const client = createClient(host.supabaseUrl, host.supabaseAnonKey, {
        accessToken: () => host.getAccessToken(),
      });
      cached = { host, store: createSupabaseStore(client as unknown as SupabaseLike, { getUserId: host.getUserId }) };
    }
  }
  return cached?.store ?? null;
}
