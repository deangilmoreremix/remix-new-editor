import React, { useEffect, useMemo, useRef, useState } from 'react';
import { C } from '../../src/features/personalization/shared/personalization/guided/tokens';
import { buildPublishContent } from '../../services/postmill/host-core/src/content';
import { buildNativePublishContent } from '../../services/postmill/muapi/src/publish/nativeContent';
import { buildNativeActionContent } from '../../services/postmill/muapi/src/publish/nativeActionContent';
import {
  costHeadline, costLines, defaultSpendCap, formatUsd, nativeActionButtonLabel, nativeActionFacts, nativePublishButtonLabel, nativePublishFacts, nativeThreadButtonLabel, nativeThreadFacts, publishButtonLabel, publishFacts,
  spendButtonLabel, spendInputProblem,
} from '../../services/postmill/host-core/src/dialogModel';
import { commentActionButtonLabel, commentActionFacts, commentActionIntro, commentActionTitle } from '../../services/postmill/host-core/src/commentActionModel';

// ---------------------------------------------------------------------------
// PostmillApprovalDialog
//
// The explicit human step in front of anything the Postmill / MuAPI layer does for you:
//   kind="publish"  "Publish now to YouTube and TikTok", with the exact post, media, accounts and its content fingerprint.
//   kind="spend"    "Approve spend up to $N for M jobs", with the SERVER's estimate; jobs without a price are flagged "Price unknown".
//   kind="native-comment-action"  "Send reply on Mastodon" / "Like on Bluesky" (PORT-FIX-02 phase 2a): ONE reply or like on ONE comment, exact text shown.
//   kind="native-action"  "Delete from Bluesky" (PORT-FIX-02 phase 2c): ONE published post, named by account, remote id and link; same fingerprint rule.
//   kind="native-publish"  "Publish now to Bluesky" (PUB-02): ONE post that the Postmill server stored, exactly as the server will publish it.
//                   The dialog rebuilds the content and its fingerprint itself and shows the person the text and media; it refuses to offer
//                   the button when its fingerprint differs from the server's. The signed approval is for that fingerprint only.
// Nothing is approved until the button is pressed, and the signed approval comes from the server
// (netlify/functions/postmill-approvals.js), never from this page. There is no schedule, calendar or "later" here: Publish Now only.
//
// Props
//   open, onCancel
//   kind        'publish' | 'spend'
//   userId      Clerk user id (the content fingerprint covers it; the server uses the authenticated user)
//   client      approval client (createApprovalClient / host.approvals)
//   content     publish: { postId, asset, copy, thumbnail?, destinations }   native-publish: the Postmill server's preview `content`
//   expectedHash native-publish: the server's content hash (preview.contentHash)
//   display     native-publish: { accountName?, accountHandle? } for the "Where" line
//   plan        spend:   { mode, rows, shared } | { mode: 'full', requests }
//   limitUsd    optional: highest spend one approval can authorize (shown/enforced again by the server)
//   onApproved  publish: ({ approval, summary }) => void      spend: ({ authorization, signature, plan }) => void
// ---------------------------------------------------------------------------

