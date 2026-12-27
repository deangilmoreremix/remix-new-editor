
import { useT } from './i18n/locale';
import {
  useAgentBackendSync,
  useAppRoute,
  useProjects,
} from './app/appShell';
import { AppSplash, DashboardRoute, EditorRoute } from './app/AppViews';
import { useInferenceWarmup } from './hooks/useInferenceWarmup';
import { useUiScaleShortcuts } from './hooks/useUiScaleShortcuts';
import { useSmartvideoProject } from './media/smartvideoHandoff';

export default function App() {
  const t = useT();
  const route = useAppRoute();
  useAgentBackendSync();
  // No warmup where the editor can't open (insecure context, see editorAccess).
  useInferenceWarmup(route.name === 'editor' && window.isSecureContext);
  useUiScaleShortcuts();
  const { projects, refresh } = useProjects();
  useSmartvideoProject(refresh); // [smartvideo] "Edit video" from the Library

  if (!projects) return <AppSplash text={t('加载中…')} />;
  if (route.name === 'editor') {
    return <EditorRoute route={route} projects={projects} refresh={refresh} />;
  }
  return <DashboardRoute projects={projects} refresh={refresh} />;
}
