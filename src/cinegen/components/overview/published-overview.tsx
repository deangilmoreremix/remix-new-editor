// [remix] The Projects overview inside the new editor: every video published from it, as cards with plays,
// completion and leads, headline totals, search/filter, and each project's Analytics / Audience / Retarget / Alerts.
// Same panel as the Timeline Editor's Projects section, fed by this editor's projects.
import { useEffect, useRef, useState } from 'react';
import { UnlinkedVideos } from './unlinked-videos';
import { ExternalVideoCard } from './external-video-card';
import { createOverviewDeps, OPEN_PROJECT_EVENT } from '@cinegen/lib/leads/overview-deps';
import { useFollowupChooser } from '@cinegen/components/analytics/use-followup-chooser';
// @ts-expect-error plain JS
import { renderProjectsPanel } from '../../../lib/editor/projectLibrary/projectsPanel.js';
import '../../../../styles/smartvideo-analytics.css';
import '../../../../styles/projects-panel.css';
import '../../styles/analytics-tab.css';

const OPEN_FLAG = 'remix_open_projects'; // set by the header bell
const OPEN_RETARGET_PROJECT = 'remix_open_retarget_project'; // set by a studio's Retarget button (components/studio/retargetAction.js)

export function PublishedOverview({ onOpenProject, onPublish }: { onOpenProject?: (id: string) => void; onPublish?: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [toast, setToast] = useState(''); // a button's failure ("Project not found", ...) used to vanish: nothing showed it
  const [refresh, setRefresh] = useState(0); // bumped when a video is turned on for Retarget, so its card appears
  // Callers pass inline functions that change on every render. Held in refs, so a re-render of the parent does not rebuild the panel:
  // rebuilding it dropped the Retarget view a studio's button had just asked for (the request is used up by the first panel).
  const openRef = useRef(onOpenProject);
  const publishRef = useRef(onPublish);
  openRef.current = onOpenProject;
  publishRef.current = onPublish;
  const hasPublish = !!onPublish;
  const { openFollowup, chooserNode } = useFollowupChooser(); // Create follow-up offers the clip chooser first, as in the Analytics tab
  const followupRef = useRef(openFollowup); followupRef.current = openFollowup;
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const open = (id: string) => (openRef.current ? openRef.current(id) : window.dispatchEvent(new CustomEvent(OPEN_PROJECT_EVENT, { detail: { id } })));
    const panel = renderProjectsPanel(host, createOverviewDeps({ onOpenProject: open, onToast: (m: string) => setToast(m), onPublish: hasPublish ? () => publishRef.current?.() : undefined, openFollowup: (args) => followupRef.current(args as Parameters<typeof openFollowup>[0]) }));
    // The header bell lands here (home screen) on the project with the most unread alerts.
    const showAlerts = () => { try { sessionStorage.removeItem(OPEN_FLAG); } catch { /* ignore */ } void panel.openMostUnread?.(); };
    try { if (sessionStorage.getItem(OPEN_FLAG)) showAlerts(); } catch { /* storage unavailable */ }
    // A studio's Retarget button: open that video's Retarget view (the studio leaves its project row id here).
    try {
      const id = sessionStorage.getItem(OPEN_RETARGET_PROJECT);
      if (id) { sessionStorage.removeItem(OPEN_RETARGET_PROJECT); void panel.openProject?.(id, 'retarget'); }
    } catch { /* storage unavailable */ }
    window.addEventListener('remix:open-projects', showAlerts);
    return () => { window.removeEventListener('remix:open-projects', showAlerts); panel.destroy?.(); };
  }, [hasPublish, refresh]);
  return <div className="cg-analytics cg-analytics--embedded" data-testid="published-overview">{toast && <p className="cg-analytics__toast" role="alert" data-testid="overview-toast">{toast}</p>}<ExternalVideoCard onAdded={() => setRefresh((n) => n + 1)} /><UnlinkedVideos onEnabled={() => setRefresh((n) => n + 1)} /><div ref={hostRef} className="prj-root-host" />{chooserNode}</div>;
}
