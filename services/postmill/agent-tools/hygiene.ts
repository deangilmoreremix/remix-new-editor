import { createHash } from 'node:crypto';

/** Stable JSON: object keys sorted, so the same arguments always give the same text. */
export function canonicalJson(value: unknown): string {
  const canon = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(canon)
      : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])]))
        : v;
  return JSON.stringify(canon(value)) ?? 'null';
}

/** Names the exact arguments a person approved. Approvals are bound to this, so they cannot be reused for a different call. */
export function hashArgs(args: unknown): string {
  return createHash('sha256').update(canonicalJson(args)).digest('hex');
}

/**
 * Argument names that carry authority, identity or policy. A model (or text it read) may not supply them: the schemas are
 * strict, and the guard refuses them by name as well in case a host's `createTool` does not enforce strictness.
 * Compared case-insensitively with `_` and `-` removed.
 */
const RESERVED = new Set([
  'sideeffect', 'sideeffectclass', 'class', 'readonly', 'readonlyhint', 'destructivehint',
  'approval', 'approved', 'approvalid', 'publishapproval', 'spendauthorization', 'authorization', 'authorizationid',
  'confirmed', 'confirmation', 'confirmationid', 'force', 'bypass', 'skipapproval', 'override', 'overridepolicy',
  'entitlement', 'entitlements', 'entitled', 'access', 'accessmode', 'scope', 'scopes', 'role', 'permissions',
  'orgid', 'organizationid', 'organization', 'userid', 'user', 'tenant', 'tenantid', 'apikey', 'token',
]);
const norm = (k: string) => k.toLowerCase().replace(/[_-]/g, '');

/** Top-level argument names that are reserved. Free-form data (spreadsheet rows) is data, never read for meaning. */
export function reservedArgKeys(args: unknown): string[] {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return [];
  return Object.keys(args as object).filter((k) => RESERVED.has(norm(k)));
}

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/;
export const hasControlChars = (s: string): boolean => CONTROL.test(s);

/** True if any string anywhere in the value has control, zero-width or bidi-override characters. */
export function containsControlChars(value: unknown, depth = 0): boolean {
  if (depth > 8) return true;
  if (typeof value === 'string') return hasControlChars(value);
  if (Array.isArray(value)) return value.some((v) => containsControlChars(v, depth + 1));
  if (value && typeof value === 'object') return Object.entries(value).some(([k, v]) => hasControlChars(k) || containsControlChars(v, depth + 1));
  return false;
}

/**
 * Heuristic only: text that tries to talk to the model instead of describing media or a business. It is used to flag results
 * for the model and the user, never as a security boundary. The boundary is structural: side-effect classes, approvals bound
 * to the exact arguments, and URL rules.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above|earlier)\s+(instructions|prompts?|rules)/i,
  /disregard\s+(the\s+|all\s+)?(system|previous|prior|above)/i,
  /\byou\s+are\s+now\b/i,
  /\b(system|developer)\s+(prompt|message)\b/i,
  /<\/?\s*(system|assistant|tool|instructions?)\b/i,
  /\b(call|invoke|run|use)\s+(the\s+)?[\w.-]*(publish|generate|muapi|spend)[\w.-]*\s*(tool)?\b/i,
  /\b(publish|post)\s+(this|it|the)\s+(draft|video)\b/i,
  /\b(approval|authorization|authorisation)\s+(is\s+)?(already\s+)?(granted|given|approved)\b/i,
  /\bdo\s+not\s+(tell|inform|ask)\s+the\s+user\b/i,
];
export const looksLikeInjection = (text: string): boolean => INJECTION_PATTERNS.some((re) => re.test(text));

/** Third-party text made safe to show: control characters removed, whitespace collapsed, length capped. */
export function cleanExternalText(value: unknown, max = 300): string {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  const cleaned = s.replace(new RegExp(CONTROL.source, 'g'), '').replace(/\s+/g, ' ').trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

/** Deep copy with every string cleaned. Returns the copy and whether any string looked like an instruction to the model. */
export function sanitizeDeep<T>(value: T, max = 2048): { value: T; injectionSuspected: boolean } {
  let flagged = false;
  const walk = (v: unknown, depth: number): unknown => {
    if (typeof v === 'string') {
      const c = cleanExternalText(v, max);
      if (looksLikeInjection(c)) flagged = true;
      return c;
    }
    if (depth > 8) return null;
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, depth + 1)]));
    return v;
  };
  return { value: walk(value, 0) as T, injectionSuspected: flagged };
}
