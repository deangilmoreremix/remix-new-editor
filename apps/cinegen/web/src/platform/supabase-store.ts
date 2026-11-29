// CineGen project storage on Supabase, for running without the CineGen server.
//
// Mirrors ProjectStore in web/server/index.mjs (project documents, the
// project index, assets, the Elements library) and its upload endpoint, but
// keeps everything in the tables and bucket created by
// supabase/migrations/20261129120000_create_cinegen_storage.sql. Row-level
// security scopes every row and file to the signed-in user.

export const PROJECTS_TABLE = 'cinegen_projects';
export const LIBRARY_TABLE = 'cinegen_elements_libraries';
export const MEDIA_BUCKET = 'cinegen-media';

const SAFE_ID = /^[A-Za-z0-9_-]{1,128}$/;
const PROJECT_SUMMARY_COLUMNS = 'id,name,asset_count,element_count,thumbnail,created_at,updated_at';

const EMPTY_DIRECTOR = {
  sourceText: '',
  clipLengthSec: 20,
  stylePrefix: '',
  aspectRatio: '16:9',
  adapterId: 'topview-auto',
  resolution: '720p',
  generateAudio: true,
  genre: 'auto',
  mode: 'source',
  breakdown: [],
  breakdownApproved: false,
  scenes: [],
  clips: [],
  jobStatus: null,
};

type Json = Record<string, unknown>;
type ProjectState = Json & {
  project: Json & { id: string; name: string; created_at?: string; updated_at?: string };
  assets?: Json[];
  elements?: Json[];
  workflow?: Json;
};

interface QueryResult<T> { data: T | null; error: { message: string; code?: string } | null }

/** The slice of the supabase-js client this store uses (lets tests pass a fake). */
export interface SupabaseLike {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): { maybeSingle(): PromiseLike<QueryResult<Json>> };
      order(column: string, options: { ascending: boolean }): PromiseLike<QueryResult<Json[]>>;
    };
    insert(row: Json): PromiseLike<QueryResult<unknown>>;
    update(row: Json): { eq(column: string, value: string): PromiseLike<QueryResult<unknown>> };
    upsert(row: Json): PromiseLike<QueryResult<unknown>>;
    delete(): { eq(column: string, value: string): PromiseLike<QueryResult<unknown>> };
  };
  storage: {
    from(bucket: string): {
      upload(path: string, body: Blob, options: { contentType?: string; upsert?: boolean }): PromiseLike<QueryResult<unknown>>;
      getPublicUrl(path: string): { data: { publicUrl: string } };
    };
  };
}

export class StoreError extends Error {
  readonly code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'StoreError';
    this.code = code;
  }
}

function assertId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !SAFE_ID.test(value)) throw new StoreError(`Invalid ${label}.`, 'INVALID_ID');
  return value;
}

function check<T>(result: QueryResult<T>, action: string): T | null {
  if (result.error) throw new StoreError(`${action} failed: ${result.error.message}`, result.error.code || 'STORAGE_ERROR');
  return result.data;
}

function now(): string {
  return new Date().toISOString();
}

function sanitizeFileName(value: string): string {
  const base = String(value || 'upload.bin').split(/[\\/]/).pop()!.normalize('NFKC');
  const safe = base.replace(/[^A-Za-z0-9._() -]+/g, '_').replace(/^\.+/, '').slice(0, 180);
  return safe || 'upload.bin';
}

