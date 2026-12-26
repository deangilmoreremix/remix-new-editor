import type { AnySpec } from '../permissions';
import { businessProfileGet, businessProfileList, bulkCampaignStatus } from './profiles';
import { openverseSearch, pexelsSearch, pixabaySearch } from './stock';
import { createBulkProjects, prepareRenderBatch } from './bulk';
import { getMuapiJobStatus, listMuapiAccounts, requestMuapiGeneration } from './muapi';
import { planBulkGeneration } from './generation';
import { discoverBusinesses } from './discovery';
import { listMediaLibrary, listOutreachCampaigns, listVideoPages } from './library';
import { createProjectsFromProfiles } from './profileProjects';
import { createCalendarPlanEntry, createCampaign, createPostmillDraft, getPostmillDraft } from './postmill';

/** Every SmartVideo tool definition. A tool exists for the agent only if it is listed here and built through `buildGuardedTool`. */
export const ALL_SPECS: readonly AnySpec[] = Object.freeze([
  businessProfileList, businessProfileGet, bulkCampaignStatus, discoverBusinesses, createProjectsFromProfiles,
  listMediaLibrary, listVideoPages, listOutreachCampaigns,
  openverseSearch, pexelsSearch, pixabaySearch,
  createBulkProjects, prepareRenderBatch,
  planBulkGeneration,
  requestMuapiGeneration, getMuapiJobStatus, listMuapiAccounts,
  createPostmillDraft, getPostmillDraft, createCampaign, createCalendarPlanEntry,
]);