const overlay = { position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(0,0,0,.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 };
const card = { width: 'min(560px, 100%)', maxHeight: '90vh', overflowY: 'auto', background: C.modal, border: `1px solid ${C.border}`, borderRadius: 18, color: C.text, padding: 22 };
const factRow = { display: 'grid', gridTemplateColumns: '120px 1fr', gap: 10, padding: '7px 0', borderTop: `1px solid ${C.border}`, fontSize: 12.5, lineHeight: 1.45 };
const factLabel = { color: C.muted, fontWeight: 700, fontSize: 10.5, letterSpacing: '.04em', textTransform: 'uppercase', paddingTop: 2 };
const factValue = { wordBreak: 'break-all', color: C.text };
const primary = (disabled) => ({
  minHeight: 42, background: disabled ? C.panel : C.accent, color: disabled ? C.muted2 : C.onAccent, border: `1px solid ${disabled ? C.border : C.accent}`,
  borderRadius: 10, padding: '0 18px', fontSize: 13, fontWeight: 800, cursor: disabled ? 'not-allowed' : 'pointer',
});
const ghost = { minHeight: 42, background: C.panel, color: C.text, border: `1px solid ${C.border}`, borderRadius: 10, padding: '0 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer' };
const warn = { marginTop: 10, padding: '9px 11px', borderRadius: 8, background: 'rgba(245,158,11,.12)', border: '1px solid rgba(245,158,11,.5)', color: '#fbbf24', fontSize: 12.5, lineHeight: 1.45 };
const bad = { marginTop: 10, padding: '9px 11px', borderRadius: 8, background: 'rgba(239,68,68,.12)', border: `1px solid ${C.danger}`, color: '#fca5a5', fontSize: 12.5, lineHeight: 1.45 };

function PublishBody({ userId, content, client, onApproved, onCancel }) {
  const built = useMemo(() => buildPublishContent(content, userId || 'pending'), [content, userId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!built.ok) {
    return (
      <>
        <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>This post cannot be published yet</h2>
        <div style={bad} role="alert">{built.issues.join(' ')}</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button type="button" style={ghost} onClick={onCancel}>Back</button></div>
      </>
    );
  }
  const { summary } = built;
  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      // The server rebuilds the content and hashes it itself; our hash is only a check that it is the post you are looking at.
      const res = await client.approvePublish(content, { contentHash: built.contentHash });
      if (res.approval.contentHash !== built.contentHash) throw new Error('The post changed while it was being approved. Review it and try again.');
      onApproved({ approval: res.approval, summary: res.summary });
    } catch (e) {
      setError(e?.message || 'Could not approve this post.');
      setBusy(false);
    }
  };
  return (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 4px', fontSize: 18 }}>{publishButtonLabel(summary)}?</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
        This posts to your connected accounts right now. Check exactly what goes out. It cannot be unsent from here.
      </p>
      <div>{publishFacts(summary).map((f) => (
        <div key={f.label} style={factRow}><div style={factLabel}>{f.label}</div><div style={factValue}>{f.value}</div></div>
      ))}</div>
      {summary.estimatedPublishCostUsd === 'unknown' && <div style={warn}>The platform fee for one of these destinations is unknown.</div>}
      {error && <div style={bad} role="alert">{error}</div>}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" style={ghost} onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" style={primary(busy)} disabled={busy} onClick={approve} data-action="approve-publish">
          {busy ? 'Approving...' : publishButtonLabel(summary)}
        </button>
      </div>
    </>
  );
}

function NativePublishBody({ userId, content, expectedHash, display, client, onApproved, onCancel }) {
  const built = useMemo(() => buildNativePublishContent(content, userId || 'pending', display || {}), [content, userId, display]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const back = (title, text) => (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 8px', fontSize: 18 }}>{title}</h2>
      <div style={bad} role="alert">{text}</div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button type="button" style={ghost} onClick={onCancel}>Back</button></div>
    </>
  );
  if (!userId) return back('Sign in to publish', 'You need to be signed in to SmartVideo to approve a post.');
  if (!built.ok) return back('This post cannot be published yet', (built.issues || [built.message]).join(' '));
  // The fingerprint the server computed from ITS copy of the post must equal the one this page computes for the signed-in person.
  // A difference means a different person, a different post or an edited post: nothing is offered for approval.
  if (typeof expectedHash !== 'string' || built.contentHash !== expectedHash) {
    return back('This post changed', 'The post no longer matches what the server stored. Close this window, review the post and press Post now again.');
  }
  const { summary } = built;
  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await client.approveNativePublish(content, { contentHash: built.contentHash, display: display || undefined });
      if (res.approval.contentHash !== built.contentHash) throw new Error('The post changed while it was being approved. Review it and try again.');
      onApproved({ approval: res.approval, summary: res.summary });
    } catch (e) {
      setError(e?.message || 'Could not approve this post.');
      setBusy(false);
    }
  };
  return (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 4px', fontSize: 18 }}>{nativePublishButtonLabel(summary)}?</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
        This posts to your connected {summary.providerLabel} account right now. Check exactly what goes out. It cannot be unsent from here.
        Adding a post to the calendar never publishes it.
      </p>
      <div>{nativePublishFacts(summary).map((f) => (
        <div key={f.label} style={factRow}><div style={factLabel}>{f.label}</div><div style={factValue}>{f.value}</div></div>
      ))}</div>
      {error && <div style={bad} role="alert">{error}</div>}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" style={ghost} onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" style={primary(busy)} disabled={busy} onClick={approve} data-action="approve-native-publish">
          {busy ? 'Approving...' : nativePublishButtonLabel(summary)}
        </button>
      </div>
    </>
  );
}

