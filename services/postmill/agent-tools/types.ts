/**
 * Shared types for the SmartVideo agent tools (services/postmill/agent-tools).
 *
 * This folder is IDENTICAL in remix-new-editor and OpenHiggsBolt, so it imports nothing from either host app and nothing from
 * its sibling services. Everything it needs from the host arrives through the ports in `ports.ts`.
 */
import type { z } from 'zod';

/** What a tool can do to the world. The class is fixed in the tool's own definition and can never be raised by arguments. */
export const SIDE_EFFECT_CLASSES = ['read', 'write', 'paid', 'publish'] as const;
export type SideEffectClass = (typeof SIDE_EFFECT_CLASSES)[number];

/**
 * Proof that a person agreed to ONE specific paid generation plan. A structural copy of `SpendAuthorization` in
 * services/postmill/muapi/src/spend.ts (a test checks the two stay compatible wherever that module is present), so the document
 * the host's approval UI mints is the one MuAPI's adapter validates again before any paid call.
 *
 * It reaches a run only through trusted request context (the host puts it there after the person confirmed), never through tool
 * arguments. The tool also requires `approvedBy` to be the acting user and `planHash` to be the plan for this exact call.
 */
export interface SpendAuthorization {
  maxSpendUsd: number;
  maxJobs: number;
  approvedBy: string;
  approvedAt: string;
  expiresAt: string;
  planHash: string;
  acceptUnpriced?: boolean;
}

/**
 * Proof that a person pressed "Publish Now" for ONE specific post. Structural copy of `PublishApproval` in
 * services/postmill/muapi/src/publish/types.ts. `contentHash` covers the exact media, copy and destinations; `signature` is the
 * host's signature, which agent tools need (MuAPI's publish service verifies it again and refuses agent triggers without it).
 */
export interface PublishApproval {
  postId: string;
  platforms: string[];
  contentHash: string;
  approvedBy: string;
  approvedAt: string;
  expiresAt: string;
  action: 'publish_now';
  signature?: string;
}

/** Where durable, single-use approval state lives. The host implements it; `createInMemoryApprovalStore` is for tests and dev. */
export interface ApprovalStore {
  /**
   * Atomically mark this approval used. True only when the host issued exactly this document, it has not been used, and it has
   * not expired. Anything else is false; never throws for "unknown" or "used".
   */
  consume(kind: 'spend' | 'publish', doc: SpendAuthorization | PublishApproval): Promise<boolean>;
}

/** The acting user, read from trusted request context (not from tool arguments). */
export interface Actor {
  orgId: string;
  userId: string;
  accessMode: string;
  scopes: string[];
}

/** Request-context reader in the shape Mastra gives tools (`context.requestContext`). */
export interface RequestContextLike {
  get(key: string): string | undefined;
  set?(key: string, value: string): void;
}

/** Trusted request-context keys. Upstream keys first, then ours. */
export const CTX = {
  organization: 'organization',
  user: 'user',
  access: 'access',
  spendAuthorization: 'spendAuthorization',
  publishApproval: 'publishApproval',
  /** Set to 'true' by the guard once third-party content reached the model in this run. */
  untrustedSeen: 'smartvideo.untrustedContentSeen',
} as const;

/** A tool in the shape `@mastra/core/tools` `createTool` returns (the parts the registry and tests rely on). */
export interface SmartVideoTool {
  id: string;
  description: string;
  inputSchema: z.ZodTypeAny;
  outputSchema: z.ZodTypeAny;
  mcp?: { annotations: Record<string, unknown> };
  execute: (inputData: any, context: any) => Promise<any>;
}

/** Upstream `AgentToolInterface` (libraries/nestjs-libraries/src/chat/agent.tool.interface.ts): `name` + `run()`. */
export interface AgentToolInterface {
  name: string;
  run(): SmartVideoTool;
}

/** Signature of `createTool` from `@mastra/core/tools`, so the real one can be injected in the host. */
export type CreateToolFn = (definition: Omit<SmartVideoTool, never>) => SmartVideoTool;
