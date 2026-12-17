import type { AnySpec } from '../permissions';
import { businessProfileGet, businessProfileList, bulkCampaignStatus } from './profiles';
import { openverseSearch, pexelsSearch, pixabaySearch } from './stock';
import { createBulkProjects, prepareRenderBatch } from './bulk';
import { requestMuapiGeneration } from './muapi';
import { createCalendarPlanEntry, createCampaign, createPostmillDraft, getPostmillDraft } from './postmill';
import { publishDraft } from './publish';

/** Every SmartVideo tool definition. A tool exists for the agent only if it is listed here and built through `buildGuardedTool`. */
export const ALL_SPECS: readonly AnySpec[] = Object.freeze([
  businessProfileList, businessProfileGet, bulkCampaignStatus,
  openverseSearch, pexelsSearch, pixabaySearch,
  createBulkProjects, prepareRenderBatch,
  requestMuapiGeneration,
  createPostmillDraft, getPostmillDraft, createCampaign, createCalendarPlanEntry,
  publishDraft,
]);