// PORT-FIX-02 phase 2b (patch 0072): the server's preview of a thread (or a post with a first comment) says `kind: 'thread'`.
const isThreadContent = (content) => !!content && typeof content === 'object' && content.kind === 'thread';

// "Publish a thread": the SAME Publish Now step, for a post with several parts. Every part (text and media, first comment last) is listed, the
// fingerprint covers all of them, and the one approval that is signed is for exactly that list, in that order.
function NativeThreadBody({ userId, content, expectedHash, display, client, onApproved, onCancel }) {
  const built = useMemo(() => buildNativeActionContent('thread', content, userId || 'pending', display || {}), [content, userId, display]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const back = (title, text) => (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 8px', fontSize: 18 }}>{title}</h2>
      <div style={bad} role="alert">{text}</div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button type="button" style={ghost} onClick={onCancel}>Back</button></div>
    </>
  );
  if (!userId) return back('Sign in to publish', 'You need to be signed in to SmartVideo to approve a thread.');
  if (!built.ok) return back('This thread cannot be published yet', (built.issues?.length ? built.issues : [built.message]).join(' '));
  // Same rule as a single post: the server's fingerprint of ITS copy of every part must equal this page's, or nothing is offered.
  if (typeof expectedHash !== 'string' || built.contentHash !== expectedHash) {
    return back('This thread changed', 'The thread no longer matches what the server stored. Close this window, review the thread and press Post now again.');
  }
  const { summary } = built;
  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await client.approveNativeThread(content, { contentHash: built.contentHash, display: display || undefined });
      if (res.approval.contentHash !== built.contentHash) throw new Error('The thread changed while it was being approved. Review it and try again.');
      onApproved({ approval: res.approval, summary: res.summary });
    } catch (e) {
      setError(e?.message || 'Could not approve this thread.');
      setBusy(false);
    }
  };
  return (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 4px', fontSize: 18 }}>{nativeThreadButtonLabel(summary)}?</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
        This posts all {summary.itemCount} parts to your connected {summary.providerLabel} account right now, one after the other. Check every part. It cannot be unsent from here,
        and if a part fails the thread stops with the earlier parts left live. Adding a post to the calendar never publishes it.
      </p>
      <div>{nativeThreadFacts(summary).map((f) => (
        <div key={f.label} style={factRow}><div style={factLabel}>{f.label}</div><div style={{ ...factValue, whiteSpace: 'pre-wrap' }}>{f.value}</div></div>
      ))}</div>
      {error && <div style={bad} role="alert">{error}</div>}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" style={ghost} onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" style={primary(busy)} disabled={busy} onClick={approve} data-action="approve-native-thread">
          {busy ? 'Approving...' : nativeThreadButtonLabel(summary)}
        </button>
      </div>
    </>
  );
}

function NativeActionBody({ action, userId, content, expectedHash, display, client, onApproved, onCancel }) {
  const built = useMemo(() => buildNativeActionContent(action, content, userId || 'pending', display || {}), [action, content, userId, display]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const back = (title, text) => (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 8px', fontSize: 18 }}>{title}</h2>
      <div style={bad} role="alert">{text}</div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button type="button" style={ghost} onClick={onCancel}>Back</button></div>
    </>
  );
  if (!userId) return back('Sign in to delete', 'You need to be signed in to SmartVideo to approve a deletion.');
  if (!built.ok) return back('This post cannot be deleted from the network', (built.issues || [built.message]).join(' '));
  // The server's fingerprint (built from ITS record of the published post) must equal this page's: nothing else is offered for approval.
  if (typeof expectedHash !== 'string' || built.contentHash !== expectedHash) {
    return back('This post changed', 'The post no longer matches what the server stored. Close this window, review the post and try again.');
  }
  const { summary } = built;
  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await client.approveNativeDelete(content, { contentHash: built.contentHash, display: display || undefined });
      if (res.approval.contentHash !== built.contentHash) throw new Error('The post changed while it was being approved. Review it and try again.');
      onApproved({ approval: res.approval, summary: res.summary });
    } catch (e) {
      setError(e?.message || 'Could not approve this deletion.');
      setBusy(false);
    }
  };
  return (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 4px', fontSize: 18 }}>{nativeActionButtonLabel(summary)}?</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
        This removes this one post from your connected {summary.providerLabel} account right now. It cannot be undone from here. Nothing else is deleted, and
        removing a post from SmartSocial alone never deletes it on {summary.providerLabel}.
      </p>
      <div>{nativeActionFacts(summary, built.content.kind === 'delete' ? built.content.settings : undefined).map((f) => (
        <div key={f.label} style={factRow}><div style={factLabel}>{f.label}</div><div style={factValue}>{f.value}</div></div>
      ))}</div>
      {error && <div style={bad} role="alert">{error}</div>}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" style={ghost} onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" style={primary(busy)} disabled={busy} onClick={approve} data-action="approve-native-delete">
          {busy ? 'Approving...' : nativeActionButtonLabel(summary)}
        </button>
      </div>
    </>
  );
}

