// Browser side of /api/microdrama (netlify/functions/microdrama.js).
import { apiKeyManager } from '../apiKeyManager.js';

const STORE_KEY = 'microdrama_jobs_v1';

export const loadJobs = () => { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch { return []; } };
export const saveJobs = (jobs) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(jobs)); } catch { /* quota or private mode */ } };

export async function call({ job, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = await window.Clerk?.session?.getToken?.();
  if (token) headers.Authorization = `Bearer ${token}`;
  const key = apiKeyManager.getMuapiKey();
  if (key && key !== 'dev') headers['X-MuAPI-Key'] = key;
  const res = await fetch(job ? `/api/microdrama?job=${encodeURIComponent(job)}` : '/api/microdrama', body
    ? { method: 'POST', headers, body: JSON.stringify(body) }
    : { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(typeof data.error === 'string' ? data.error : 'Request failed'), { status: res.status });
  return data;
}
