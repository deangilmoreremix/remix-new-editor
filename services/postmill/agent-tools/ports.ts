/**
 * Everything the tools need from the outside, injected. The tools hold no credentials, open no connections of their own and
 * add no backend: each port is bound by the host to a service that already exists.
 *
 * Bindings (host side):
 *   smartvideoFor -> the SmartVideo app's own API as the signed-in customer (`/api/personalization/*`, `/api/openverse/*`,
 *                  `/api/pexels/*`, `/api/pixabay/*`). Cookie / Clerk token / service identity is the client's business.
 *   projects    -> `buildFactoryProjects` from bulkVideoFactory.ts, plus the project store used by the personalization studio.
 *   postmill    -> Postmill's own services (campaigns, campaign notes, public posts API with type "draft").
 *   muapi       -> services/postmill/muapi (planner, MuapiGenerationAdapter, discoverAccounts) bound to the acting tenant.
 *                  Used for plans, paid generation, job status and account listing. NEVER for publishing: there is no publish port.
 */
import type { ApprovalStore, CreateToolFn, SpendAuthorization } from './types';
import type { HostResolver } from './url-guard';

export interface HttpRequest {
  /** GET for every read. POST only for the free business-discovery search (it is a query, `/api/personalization/find-businesses`). */
  method: 'GET' | 'POST';
  /** App-relative path, always one of the fixed SmartVideo routes the tools use. */
  path: string;
  query?: Record<string, string | number | undefined>;
  /** JSON body for the POST above. Never carries identity: the client acts as the customer by its own credentials. */
  body?: Record<string, unknown>;
  signal?: AbortSignal;
}
export interface HttpResult {
  status: number;
  /** Parsed JSON body, or null when the body was not JSON. */
  body: unknown;
  headers?: Record<string, string>;
}
/** An authenticated client for SmartVideo's own API. */
export interface SmartVideoHttp {
  request(req: HttpRequest): Promise<HttpResult>;
}

/** Same shape as `buildFactoryProjects` in bulkVideoFactory.ts (the master is opaque to the tools). */
export type BuildFactoryProjectsFn = (
  masterId: string,
  master: any,
  rows: Array<Record<string, unknown>>,
  map: Record<string, string | null>,
  opts?: { extraAllowedOrigins?: readonly string[] },
) => {
  projects: Array<{
    id: string; idempotencyKey: string; rowIndex: number; label: string; ready: boolean; duplicateOf: string | null;
    issues: Array<{ column: string; target: string | null; message: string }>;
    inputProps: unknown;
  }>;
  counts: { rows: number; ready: number; invalid: number; duplicates: number };
};

export interface ProjectsPort {
  buildFactoryProjects: BuildFactoryProjectsFn;
  /** The saved master project a bulk run clones. Null when it does not exist or is not this customer's. */
  getMaster(actor: ActorRef, masterId: string): Promise<unknown | null>;
  /** Persist the READY projects. Omit when the host cannot; the tool then reports `persisted: false`. */
  saveFactoryProjects?(actor: ActorRef, masterId: string, projects: Array<{ id: string; idempotencyKey: string; label: string; inputProps: unknown }>): Promise<{ savedIds: string[] }>;
  /** Which of these project ids exist for this customer. Omit when unavailable; the render plan then says ids were not checked. */
  existingProjectIds?(actor: ActorRef, ids: string[]): Promise<string[]>;
}

export interface ActorRef { orgId: string; userId: string }

