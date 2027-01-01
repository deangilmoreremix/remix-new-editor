/**
 * The Postmill-side writers for agent spend requests and generation jobs, over the shared database with the runtime role
 * (`postmill_runtime`, DML on the `postmill` schema). A narrow `SqlClient` is injected (node-postgres `Pool.query` fits) so this file
 * has no dependency of its own. Every statement is parameterised and schema-qualified. This side can only PROPOSE and QUEUE: an
 * approval is a signed row in the host's own table that this role cannot reach, and the browser re-checks it before anything runs.
 */
import type { AgentJob, AgentJobWriter, AgentSpendRequestWriter } from '../../host-core/src/agentSpend'

export interface SqlClient {
  query(text: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>
}

export function createPgAgentWriters(sql: SqlClient): { requests: AgentSpendRequestWriter; jobs: AgentJobWriter } {
  const requests: AgentSpendRequestWriter = {
    async put(r) {
      await sql.query(
        `INSERT INTO postmill.agent_spend_request (user_id, plan_hash, request, summary, quoted_usd, status, created_at, expires_at)
         VALUES ($1, $2, $3::jsonb, $4, $5, 'pending', $6, $7)
         ON CONFLICT (user_id, plan_hash) DO UPDATE SET request = EXCLUDED.request, summary = EXCLUDED.summary, quoted_usd = EXCLUDED.quoted_usd,
           status = 'pending', created_at = EXCLUDED.created_at, expires_at = EXCLUDED.expires_at
         WHERE NOT (postmill.agent_spend_request.status = 'approved' AND postmill.agent_spend_request.expires_at > now())`,
        [r.userId, r.planHash, JSON.stringify(r.request), r.summary, r.quotedUsd, r.createdAt, r.expiresAt],
      )
    },
    async findApproved(userId, planHash, nowIso) {
      const res = await sql.query(
        `SELECT "authorization" FROM postmill.agent_spend_request WHERE user_id = $1 AND plan_hash = $2 AND status = 'approved' AND "authorization" IS NOT NULL AND ("authorization"->>'expiresAt')::timestamptz > $3::timestamptz LIMIT 1`,
        [userId, planHash, nowIso],
      )
      return res.rows[0]?.authorization ?? null
    },
    async consume(userId, planHash, authorization, nowIso) {
      const res = await sql.query(
        `UPDATE postmill.agent_spend_request SET status = 'consumed' WHERE user_id = $1 AND plan_hash = $2 AND status = 'approved' AND "authorization" = $3::jsonb AND ("authorization"->>'expiresAt')::timestamptz > $4::timestamptz RETURNING plan_hash`,
        [userId, planHash, JSON.stringify(authorization), nowIso],
      )
      return res.rows.length === 1
    },
  }
  const toJob = (r: any): AgentJob => ({
    jobId: r.job_id, userId: r.user_id, planHash: r.plan_hash, authHash: r.auth_hash, request: r.request, authorization: r.authorization, status: r.status,
    outputUrls: Array.isArray(r.output_urls) ? r.output_urls : [], error: r.error ?? null, estimatedUsd: r.estimated_usd === null || r.estimated_usd === undefined ? null : Number(r.estimated_usd),
    createdAt: new Date(r.created_at).toISOString(), updatedAt: new Date(r.updated_at).toISOString(),
  })
  const jobs: AgentJobWriter = {
    async enqueue(j) {
      const res = await sql.query(
        `INSERT INTO postmill.agent_generation_job (job_id, user_id, plan_hash, auth_hash, request, "authorization", status, output_urls, estimated_usd, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, 'queued', '[]'::jsonb, $7, $8, $9)
         ON CONFLICT DO NOTHING RETURNING job_id`,
        [j.jobId, j.userId, j.planHash, j.authHash, JSON.stringify(j.request), JSON.stringify(j.authorization), j.estimatedUsd, j.createdAt, j.updatedAt],
      )
      return res.rows.length === 1
    },
    async get(userId, jobId) {
      const res = await sql.query(`SELECT * FROM postmill.agent_generation_job WHERE user_id = $1 AND job_id = $2 LIMIT 1`, [userId, jobId])
      return res.rows[0] ? toJob(res.rows[0]) : null
    },
  }
  return { requests, jobs }
}
