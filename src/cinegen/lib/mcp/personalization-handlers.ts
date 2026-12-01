// [remix] Handlers for vendor-mcp/personalization-tools.mjs: thin calls into lib/personalization/service.ts, the same functions the panel uses.
import type { McpHost, McpToolHandler } from './types';
import { McpToolError } from './types';
import * as svc from '@cinegen/lib/personalization/service';
// @ts-expect-error plain JS contact store
import * as contactStore from '../../../lib/contactStore.js';

export function createPersonalizationHandlers(host: McpHost): Record<string, McpToolHandler> {
  const project = (): svc.ProjectLike => {
    const s = host.getState() as unknown as { assets: svc.ProjectLike['assets']; overlays?: svc.ProjectLike['overlays']; timelines: Array<{ id: string }>; activeTimelineId: string };
    return { assets: s.assets, overlays: s.overlays, timeline: s.timelines.find((t) => t.id === s.activeTimelineId) as svc.ProjectLike['timeline'] };
  };
  const contact = (id: unknown) => {
    const p = typeof id === 'string' ? contactStore.getProfile(id) : null;
    if (!p) throw new McpToolError(`No contact with ID "${String(id)}". Call cinegen_personalization_status to see the contacts.`);
    return p as Record<string, unknown> & { id: string };
  };
  return {
    async cinegen_personalization_status() {
      const p = project();
      const keys = svc.projectImageKeys(p);
      const list = svc.contacts();
      const ready = svc.readiness(p);
      const layout = svc.layoutReport(p);
      return {
        contacts: list.map((c) => ({ id: c.id, name: svc.nameOf(c), previewing: c.id === svc.activeProfile()?.id })),
        imageTokensUsed: keys,
        readiness: { status: ready.status, items: ready.items.map((i: { severity: string; message: string; contactId?: string | null; fix?: { type: string } | null }) => ({ severity: i.severity, message: i.message, contactId: i.contactId ?? null, fix: i.fix?.type ?? null })) },
        layout: layout.hasLayers ? { status: layout.report.status, issues: layout.report.issues.map((i: { message: string }) => i.message), readabilityMeasured: layout.measured } : { note: layout.message },
        imagesToPrepare: svc.prepareInfo(p).items.length,
      };
    },
    async cinegen_list_contact_images(args) {
      const c = contact(args.contactId);
      return { contact: svc.nameOf(c), images: svc.imagesOf(c).filter((m) => m.saved).map((m) => ({ id: m.id, role: m.roleLabel, name: m.name, transparent: Boolean(m.transparent), hasOriginal: Boolean(m.hasOriginal) })) };
    },
    async cinegen_set_preview_contact(args) {
      const id = typeof args.contactId === 'string' ? args.contactId : '';
      if (id) contact(id);
      contactStore.selectContact(id || null);
      return { previewing: id || null };
    },
    async cinegen_remove_contact_image_background(args) {
      const c = contact(args.contactId);
      const result = await svc.removeImageBackground(c.id, String(args.imageId ?? ''));
      if (!result.ok) throw new McpToolError(result.error || 'Background removal failed');
      return { ok: true, uploaded: Boolean(result.uploaded), note: result.uploaded ? undefined : 'Kept on this device only: the upload failed.' };
    },
    async cinegen_set_contact_image(args) {
      const c = contact(args.contactId);
      try {
        const imageId = svc.setContactImage(c.id, String(args.kind ?? ''), String(args.url ?? ''), typeof args.name === 'string' ? args.name : undefined);
        return { ok: true, imageId };
      } catch (err) { throw new McpToolError((err as Error).message); }
    },
    async cinegen_prepare_contact_images() {
      const outcome = await svc.prepareAll(project(), () => {});
      if (!outcome) return { prepared: 0, note: 'Nothing to prepare, or a run is already going.' };
      const results = outcome.results as Array<{ ok: boolean; name: string; error?: string }>;
      return { prepared: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).map((r) => ({ name: r.name, error: r.error })), cancelled: outcome.cancelled };
    },
  };
}
