// [remix] Create follow-up for a CineGen video: when the library has clips for the interest, the owner first chooses which ones in the clip chooser;
// with none (or for a video that cannot become a CineGen follow-up) it goes straight ahead. Shared by the Analytics tab and the Projects overview.
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';
import { openCinegenFollowup, cinegenSource, sourceOrientation } from '@cinegen/lib/leads/followup-project';
import { rankTemplateClips } from '@cinegen/lib/leads/followup-templates';
import { FollowupClipChooser } from './followup-clip-chooser';

export type FollowupArgs = Parameters<typeof openCinegenFollowup>[0] & { original: { settings?: { interestMap?: unknown } | null } };
type Orientation = 'landscape' | 'portrait' | 'square';
type Pending = { args: FollowupArgs; orientation: Orientation | undefined; interestMap: unknown; resolve: (v: { id: string }) => void; reject: (e: unknown) => void; key: number };
const cancelledError = () => Object.assign(new Error('Follow-up cancelled'), { cancelled: true });

export const aspectOrientation = (aspect: string): Orientation => {
  const [w, h] = aspect.split(':').map(Number);
  return w > 0 && h > 0 ? (Math.abs(w / h - 1) < 0.12 ? 'square' : w > h ? 'landscape' : 'portrait') : 'landscape';
};

/** `fallbackAspect` (the open timeline's shape) is only used when the source timeline's own shape cannot be read. */
export function useFollowupChooser(fallbackAspect?: () => string | undefined) {
  const [chooser, setChooser] = useState<Pending | null>(null); // Create follow-up waits here for the owner's clip choice
  const pendingRef = useRef<Pending | null>(null); // the same entry as `chooser`, so a replaced or unmounted one can still be settled
  const keyRef = useRef(0); // a new key per open: a new brief never inherits the previous picks or checkbox
  const fallbackRef = useRef(fallbackAspect); fallbackRef.current = fallbackAspect;
  const latestRef = useRef(0); // the newest request: an older one still looking up its source must not open (or create) anything once a newer one exists
  // Unmounting also bumps it, so a lookup still in flight cannot register a chooser on a host that is gone.
  const lookupsRef = useRef(new Map<number, (e: unknown) => void>()); // requests still reading their source: cancelled at once, not when (if ever) the lookup answers
  const cancelLookups = (below = Infinity) => { for (const [id, cancel] of lookupsRef.current) if (id < below) { lookupsRef.current.delete(id); cancel(cancelledError()); } };
  useEffect(() => () => { latestRef.current += 1; cancelLookups(); pendingRef.current?.reject(cancelledError()); pendingRef.current = null; }, []);

  const openFollowup = useCallback(async (args: FollowupArgs): Promise<{ id: string }> => {
    const request = ++latestRef.current;
    cancelLookups(request); // a newer click supersedes older lookups straight away
    const interestMap = args.original?.settings?.interestMap;
    // A video that cannot be turned into a CineGen follow-up fails straight away, as before, instead of after the owner has picked clips.
    const supported = !!cinegenSource(args.original as Parameters<typeof cinegenSource>[0]) || (args.original as { settings?: { source?: string } })?.settings?.source === 'external';
    if (!supported) return openCinegenFollowup(args);
    // Rank for the shape of the timeline the follow-up is copied from, the same one the automatic pick uses.
    const own = await new Promise<Orientation | undefined>((resolve, reject) => {
      lookupsRef.current.set(request, reject);
      sourceOrientation(args.original as Parameters<typeof sourceOrientation>[0]).catch(() => undefined).then(resolve);
    }).finally(() => { lookupsRef.current.delete(request); });
    if (request !== latestRef.current) throw cancelledError(); // superseded by a newer click, or the host unmounted, while the source was loading
    const fallback = fallbackRef.current?.();
    const orientation = own ?? (fallback ? aspectOrientation(fallback) : undefined);
    if (!rankTemplateClips(args.followup, interestMap, { orientation, limit: 1 }).length) return openCinegenFollowup(args);
    return new Promise<{ id: string }>((resolve, reject) => {
      pendingRef.current?.reject(cancelledError());
      keyRef.current += 1;
      const next: Pending = { args, orientation, interestMap, resolve, reject, key: keyRef.current };
      pendingRef.current = next;
      setChooser(next);
    });
  }, []);

  let chooserNode: ReactElement | null = null;
  if (chooser) {
    const done = (extra: { clipIds?: string[] }) => { const c = chooser; pendingRef.current = null; setChooser(null); openCinegenFollowup({ ...c.args, ...extra }).then(c.resolve, c.reject); };
    chooserNode = (
      <FollowupClipChooser key={chooser.key} brief={chooser.args.followup} interestMap={chooser.interestMap} orientation={chooser.orientation}
        onCreate={(clipIds) => done({ clipIds })} onUseOwnFootage={() => done({ clipIds: [] })}
        onCancel={() => { const c = chooser; pendingRef.current = null; setChooser(null); c.reject(cancelledError()); }} />
    );
  }
  return { openFollowup, chooserNode };
}
