// Every user-facing screen of the original Décroche app (apps/decroche, hosted as Advanced AI) that the studio can open inside its frame.
//
// Why a list: the frame is signed in by the single-use /api/host/sso/exchange link, which lands on `/` (or a practice route). To reach a
// specific original screen (the business profile, the team and its missions, the scenario library...) the studio navigates the SAME
// frame to a path on the pod's own origin once the pod session exists. Only paths on this allowlist, built from the pod origin the
// session endpoint returned, are ever used: a deep link can never point the frame at another site or another path.
//
// The paths are the Symfony routes in apps/decroche/src/Controller (Play, Library, Call, Progress, Team, Settings, Account). Screens that
// need a manager ("manager") answer 403 for a seller; the studio still lists them, and the pod's own message explains.

export type HostedViewId =
  | 'home' | 'prepare' | 'library' | 'new-scenario' | 'calls' | 'progress' | 'offer'
  | 'team' | 'company' | 'situations' | 'scorecard' | 'account' | 'profile'

export type HostedGroup = 'practise' | 'review' | 'manage' | 'account'

export interface HostedView {
  id: HostedViewId
  label: string
  /** Path on the pod origin. Always starts with a single slash, no query, no fragment. */
  path: string
  group: HostedGroup
  /** The pod answers 403 unless the signed-in member is a manager. */
  manager: boolean
  /** What the original screen is for, in the studio's words. */
  help: string
  /** The feature this screen carries (dashboard, original AI sales agents, business profile, team training...). */
  feature: string
}

export const HOSTED_VIEWS: readonly HostedView[] = [
  { id: 'home', label: 'AI customers', path: '/', group: 'practise', manager: false, feature: 'original AI sales agents', help: 'Start a live call with one of the original AI customer personas; the coach agent grades it afterwards.' },
  { id: 'prepare', label: 'Prepare a call', path: '/prepare', group: 'practise', manager: false, feature: 'prospect simulation', help: 'Describe a real prospect and the AI writes a rehearsal for that call.' },
  { id: 'library', label: 'Scenario library', path: '/library', group: 'practise', manager: false, feature: 'training scenarios', help: 'Every rehearsal your workspace has, ready to replay.' },
  { id: 'new-scenario', label: 'New scenario', path: '/library/new', group: 'practise', manager: true, feature: 'training scenarios', help: 'Write your own rehearsal (managers).' },
  { id: 'calls', label: 'Call history', path: '/calls', group: 'review', manager: false, feature: 'practice history', help: 'Past calls with transcripts, debriefs and replays.' },
  { id: 'progress', label: 'Hosted dashboard', path: '/progress', group: 'review', manager: false, feature: 'dashboard', help: 'Your scores and trend across Advanced AI calls.' },
  { id: 'offer', label: 'Business profile', path: '/offer', group: 'review', manager: false, feature: 'business profile', help: 'The offer sheet the AI customers know about your business.' },
  { id: 'team', label: 'Team and missions', path: '/team', group: 'manage', manager: true, feature: 'team training', help: 'Invite sellers, set missions and see who has practised (managers).' },
  { id: 'company', label: 'Company settings', path: '/settings', group: 'manage', manager: true, feature: 'business profile', help: 'Company name, website analysis and the offer (managers).' },
  { id: 'situations', label: 'Call situations', path: '/settings/situations', group: 'manage', manager: true, feature: 'training scenarios', help: 'The situations your workspace rehearses (managers).' },
  { id: 'scorecard', label: 'Scorecard', path: '/settings/scorecard', group: 'manage', manager: true, feature: 'conversation evaluation', help: 'The criteria the coach grades each call on (managers).' },
  { id: 'account', label: 'Account', path: '/account', group: 'account', manager: false, feature: 'settings', help: 'Your account, language and assistant (MCP) key.' },
  { id: 'profile', label: 'My profile', path: '/me', group: 'account', manager: false, feature: 'user preferences', help: 'Your name and role as the AI customers see it.' },
] as const

export const HOSTED_GROUPS: ReadonlyArray<{ id: HostedGroup; label: string }> = [
  { id: 'practise', label: 'Practise' },
  { id: 'review', label: 'Review' },
  { id: 'manage', label: 'Manage' },
  { id: 'account', label: 'Account' },
]

const BY_ID = new Map<string, HostedView>(HOSTED_VIEWS.map((v) => [v.id, v]))

export const isHostedViewId = (value: unknown): value is HostedViewId => typeof value === 'string' && BY_ID.has(value)
export const hostedView = (id: unknown): HostedView | null => (typeof id === 'string' ? BY_ID.get(id) ?? null : null)

/** The absolute URL of a screen on the pod, or null when the id is unknown or the origin is not a plain https/http origin. */
export function hostedUrl(origin: string | null | undefined, id: unknown): string | null {
  const view = hostedView(id);
  if (!view || !origin) return null;
  try {
    const o = new URL(origin);
    if ((o.protocol !== 'https:' && o.protocol !== 'http:') || o.username || o.password) return null;
    return `${o.origin}${view.path}`;
  } catch {
    return null;
  }
}

/** True only for an exact allowlisted path on the pod's own origin (what a frame navigation is allowed to target). */
export function isAllowedHostedUrl(url: string, origin: string | null | undefined): boolean {
  if (!origin) return false;
  try {
    const u = new URL(url), o = new URL(origin);
    return u.origin === o.origin && !u.search && !u.hash && HOSTED_VIEWS.some((v) => v.path === u.pathname);
  } catch {
    return false;
  }
}

/** The studio deep link that opens Advanced AI at a screen: /studio/smartsales?intent=hosted&view=team. */
export function hostedHref(id: HostedViewId): string {
  return `/studio/smartsales?intent=hosted&view=${encodeURIComponent(id)}`;
}
