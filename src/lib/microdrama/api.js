// Browser side of /api/microdrama (netlify/functions/microdrama.js).
import { apiKeyManager } from '../apiKeyManager.js';

const STORE_KEY = 'microdrama_jobs_v1';

export const loadJobs = () => { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch { return []; } };
export const saveJobs = (jobs) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(jobs)); } catch { /* quota or private mode */ } };

async function request(query, method, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = await window.Clerk?.session?.getToken?.();
  if (token) headers.Authorization = `Bearer ${token}`;
  const key = apiKeyManager.getMuapiKey();
  if (key && key !== 'dev') headers['X-MuAPI-Key'] = key;
  const res = await fetch(`/api/microdrama${query}`, body ? { method, headers, body: JSON.stringify(body) } : { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(typeof data.error === 'string' ? data.error : 'Request failed'), { status: res.status });
  return data;
}

// One-click jobs.
export const call = ({ job, body } = {}) => request(job ? `?job=${encodeURIComponent(job)}` : '', 'POST', body);

// Step-by-step projects.
const at = (id, op) => `?project=${encodeURIComponent(id)}${op ? `&op=${op}` : ''}`;
export const projects = {
  list: () => request(at('list')),
  get: (id) => request(at(id)),
  create: (settings) => request(at('new'), 'POST', { settings }),
  patch: (id, changes) => request(at(id), 'PATCH', changes),
  action: (id, payload) => request(at(id, 'actions'), 'POST', payload),
  estimate: (id, payload) => request(at(id, 'estimate'), 'POST', payload),
};