export function createDefaultProjectState(name: string): ProjectState {
  const id = crypto.randomUUID();
  const created = now();
  const timelineId = crypto.randomUUID();
  const spaceId = crypto.randomUUID();
  const track = (name: string, kind: string, color: string, sortOrder: number) => ({
    id: crypto.randomUUID(),
    timeline_id: timelineId,
    name,
    kind,
    color,
    muted: 0,
    solo: 0,
    locked: 0,
    visible: 1,
    volume: 1,
    sort_order: sortOrder,
  });
  return {
    project: {
      id,
      name,
      created_at: created,
      updated_at: created,
      resolution_width: 1920,
      resolution_height: 1080,
      frame_rate: 24,
    },
    assets: [],
    mediaFolders: [],
    sets: [],
    timelines: [{
      id: timelineId,
      project_id: id,
      name: 'Timeline 1',
      duration: 0,
      created_at: created,
      markers: '[]',
      tracks: [track('Video 1', 'video', '#4A90D9', 0), track('Audio 1', 'audio', '#7ED321', 1)],
      clips: [],
      transitions: [],
    }],
    activeTimelineId: timelineId,
    workflow: {
      nodes: [],
      edges: [],
      spaces: [{ id: spaceId, name: 'Space 1', createdAt: created, nodes: [], edges: [] }],
      activeSpaceId: spaceId,
      openSpaceIds: [spaceId],
      director: EMPTY_DIRECTOR,
    },
    elements: [],
    exports: [],
    director: EMPTY_DIRECTOR,
  };
}

/** The project shape `project.*` returns (the server's createLegacySnapshot). */
export function toLegacySnapshot(state: ProjectState) {
  const workflow = (state.workflow ?? {}) as Json;
  return {
    project: {
      id: state.project.id,
      name: state.project.name,
      createdAt: state.project.created_at,
      updatedAt: state.project.updated_at,
    },
    workflow: state.workflow,
    spaces: workflow.spaces ?? [],
    activeSpaceId: workflow.activeSpaceId ?? '',
    openSpaceIds: workflow.openSpaceIds ?? [],
    assets: state.assets,
    mediaFolders: state.mediaFolders,
    timelines: state.timelines,
    activeTimelineId: state.activeTimelineId,
    exports: state.exports,
    elements: state.elements,
    director: state.director ?? workflow.director ?? EMPTY_DIRECTOR,
    sets: state.sets ?? workflow.sets ?? [],
  };
}

function summaryColumns(state: ProjectState) {
  const assets = Array.isArray(state.assets) ? state.assets : [];
  const elements = Array.isArray(state.elements) ? state.elements : [];
  const thumbnail = assets.find((asset) => typeof asset?.thumbnail_url === 'string')?.thumbnail_url ?? null;
  return { asset_count: assets.length, element_count: elements.length, thumbnail };
}

