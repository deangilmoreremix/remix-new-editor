

import type { ExportJob } from '@cinegen/types/export';

interface RenderProgressProps {
  job: ExportJob;
  onCancel?: () => void;
  /** [remix] REN-036: run the same render again after a failed or cancelled one */
  onRetry?: () => void;
}

export function RenderProgress({ job, onCancel, onRetry }: RenderProgressProps) {
  return (
    <div className="render-progress" data-testid="render-progress" data-status={job.status}>
      <div className="render-progress__header">
        <span className="render-progress__status">
          {job.status === 'queued' && 'Queued...'}
          {job.status === 'rendering' && (job.label || 'Rendering...')}
          {job.status === 'complete' && (job.total ? `Done: ${job.done ?? 0} of ${job.total} videos downloaded` : 'Complete')}
          {job.status === 'failed' && 'Failed'}
          {job.plan?.length ? (
        <ol data-testid="render-plan" style={{ fontSize: 12, margin: '8px 0 0', paddingLeft: 18, opacity: 0.9 }}>
          {job.plan.map((st) => <li key={st.id} data-stage={st.id} data-status={st.status}><strong>{st.label}</strong> ({st.status}): {st.detail}</li>)}
        </ol>
      ) : null}
      {job.status === 'cancelled' && 'Cancelled'}
        </span>
        {job.status === 'complete' && job.fileSize && (
          <span className="render-progress__size">
            {(job.fileSize / (1024 * 1024)).toFixed(1)} MB
          </span>
        )}
      </div>

      <div className="render-progress__bar-track">
        <div
          className={`render-progress__bar-fill${job.status === 'failed' ? ' render-progress__bar-fill--error' : ''}`}
          style={{ width: `${job.progress}%` }}
        />
      </div>

      {job.failures?.length ? <p className="export-tab__hint" role="alert" data-testid="render-failures">{job.failures.length} video{job.failures.length === 1 ? '' : 's'} could not be made: {job.failures[0]}</p> : null}
      <div className="render-progress__footer">
        <span className="render-progress__percent">{Math.round(job.progress)}%</span>

        {(job.status === 'queued' || job.status === 'rendering') && onCancel && (
          <button className="render-progress__cancel-btn" data-help="export cancel render" data-testid="render-cancel" onClick={onCancel}>
            Cancel
          </button>
        )}

        {job.status === 'complete' && job.outputUrl && (
          <button
            className="render-progress__download-btn"
            data-help="export open export"
            onClick={() => window.electronAPI.shell.openPath(job.outputUrl!)}
          >
            Open Export
          </button>
        )}

        {(job.status === 'failed' || job.status === 'cancelled') && onRetry && (
          <button className="render-progress__download-btn" data-help="export retry render" data-testid="render-retry" onClick={onRetry}>Retry</button>
        )}

        {job.status === 'failed' && job.error && (
          <span className="render-progress__error">{job.error}</span>
        )}
      </div>

      {job.status === 'complete' && job.pathUsed && <p data-testid="render-path" style={{ fontSize: 12, opacity: 0.8, marginTop: 8 }}>{job.pathUsed === 'fast-audio' ? 'Made with the fast audio-only path (original picture copied, not re-encoded).' : 'Made with the full render.'}{job.resolution ? ` Frame ${job.resolution}.` : ''}</p>}
      {job.status === 'cancelled' && <p data-testid="render-cancelled" style={{ fontSize: 12, opacity: 0.8, marginTop: 8 }}>The render was stopped. Nothing was saved.</p>}

      {/* [remix] OpenChatCut export QA (quality.ts assessExportQuality) on the rendered file */}
      {job.warnings?.map((w) => <p key={w} data-testid="export-warning" style={{ fontSize: 12, opacity: 0.8, marginTop: 8 }}>{w}</p>)}
      {job.qaStatus && <p data-testid="export-qa-status" style={{ fontSize: 12, opacity: 0.75, marginTop: 8 }}>{job.qaStatus}</p>}
      {job.qa && (
        <div data-testid="export-qa-report" style={{ marginTop: 10, fontSize: 12 }}>
          <div style={{ fontWeight: 600, color: job.qa.ok ? '#34d399' : '#f87171' }}>
            {job.qa.issues.length === 0 ? 'Export check passed' : `Export check: ${job.qa.summary.errors} error${job.qa.summary.errors === 1 ? '' : 's'}, ${job.qa.summary.warnings} warning${job.qa.summary.warnings === 1 ? '' : 's'}`}
          </div>
          <div style={{ opacity: 0.7, marginTop: 2 }}>
            {job.qa.width}×{job.qa.height} · {job.qa.durationSeconds.toFixed(2)}s{job.qa.hasAudio ? ` · audio${job.qa.maxVolumeDb != null ? ` peak ${job.qa.maxVolumeDb.toFixed(1)} dBFS` : ''}` : ' · no audio'}
          </div>
          {job.qa.issues.map((i, k) => (
            <div key={k} style={{ marginTop: 4, color: i.severity === 'error' ? '#f87171' : '#f59e0b' }}>
              {i.severity === 'error' ? '✕' : '▲'} {i.message}{i.startSeconds != null ? ` (${i.startSeconds.toFixed(1)}s–${(i.endSeconds ?? i.startSeconds).toFixed(1)}s)` : ''}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