export interface DraftRequest {
  videoUrl: string;
  caption: string;
  title?: string;
  integrationIds?: string[];
  campaignId?: string;
  projectId?: string;
  /** Idempotency key derived from the request, so a retry never makes a second draft. */
  idempotencyKey: string;
}
export interface PostmillPort {
  /** Creates a post with type "draft" and NO schedule date. Never "schedule" or "now". */
  createDraft(actor: ActorRef, req: DraftRequest): Promise<{ draftId: string; groupId?: string }>;
  createCampaign(actor: ActorRef, req: { name: string; description?: string; startDate?: string; endDate?: string; tags?: string[]; client?: string; project?: string }): Promise<{ id: string; name: string }>;
  /** Planning metadata only: a campaign note. It must not create, schedule or approve a post. */
  addPlanningEntry(actor: ActorRef, req: { campaignId: string; plannedFor: string; title: string; notes?: string; videoProjectId?: string; channelHint?: string }): Promise<{ entryId: string }>;
  /** Null when it is not this customer's draft. */
  getDraft(actor: ActorRef, draftId: string): Promise<{ id: string; caption: string; videoUrl?: string; status: string } | null>;
}

export interface MuapiGenerationRequest {
  kind: 'image' | 'video' | 'audio';
  model: string;
  prompt: string;
  params?: Record<string, string | number | boolean>;
  inputUrls?: string[];
}
/** What a paid request would be, as MuAPI's planner sees it. */
export interface MuapiPlan {
  /** `GenerationPlan.planHash`: what a SpendAuthorization approves. Changes if anything that would be sent changes. */
  planHash: string;
  /** Estimated total in USD, or null when the price is unknown. Never guessed. */
  costUsd: number | null;
  /** Why the plan may not run. Empty = it may (given a SpendAuthorization). */
  blockers: string[];
}
/** A batch plan for Hybrid (one shared request) or Full AI (one request per row) mode. Free mode has none: it generates nothing. */
export interface BatchPlanRequest {
  mode: 'hybrid' | 'full';
  rowKeys: string[];
  shared?: MuapiGenerationRequest;
  requests?: Array<{ rowKey: string; request: MuapiGenerationRequest }>;
}
export interface BatchPlanSummary {
  planHash: string;
  mode: 'hybrid' | 'full';
  rowCount: number;
  jobCount: number;
  /** Total in USD when every model has a listed price, otherwise null (never guessed). */
  totalUsd: number | null;
  unknownModels: string[];
  warnings: string[];
  blockers: string[];
}
export interface MuapiJobStatus {
  jobId: string;
  status: 'queued' | 'submitting' | 'submitted' | 'succeeded' | 'failed' | 'cancelled' | 'uncertain';
  failure?: string;
  /** Result URLs as the provider reported them. The tool strips query strings and fragments before returning them. */
  outputUrls: string[];
  estimatedUsd: number | null;
  updatedAt: string;
}
export interface MuapiAccount { id: string; platform: string; name?: string; usable: boolean }
export interface MuapiPort {
  /** Builds the plan for a Hybrid or Full AI batch. Pure: sends nothing, spends nothing (host: `buildPlanFromRequest` in host-core). */
  planBatch(actor: ActorRef, req: BatchPlanRequest): Promise<BatchPlanSummary>;
  /** One job of THIS tenant. Null when it does not exist or belongs to someone else (host: `MuapiGenerationAdapter.getJob`, tenant-scoped store). */
  jobStatus(actor: ActorRef, jobId: string): Promise<MuapiJobStatus | null>;
  /** Accounts the customer connected in MuAPI (host: `discoverAccounts`). Read only: listing never connects, posts or changes anything. */
  listAccounts(actor: ActorRef): Promise<MuapiAccount[]>;
  /** Builds the plan for exactly this request. Pure: sends nothing, spends nothing. */
  plan(actor: ActorRef, req: MuapiGenerationRequest): Promise<MuapiPlan>;
  /**
   * Called only with an authorization that passed every check here and was consumed. The host runs
   * `MuapiGenerationAdapter.execute(plan, spend)`, which validates it again, dedupes by plan fingerprint and counts attempts.
   * Returns when the job is accepted, not when it is finished.
   */
  generate(actor: ActorRef, req: MuapiGenerationRequest, spend: SpendAuthorization, plan: MuapiPlan): Promise<{ jobId: string; state: 'submitted' | 'queued' }>;
}

