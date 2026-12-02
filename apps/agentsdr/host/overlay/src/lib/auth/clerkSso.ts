import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { randomBytes } from "node:crypto";
import * as z from "zod";
import { db } from "@/lib/db";
import { slugify } from "./slug";
import { consumeTokenId, verifySsoToken, type SsoClaims } from "./ssoToken";
import { accounts, members, organizations, users } from "./schema";

/**
 * Sign-in through SmartVideo only. Host layer, not upstream (see host/README.md).
 *
 * GET /api/auth/sso/exchange?token=…  verifies the token SmartVideo signed (ssoToken.ts), finds or creates the user and their
 * private workspace, starts an ordinary Better Auth session and redirects into the app. Email + password, sign-up, password
 * reset, Google and first-run setup are all switched off (host/apply.mjs), so this is the only way in.
 */
const PROVIDER = "clerk";
const DENIED = "/sign-in?sso=denied";

class SsoConflictError extends Error {}

/** Emails of the people who run this instance; they are also owners of the operator organization. */
function operatorEmails(): string[] {
  return (process.env.SMARTAGENTSDR_OPERATOR_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

async function operatorOrganizationId(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]): Promise<string | null> {
  const [flagged] = await tx
    .select({ id: organizations.id })
    .from(organizations)
    .where(sql`${organizations.metadata}::jsonb ->> 'initial' = 'true'`)
    .limit(1);
  return flagged?.id ?? null;
}

/** The user for this Clerk account (created on first use) and, for a customer, their own workspace. Returns the user id. */
export async function ensureWorkspaceUser(claims: SsoClaims): Promise<string> {
  return db.transaction(async (tx) => {
    // Two first loads at once must not create two users or two workspaces.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`sso:${claims.sub}`}))`);

    const [linked] = await tx
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(and(eq(accounts.providerId, PROVIDER), eq(accounts.accountId, claims.sub)))
      .limit(1);
    let userId = linked?.userId;

    if (!userId) {
      const [sameEmail] = await tx.select({ id: users.id }).from(users).where(eq(users.email, claims.email)).limit(1);
      if (sameEmail) {
        // That address already belongs to someone: only a Clerk account that is not yet linked to anyone else may take it over.
        const [otherLink] = await tx
          .select({ id: accounts.id })
          .from(accounts)
          .where(and(eq(accounts.providerId, PROVIDER), eq(accounts.userId, sameEmail.id)))
          .limit(1);
        if (otherLink) throw new SsoConflictError("email already linked to a different SmartVideo account");
        userId = sameEmail.id;
        await tx.update(users).set({ emailVerified: true }).where(eq(users.id, userId));
      } else {
        const [created] = await tx
          .insert(users)
          .values({ name: claims.name || claims.email, email: claims.email, emailVerified: true })
          .returning({ id: users.id });
        userId = created.id;
      }
      await tx.insert(accounts).values({ userId, providerId: PROVIDER, accountId: claims.sub });
    }

    const [existing] = await tx.select({ id: members.id }).from(members).where(eq(members.userId, userId)).limit(1);
    if (!existing) {
      const display = claims.name || claims.email.split("@")[0];
      const [org] = await tx
        .insert(organizations)
        .values({
          name: `${display}'s workspace`,
          slug: `${slugify(display) || "workspace"}-${randomBytes(3).toString("hex")}`,
          metadata: JSON.stringify({ source: "smartvideo" }),
        })
        .returning({ id: organizations.id });
      await tx.insert(members).values({ organizationId: org.id, userId, role: "owner" });
    }

    if (operatorEmails().includes(claims.email)) {
      const operatorOrg = await operatorOrganizationId(tx);
      if (operatorOrg) {
        const [already] = await tx
          .select({ id: members.id })
          .from(members)
          .where(and(eq(members.userId, userId), eq(members.organizationId, operatorOrg)))
          .limit(1);
        if (!already) await tx.insert(members).values({ organizationId: operatorOrg, userId, role: "owner" });
      }
    }
    return userId;
  });
}

/**
 * Only SmartVideo's own page may start a sign-in: the browser must be loading this URL as an iframe from the same site.
 * Without this, a link in an email or on another site could sign a visitor in to someone else's workspace.
 */
function startedByEmbeddingSite(headers: Headers | undefined): boolean {
  const site = headers?.get("sec-fetch-site");
  return headers?.get("sec-fetch-dest") === "iframe" && (site === "same-site" || site === "same-origin");
}

export const clerkSso = () => ({
  id: "clerk-sso",
  endpoints: {
    ssoExchange: createAuthEndpoint(
      "/sso/exchange",
      { method: "GET", query: z.object({ token: z.string().min(20).max(4096) }) },
      async (ctx) => {
        const deny = (reason: string): never => {
          console.warn(`[sso] denied: ${reason}`);
          throw ctx.redirect(DENIED);
        };
        const headers = ctx.request?.headers ?? (ctx.headers as Headers | undefined);
        if (!startedByEmbeddingSite(headers)) deny("not_embedded_same_site");

        const result = verifySsoToken(ctx.query.token, process.env.SMARTAGENTSDR_SSO_SECRET);
        if (!result.ok) return deny(result.reason);
        if (!consumeTokenId(result.claims.jti, result.claims.exp)) return deny("token_replayed");

        let userId: string;
        try {
          userId = await ensureWorkspaceUser(result.claims);
        } catch (error) {
          if (error instanceof SsoConflictError) return deny("email_conflict");
          console.error("[sso] could not provision the user:", error);
          return deny("provisioning_failed");
        }

        const user = await ctx.context.internalAdapter.findUserById(userId);
        const session = await ctx.context.internalAdapter.createSession(userId);
        if (!user || !session) return deny("session_failed");
        await setSessionCookie(ctx, { session, user });
        throw ctx.redirect("/analytics");
      },
    ),
  },
});