// PORT-FIX-02 phase 2a (patch 0071): ONE reply or ONE like on a comment of a native channel (the same fingerprint rule as the delete dialog).
function NativeCommentActionBody({ action, userId, content, expectedHash, display, client, onApproved, onCancel }) {
  const built = useMemo(() => buildNativeActionContent(action, content, userId || 'pending', display || {}), [action, content, userId, display]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const back = (title, text) => (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 8px', fontSize: 18 }}>{title}</h2>
      <div style={bad} role="alert">{text}</div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button type="button" style={ghost} onClick={onCancel}>Back</button></div>
    </>
  );
  if (!userId) return back(`Sign in to ${action}`, `You need to be signed in to SmartVideo to approve a ${action}.`);
  if (!built.ok) return back(`This ${action} cannot be sent`, (built.issues?.length ? built.issues : [built.message]).join(' '));
  if (typeof expectedHash !== 'string' || built.contentHash !== expectedHash) {
    return back(`This ${action} changed`, `The ${action} no longer matches what the server stored. Close this window, review it and try again.`);
  }
  const { summary } = built;
  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = action === 'reply'
        ? await client.approveNativeReply(content, { contentHash: built.contentHash, display: display || undefined })
        : await client.approveNativeLike(content, { contentHash: built.contentHash, display: display || undefined });
      if (res.approval.contentHash !== built.contentHash) throw new Error(`The ${action} changed while it was being approved. Review it and try again.`);
      onApproved({ approval: res.approval, summary: res.summary });
    } catch (e) {
      setError(e?.message || `Could not approve this ${action}.`);
      setBusy(false);
    }
  };
  return (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 4px', fontSize: 18 }}>{commentActionTitle(summary)}</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: C.muted, lineHeight: 1.5 }}>{commentActionIntro(summary)}</p>
      <div>{commentActionFacts(summary).map((f) => (
        <div key={f.label} style={factRow}><div style={factLabel}>{f.label}</div><div style={{ ...factValue, whiteSpace: 'pre-wrap' }}>{f.value}</div></div>
      ))}</div>
      {error && <div style={bad} role="alert">{error}</div>}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" style={ghost} onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" style={primary(busy)} disabled={busy} onClick={approve} data-action={`approve-native-${action}`}>
          {busy ? 'Approving...' : commentActionButtonLabel(summary)}
        </button>
      </div>
    </>
  );
}