export interface EntitlementsPort {
  /** Whether this org/user may use this feature. `feature` is one of `FEATURES`. */
  check(actor: ActorRef, feature: string): Promise<{ allowed: boolean; reason?: string }>;
}

export const DEFAULT_MAX_SPEND_USD_PER_CALL = 5;

export const FEATURES = {
  businessProfiles: 'smartvideo.business_profiles',
  stockSearch: 'smartvideo.stock_search',
  bulkVideo: 'smartvideo.bulk_video',
  postmillPlanning: 'smartvideo.postmill_planning',
  postmillDraft: 'smartvideo.postmill_draft',
  muapiGeneration: 'smartvideo.muapi_generation',
  businessDiscovery: 'smartvideo.business_discovery',
  mediaLibrary: 'smartvideo.media_library',
  videoPages: 'smartvideo.video_pages',
  videoOutreach: 'smartvideo.video_outreach',
} as const;

export interface SmartVideoToolDeps {
  /**
   * A client for SmartVideo's own API acting as THIS customer (the routes authenticate with the customer's Clerk session and
   * scope every row to that user). It is a factory so the binding to the acting user is explicit: never return a shared or
   * service-wide client here.
   */
  smartvideoFor(actor: ActorRef): SmartVideoHttp;
  projects: ProjectsPort;
  postmill: PostmillPort;
  muapi: MuapiPort;
  entitlements: EntitlementsPort;
  /** Required for paid tools. Without it they refuse (fail closed). */
  approvals?: ApprovalStore;
  /**
   * The spend authorization THIS user already approved in the host's approval UI for exactly this plan hash (an unused, unexpired
   * row of the host approval store), or null. Consulted by a paid tool only when the run's trusted context carries none: upstream's
   * confirmation route re-runs a parked call with a fresh context, so without this a paid call could never complete after the
   * person approved. The result goes through every check a context-supplied authorization goes through (acting user, plan hash,
   * window, quote within the authorized maximum, hard per-call cap, single-use `approvals.consume`). A throw counts as "none".
   */
  findApprovedSpend?(actor: ActorRef, planHash: string): Promise<SpendAuthorization | null>;
  /** Real `createTool` from `@mastra/core/tools`. Defaults to a local stand-in with the same shape. */
  createTool?: CreateToolFn;
  /** Optional DNS resolver so URL checks can also reject names that resolve to private addresses. */
  resolveHost?: HostResolver;
  /** Optional proof that a video URL is a finished export of this customer's. When absent the draft says `videoVerified: false`. */
  verifyCompletedVideo?(actor: ActorRef, videoUrl: string): Promise<boolean>;
  /**
   * Maps the acting Postmill user (from trusted request context) to the host customer: the id every host-side record (approvals, ledger,
   * requests, jobs, API tokens) is keyed by. Applied once, by the guard, before any port sees the actor. Null / throw = refused.
   * Omit where Postmill's ids already are the host's ids (tests).
   */
  resolveActor?(actor: ActorRef): Promise<ActorRef | null>;
  /** Upstream `checkAuth` (chat/auth.context.ts): fills request context from the MCP / copilot auth layer. Called first on every run. */
  checkAuth?(inputData: unknown, context: unknown): void;
  /**
   * Hard ceiling in USD for ONE paid call, whatever a person authorized and whatever the plan quotes. Default `DEFAULT_MAX_SPEND_USD_PER_CALL`.
   * A quote above it, or an authorization larger than it, is refused.
   */
  maxSpendUsdPerCall?: number;
  now?: () => number;
  /** Receives one record per tool call (tool, class, outcome). No arguments, no content. */
  audit?(entry: AuditEntry): void;
}

export interface AuditEntry {
  tool: string;
  sideEffect: string;
  outcome: 'ok' | 'refused' | 'approval_required' | 'spend_authorization_required' | 'error';
  code?: string;
  orgId?: string;
  userId?: string;
}
