// [remix] Published videos that Retarget cannot see yet (published before it existed, or from another editor), each with
// a "Turn on Retarget" button. Turning it on builds the video's project row, after which it shows in the overview below.
import { useCallback, useEffect, useRef, useState } from 'react';
import { getClient } from '@cinegen/components/leads/use-publish';
import { enableRetargetForVideo, listOrphanedPublished, listUnlinkedVideos, unpublishOrphanedVideo } from '@cinegen/lib/leads/project-link';

type V = { id: string; title: string; published: boolean };
type Orphan = { id: string; title: string };

export function UnlinkedVideos({ onEnabled }: { onEnabled?: () => void }) {
  const [videos, setVideos] = useState<V[]>([]);
  const [orphans, setOrphans] = useState<Orphan[]>([]);
  const [capped, setCapped] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [orphanError, setOrphanError] = useState('');
  const latest = useRef(0);
  const load = useCallback(async () => {
    // Several loads can overlap (mount, a deleted project, a failed unpublish): only the newest one may write the lists.
    const mine = ++latest.current;
    const fresh = () => latest.current === mine;
    const me = (window as unknown as { Clerk?: { user?: { id?: string } } }).Clerk?.user?.id;
    if (!me) { setVideos([]); setOrphans([]); setCapped(false); return; }
    let client: Awaited<ReturnType<typeof getClient>>;
    try { client = await getClient(); } catch { if (fresh()) { setVideos([]); setOrphans([]); setCapped(false); } return; } // sign-in check failed: show neither list
    try { const v = await listUnlinkedVideos(client, me); if (fresh()) setVideos(v); } catch { if (fresh()) setVideos([]); /* the list is a convenience: the overview below still works */ }
    try { const o = await listOrphanedPublished(client, me); if (fresh()) { setOrphans(o.items); setCapped(o.capped); } } catch { if (fresh()) { setOrphans([]); setCapped(false); } }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // A project deleted from the panel below can leave its video live (when unpublishing failed): look again right away.
  useEffect(() => {
    const again = () => { void load(); };
    window.addEventListener('remix:projects-changed', again);
    return () => window.removeEventListener('remix:projects-changed', again);
  }, [load]);
  const enable = async (id: string) => {
    setBusy(id); setError('');
    try { await enableRetargetForVideo(await getClient(), id); setVideos((vs) => vs.filter((v) => v.id !== id)); onEnabled?.(); }
    catch (e) { setError((e as Error).message || 'Could not turn on Retarget'); }
    finally { setBusy(''); }
  };
  const unpublish = async (id: string) => {
    setBusy(id); setOrphanError('');
    try { await unpublishOrphanedVideo(await getClient(), id); setOrphans((vs) => vs.filter((v) => v.id !== id)); onEnabled?.(); }
    catch (e) { setOrphanError((e as Error).message || 'Could not unpublish the video'); void load(); /* the list may be out of date */ }
    finally { setBusy(''); }
  };
  if (!videos.length && !orphans.length && !capped) return null;
  return (
    <>
    {(orphans.length > 0 || capped) && (
      <section className="cg-analytics__empty" data-testid="orphaned-videos" style={{ textAlign: 'left' }}>
        {orphans.length > 0 && (<>
        <h3>Published videos whose project was deleted</h3>
        <p>These videos are still live at their public link, but their project is gone so they have no card below. Unpublish them to take the link offline.</p>
        {orphanError && <p role="alert">{orphanError}</p>}
        </>)}
        {capped && <p data-testid="orphan-scan-capped">Only your 1,000 most recently updated published videos were checked for a deleted project. Older ones were not checked, so a deleted project&apos;s video may still be live.</p>}
        <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {orphans.map((v) => (
            <li key={v.id} style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '6px 0' }}>
              <span>{v.title}</span>
              <button type="button" className="cg-analytics__btn" disabled={busy === v.id} onClick={() => void unpublish(v.id)}>{busy === v.id ? 'Working…' : 'Unpublish'}</button>
            </li>
          ))}
        </ul>
      </section>
    )}
    {videos.length > 0 && (
    <section className="cg-analytics__empty" data-testid="unlinked-videos" style={{ textAlign: 'left' }}>
      <h3>Videos without Retarget</h3>
      <p>These published videos are not connected to Analytics and Retarget yet. Turn it on and viewer activity shows up here.</p>
      {error && <p role="alert">{error}</p>}
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
        {videos.map((v) => (
          <li key={v.id} style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '6px 0' }}>
            <span>{v.title}{v.published ? '' : ' (unpublished)'}</span>
            <button type="button" className="cg-analytics__btn" disabled={busy === v.id} onClick={() => void enable(v.id)}>{busy === v.id ? 'Working…' : 'Turn on Retarget'}</button>
          </li>
        ))}
      </ul>
    </section>
    )}
    </>
  );
}