function SpendBody({ plan: planRequest, client, limitUsd, onApproved, onCancel }) {
  const [state, setState] = useState({ status: 'loading', plan: null, limit: limitUsd || 100, error: null });
  const [cap, setCap] = useState('');
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const capTouched = useRef(false);

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, status: 'loading', error: null }));
    client.previewSpend(planRequest).then(
      (res) => {
        if (!alive) return;
        setState({ status: 'ready', plan: res.plan, limit: res.maxSpendUsdLimit, error: null });
        const d = defaultSpendCap(res.plan);
        if (!capTouched.current) setCap(d === null ? '' : String(d));
      },
      (e) => alive && setState({ status: 'error', plan: null, limit: limitUsd || 100, error: e?.message || 'Could not price this plan.' }),
    );
    return () => { alive = false; };
  }, [client, planRequest, limitUsd]);

  const plan = state.plan;
  const capNumber = cap.trim() === '' ? null : Number(cap);
  const problem = plan ? spendInputProblem(plan, { cap: capNumber, acceptUnpriced: accept }, state.limit) : 'Loading';
  const approve = async () => {
    if (!plan || problem) return;
    setBusy(true);
    try {
      // planHash: if the plan changed since the price was shown, the server refuses and returns the new price.
      const res = await client.approveSpend(planRequest, { planHash: plan.planHash, maxSpendUsd: capNumber, acceptUnpriced: plan.cost.status === 'unknown' ? true : undefined });
      onApproved({ authorization: res.authorization, signature: res.signature, plan: res.plan });
    } catch (e) {
      if (e?.code === 'plan_changed' && e.details?.plan) {
        setState((s) => ({ ...s, plan: e.details.plan, error: 'The price changed. Review the new estimate.' }));
        setCap(String(defaultSpendCap(e.details.plan) ?? ''));
      } else setState((s) => ({ ...s, error: e?.message || 'Could not approve this spend.' }));
      setBusy(false);
    }
  };

  if (state.status === 'loading') return <div role="status" style={{ padding: 20, color: C.muted }}>Pricing this plan on the server...</div>;
  if (!plan) {
    return (
      <>
        <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>This plan cannot be priced</h2>
        <div style={bad} role="alert">{state.error}</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><button type="button" style={ghost} onClick={onCancel}>Back</button></div>
      </>
    );
  }
  const head = costHeadline(plan);
  return (
    <>
      <h2 id="postmill-approval-title" style={{ margin: '0 0 4px', fontSize: 18 }}>Approve paid generation</h2>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: C.muted, lineHeight: 1.5 }}>
        This spends your MuAPI credits. It approves this exact plan only, for {plan.jobCount} job{plan.jobCount === 1 ? '' : 's'}, until it expires. The estimate is computed by the server, not by this page.
      </p>
      <div>{costLines(plan).map((l, i) => (
        <div key={`${l.model}-${i}`} style={factRow}>
          <div style={factLabel}>{l.rows} row{l.rows === 1 ? '' : 's'}</div>
          <div style={{ ...factValue, display: 'flex', justifyContent: 'space-between', gap: 10 }}>
            <span>{l.model}</span>
            <span style={{ color: l.unknown ? '#fbbf24' : C.text, fontWeight: l.unknown ? 800 : 600 }}>{l.unknown ? 'Price unknown' : l.price}</span>
          </div>
        </div>
      ))}</div>
      <div style={head.unknown ? warn : { marginTop: 10, fontSize: 13, fontWeight: 700 }} role={head.unknown ? 'alert' : undefined}>{head.text}</div>
      {plan.warnings.map((w) => <div key={w} style={{ marginTop: 6, fontSize: 12, color: C.muted }}>{w}</div>)}
      {plan.blockers.map((b) => <div key={b} style={bad} role="alert">{b}</div>)}
      <label style={{ display: 'block', marginTop: 14, fontSize: 11, fontWeight: 700, color: C.muted, textTransform: 'uppercase', letterSpacing: '.04em' }}>
        Most you are willing to spend (USD, up to {formatUsd(state.limit)})
        <input
          type="number" min="0.01" step="0.01" value={cap} inputMode="decimal"
          onChange={(e) => { capTouched.current = true; setCap(e.target.value); }}
          style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 6, minHeight: 40, background: C.field, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, padding: '9px 11px', fontSize: 14 }}
        />
      </label>
      {plan.cost.status === 'unknown' && (
        <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 12, fontSize: 12.5, lineHeight: 1.45 }}>
          <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} style={{ marginTop: 3 }} />
          <span>I accept jobs whose price is unknown. The limit above cannot be checked for them; the job count still applies.</span>
        </label>
      )}
      {state.error && <div style={bad} role="alert">{state.error}</div>}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
        <button type="button" style={ghost} onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" style={primary(busy || !!problem)} disabled={busy || !!problem} title={problem || undefined} onClick={approve} data-action="approve-spend">
          {busy ? 'Approving...' : spendButtonLabel(capNumber ?? 0, plan.jobCount)}
        </button>
      </div>
    </>
  );
}

export default function PostmillApprovalDialog({ open, kind, onCancel, ...rest }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onCancel?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div style={overlay} onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel?.(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="postmill-approval-title" style={card}>
        {kind === 'spend' ? <SpendBody {...rest} onCancel={onCancel} /> : kind === 'native-comment-action' ? <NativeCommentActionBody {...rest} onCancel={onCancel} /> : kind === 'native-action' ? <NativeActionBody {...rest} onCancel={onCancel} /> : kind === 'native-publish' ? (isThreadContent(rest.content) ? <NativeThreadBody {...rest} onCancel={onCancel} /> : <NativePublishBody {...rest} onCancel={onCancel} />) : <PublishBody {...rest} onCancel={onCancel} />}
      </div>
    </div>
  );
}