export function createSupabaseStore(client: SupabaseLike, options: { getUserId: () => string | null }) {
  const projects = () => client.from(PROJECTS_TABLE);

  const requireUser = () => {
    const userId = options.getUserId();
    if (!userId) throw new StoreError('Sign in to use CineGen.', 'UNAUTHENTICATED');
    return userId;
  };

  const list = async () => {
    const rows = check(await projects().select(PROJECT_SUMMARY_COLUMNS).order('updated_at', { ascending: false }), 'Listing projects') ?? [];
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      assetCount: row.asset_count ?? 0,
      elementCount: row.element_count ?? 0,
      thumbnail: row.thumbnail ?? null,
      useSqlite: true,
    }));
  };

  const create = async (name: unknown): Promise<ProjectState> => {
    requireUser();
    const normalized = typeof name === 'string' ? name.trim() : '';
    if (!normalized || normalized.length > 100) {
      throw new StoreError('Project name must be 1-100 characters.', 'INVALID_PROJECT_NAME');
    }
    const state = createDefaultProjectState(normalized);
    check(await projects().insert({
      id: state.project.id,
      name: normalized,
      state,
      ...summaryColumns(state),
      created_at: state.project.created_at,
      updated_at: state.project.updated_at,
    }), 'Creating the project');
    return state;
  };

  const load = async (id: unknown): Promise<ProjectState> => {
    const projectId = assertId(id, 'project id');
    const row = check(await projects().select('state').eq('id', projectId).maybeSingle(), 'Loading the project');
    if (!row?.state) throw new StoreError(`Project not found: ${projectId}`, 'PROJECT_NOT_FOUND');
    return row.state as ProjectState;
  };

  const save = async (id: unknown, state: unknown): Promise<ProjectState> => {
    const projectId = assertId(id, 'project id');
    if (!state || typeof state !== 'object' || Array.isArray(state)) {
      throw new StoreError('Project state must be an object.', 'INVALID_PROJECT_STATE');
    }
    const incoming = state as ProjectState;
    const previous = await load(projectId);
    const updated = now();
    const next: ProjectState = {
      ...incoming,
      project: {
        ...previous.project,
        ...(incoming.project ?? {}),
        id: projectId,
        created_at: incoming.project?.created_at || previous.project.created_at,
        updated_at: updated,
      },
      assets: Array.isArray(incoming.assets) ? incoming.assets : previous.assets,
      mediaFolders: Array.isArray(incoming.mediaFolders) ? incoming.mediaFolders : previous.mediaFolders,
      timelines: Array.isArray(incoming.timelines) ? incoming.timelines : previous.timelines,
      workflow: incoming.workflow && typeof incoming.workflow === 'object' ? incoming.workflow : previous.workflow,
      elements: Array.isArray(incoming.elements) ? incoming.elements : previous.elements,
      exports: Array.isArray(incoming.exports) ? incoming.exports : previous.exports,
      director: incoming.director !== undefined ? incoming.director : previous.director,
    };
    check(await projects().update({
      name: next.project.name,
      state: next,
      ...summaryColumns(next),
      updated_at: updated,
    }).eq('id', projectId), 'Saving the project');
    return next;
  };

  const remove = async (id: unknown) => {
    const projectId = assertId(id, 'project id');
    check(await projects().delete().eq('id', projectId), 'Deleting the project');
  };

  const insertAsset = async (asset: Json) => {
    const projectId = assertId(asset?.project_id, 'asset project id');
    const state = await load(projectId);
    const assets = Array.isArray(state.assets) ? state.assets : [];
    const nextAsset = { ...asset, id: (asset.id as string) || crypto.randomUUID(), project_id: projectId };
    await save(projectId, { ...state, assets: [nextAsset, ...assets.filter((entry) => entry.id !== nextAsset.id)] });
    return nextAsset;
  };

  const updateAsset = async (projectIdValue: unknown, idValue: unknown, partial: Json) => {
    const projectId = assertId(projectIdValue, 'project id');
    const id = assertId(idValue, 'asset id');
    const state = await load(projectId);
    let found = false;
    const assets = (state.assets ?? []).map((asset) => {
      if (asset.id !== id) return asset;
      found = true;
      return { ...asset, ...(partial ?? {}), id, project_id: projectId };
    });
    if (!found) throw new StoreError(`Asset not found: ${id}`, 'ASSET_NOT_FOUND');
    await save(projectId, { ...state, assets });
  };

  const deleteAsset = async (projectIdValue: unknown, idValue: unknown) => {
    const projectId = assertId(projectIdValue, 'project id');
    const id = assertId(idValue, 'asset id');
    const state = await load(projectId);
    await save(projectId, { ...state, assets: (state.assets ?? []).filter((asset) => asset.id !== id) });
  };

  const readLibrary = async () => {
    const userId = requireUser();
    const row = check(await client.from(LIBRARY_TABLE).select('library').eq('owner_id', userId).maybeSingle(), 'Loading the Elements library');
    return (row?.library as Json | undefined) ?? null;
  };

  const writeLibrary = async (library: Json) => {
    const userId = requireUser();
    check(await client.from(LIBRARY_TABLE).upsert({ owner_id: userId, library, updated_at: now() }), 'Saving the Elements library');
    return library;
  };

  const saveElementsLibrary = async (library: Json) => {
    const next = {
      version: 1,
      folders: Array.isArray(library?.folders) ? library.folders : [],
      elements: Array.isArray(library?.elements) ? library.elements : [],
    };
    return writeLibrary(next);
  };

  const loadElementsLibrary = async (opts: { projectId?: string; projectName?: string } = {}) => {
    const existing = await readLibrary();
    let library: { version: number; folders: Json[]; elements: Json[] };
    if (existing) {
      library = {
        version: 1,
        folders: Array.isArray(existing.folders) ? existing.folders as Json[] : [],
        elements: Array.isArray(existing.elements) ? existing.elements as Json[] : [],
      };
    } else {
      // First load: gather elements already saved in this user's projects,
      // one folder per project (as the server does).
      const folders: Json[] = [];
      const byId = new Map<string, Json>();
      for (const project of await list()) {
        let incoming: Json[] = [];
        try {
          const state = await load(project.id);
          incoming = Array.isArray(state.elements) ? state.elements : [];
        } catch {
          incoming = [];
        }
        if (incoming.length === 0) continue;
        const folder = { id: crypto.randomUUID(), name: project.name || 'Untitled project', createdAt: now(), sourceProjectId: project.id };
        folders.push(folder);
        for (const element of incoming) {
          const elementId = element?.id as string | undefined;
          if (!elementId || byId.has(elementId)) continue;
          byId.set(elementId, { ...element, folderId: element.folderId || folder.id });
        }
      }
      library = { version: 1, folders, elements: [...byId.values()] };
      await writeLibrary(library);
    }

    if (opts.projectId && opts.projectName) {
      const name = String(opts.projectName).trim() || 'Untitled project';
      const existingFolder = library.folders.find((folder) => folder.sourceProjectId === opts.projectId);
      if (!existingFolder) {
        library = { ...library, folders: [...library.folders, { id: crypto.randomUUID(), name, createdAt: now(), sourceProjectId: opts.projectId }] };
        await writeLibrary(library);
      } else if (existingFolder.name !== name) {
        library = { ...library, folders: library.folders.map((folder) => (folder.id === existingFolder.id ? { ...folder, name } : folder)) };
        await writeLibrary(library);
      }
    }
    return library;
  };

  const uploadFile = async (file: Blob, options: { name: string; type?: string }) => {
    const userId = requireUser();
    const name = sanitizeFileName(options.name);
    const type = options.type || file.type || 'application/octet-stream';
    const objectPath = `${userId}/uploads/${crypto.randomUUID()}/${name}`;
    const bucket = client.storage.from(MEDIA_BUCKET);
    check(await bucket.upload(objectPath, file, { contentType: type, upsert: false }), 'Uploading the file');
    const url = bucket.getPublicUrl(objectPath).data.publicUrl;
    return { url, path: url, token: url, name, type };
  };

  return {
    uploadFile,
    project: {
      list,
      create: async (name: string) => toLegacySnapshot(await create(name)),
      load: async (id: string) => toLegacySnapshot(await load(id)),
      save: async (id: string, updates: Partial<ProjectState>) => {
        const current = await load(id);
        const next = await save(id, {
          ...current,
          ...updates,
          project: { ...current.project, ...(updates?.project ?? {}) },
        });
        return toLegacySnapshot(next);
      },
      delete: remove,
    },
    db: {
      createProject: create,
      loadProject: load,
      saveProject: async (id: string, state: unknown) => { await save(id, state); },
      deleteProject: remove,
      closeProject: async () => {},
      updateProject: async (id: string, data: Json) => {
        const state = await load(id);
        await save(id, { ...state, project: { ...state.project, ...(data ?? {}) } });
      },
      insertAsset,
      updateAsset,
      deleteAsset,
    },
    elements: {
      loadLibrary: (opts?: { projectId?: string; projectName?: string }) => loadElementsLibrary(opts ?? {}),
      saveLibrary: saveElementsLibrary,
    },
    pm: {
      openProject: async () => ({ ok: true }),
      open: async () => ({ ok: true }),
    },
  };
}

export type SupabaseStore = ReturnType<typeof createSupabaseStore>;
