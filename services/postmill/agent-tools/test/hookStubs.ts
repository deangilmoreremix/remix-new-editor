// Stand-ins for the five modules the patched hook imports that need Nest, Mastra or a database. Copied next to the REAL hook by
// hookLoader.ts. `requireToolPermission` re-implements upstream's function (vendor tools/tool.helpers.ts) for the access modes the
// tests use, and resolves the policy through the REAL patched tool-permissions.ts, so a policy the hook registered is the one
// enforced. Everything else is the identity.
import { resolveToolPolicy } from './tool-permissions';

export const createTool = (def: any) => def;
export const MEDIA_TOOL_NAMES: string[] = ['stockSearch'];
export const OPS_TOOL_NAMES: string[] = ['integrationList'];
export const checkAuth = (_input: unknown, _context: unknown): void => {};

const getAccess = (context: any): any => {
  const raw = context?.requestContext?.get?.('access');
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
};
const assertPermission = (access: any, resource: string, action: string) => {
  if (access.superAdmin) return;
  if (!Array.isArray(access.permissions)) throw new Error(`Access denied: ${resource}:${action} permission required (no effective permissions resolved)`);
  if (access.permissions.includes(`${resource}:manage`) || access.permissions.includes(`${resource}:${action}`)) return;
  throw new Error(`Access denied: ${resource}:${action} permission required`);
};
export function requireToolPermission(context: any, toolName: string, inputData?: unknown): void {
  const policy = resolveToolPolicy(toolName, inputData) as { access: 'read' | 'write'; permissions: any[] } | null;
  if (!policy) throw new Error(`Access denied: no permission policy registered for tool '${toolName}'`);
  const access = getAccess(context);
  if (!access) throw new Error(`${policy.access === 'read' ? 'Read' : 'Write'} access denied: no access context`);
  if (access.mode === 'user' || access.mode === 'comms') {
    for (const req of policy.permissions) {
      if ('anyOf' in req) {
        const ok = req.anyOf.some((a: any) => { try { assertPermission(access, a.resource, a.action); return true; } catch { return false; } });
        if (!ok) throw new Error('Access denied: no matching permission');
      } else assertPermission(access, req.resource, req.action);
    }
    return;
  }
  if (policy.access === 'read') {
    if (access.mode === 'headless') return;
    if (access.mode === 'mcp' && access.scopes?.includes('mcp:read')) return;
    throw new Error('Read access denied');
  }
  if (access.mode === 'mcp' && access.scopes?.includes('mcp:posts:write')) return;
  throw new Error('Write access denied');
}
