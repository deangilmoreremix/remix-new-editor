import { describe, expect, it } from 'vitest';
import { createSupabaseStore, LIBRARY_TABLE, MEDIA_BUCKET, PROJECTS_TABLE, type SupabaseLike } from '../src/platform/supabase-store';

type Row = Record<string, unknown>;

// In-memory stand-in for the few supabase-js calls the store makes.
function fakeSupabase() {
  const tables: Record<string, Row[]> = { [PROJECTS_TABLE]: [], [LIBRARY_TABLE]: [] };
  const uploads: Array<{ bucket: string; path: string; type?: string }> = [];
  const ok = <T>(data: T) => Promise.resolve({ data, error: null });
  const client: SupabaseLike = {
    from(table) {
      const rows = tables[table];
      return {
        select: (columns) => ({
          eq: (column, value) => ({
            maybeSingle: () => {
              const row = rows.find((r) => r[column] === value);
              if (!row) return ok(null);
              return ok(Object.fromEntries(columns.split(',').map((c) => [c, structuredClone(row[c])])));
            },
          }),
          order: (column, { ascending }) => ok([...rows].sort((a, b) => (
            String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1)
          )).map((r) => structuredClone(r))),
        }),
        insert: (row) => { rows.push(structuredClone(row)); return ok(null); },
        update: (patch) => ({
          eq: (column, value) => {
            rows.filter((r) => r[column] === value).forEach((r) => Object.assign(r, structuredClone(patch)));
            return ok(null);
          },
        }),
        upsert: (row) => {
          const key = table === LIBRARY_TABLE ? 'owner_id' : 'id';
          const index = rows.findIndex((r) => r[key] === row[key]);
          if (index >= 0) rows[index] = structuredClone(row); else rows.push(structuredClone(row));
          return ok(null);
        },
        delete: () => ({
          eq: (column, value) => {
            tables[table] = rows.filter((r) => r[column] !== value);
            return ok(null);
          },
        }),
      };
    },
    storage: {
      from: (bucket) => ({
        upload: (path, _body, options) => { uploads.push({ bucket, path, type: options.contentType }); return ok(null); },
        getPublicUrl: (path) => ({ data: { publicUrl: `https://sb.example/storage/v1/object/public/${bucket}/${path}` } }),
      }),
    },
  };
  return { client, tables, uploads };
}

function setup(userId: string | null = 'user_1') {
  const fake = fakeSupabase();
  return { ...fake, store: createSupabaseStore(fake.client, { getUserId: () => userId }) };
}

describe('Supabase project store', () => {
  it('creates, lists, loads, saves and deletes projects', async () => {
    const { store, tables } = setup();
    const created = await store.project.create('  My film ');
    expect(created.project.name).toBe('My film');
    expect(created.spaces).toHaveLength(1);
    expect(created.timelines).toHaveLength(1);

    const [listed] = await store.project.list();
    expect(listed).toMatchObject({ id: created.project.id, name: 'My film', assetCount: 0, elementCount: 0 });

    const saved = await store.project.save(created.project.id, { project: { name: 'Renamed' } } as never);
    expect(saved.project.name).toBe('Renamed');
    expect(saved.timelines).toEqual(created.timelines); // untouched fields are kept
    expect(tables[PROJECTS_TABLE][0].name).toBe('Renamed');

    await store.project.delete(created.project.id);
    expect(await store.project.list()).toEqual([]);
    await expect(store.project.load(created.project.id)).rejects.toMatchObject({ code: 'PROJECT_NOT_FOUND' });
  });

  it('rejects bad names, ids and signed-out use', async () => {
    const { store } = setup();
    await expect(store.project.create('')).rejects.toMatchObject({ code: 'INVALID_PROJECT_NAME' });
    await expect(store.project.load('../etc')).rejects.toMatchObject({ code: 'INVALID_ID' });
    await expect(setup(null).store.project.create('x')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('adds, updates and removes assets and keeps the summary columns current', async () => {
    const { store, tables } = setup();
    const { project } = await store.db.createProject('Assets');
    const asset = await store.db.insertAsset({ project_id: project.id, name: 'clip', thumbnail_url: 'https://t/1.jpg' });
    expect(tables[PROJECTS_TABLE][0]).toMatchObject({ asset_count: 1, thumbnail: 'https://t/1.jpg' });

    await store.db.updateAsset(project.id, asset.id as string, { name: 'renamed clip' });
    expect((await store.db.loadProject(project.id)).assets?.[0].name).toBe('renamed clip');
    await expect(store.db.updateAsset(project.id, 'missing', {})).rejects.toMatchObject({ code: 'ASSET_NOT_FOUND' });

    await store.db.deleteAsset(project.id, asset.id as string);
    expect(tables[PROJECTS_TABLE][0].asset_count).toBe(0);
  });

  it('builds the Elements library from existing projects, then keeps one folder per project', async () => {
    const { store } = setup();
    const { project } = await store.db.createProject('Has elements');
    await store.db.saveProject(project.id, { elements: [{ id: 'el1', name: 'Hero' }] });

    const library = await store.elements.loadLibrary({ projectId: project.id, projectName: 'Has elements' });
    expect(library.elements).toHaveLength(1);
    expect(library.folders).toHaveLength(1);
    expect(library.elements[0].folderId).toBe(library.folders[0].id);

    const renamed = await store.elements.loadLibrary({ projectId: project.id, projectName: 'New name' });
    expect(renamed.folders).toHaveLength(1);
    expect(renamed.folders[0].name).toBe('New name');

    const saved = await store.elements.saveLibrary({ folders: [], elements: [] });
    expect(saved).toEqual({ version: 1, folders: [], elements: [] });
  });

  it('uploads into the user folder of the media bucket and returns a public URL', async () => {
    const { store, uploads } = setup('user_1');
    const result = await store.uploadFile(new Blob(['x'], { type: 'video/mp4' }), { name: '../My Clip?.mp4' });
    expect(uploads[0].bucket).toBe(MEDIA_BUCKET);
    expect(uploads[0].path).toMatch(/^user_1\/uploads\/[0-9a-f-]{36}\/My Clip_\.mp4$/);
    expect(result.url).toBe(`https://sb.example/storage/v1/object/public/${MEDIA_BUCKET}/${uploads[0].path}`);
    expect(result).toMatchObject({ path: result.url, name: 'My Clip_.mp4', type: 'video/mp4' });
  });
});
