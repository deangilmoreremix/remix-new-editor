// PostmillApprovalDialog (components/modals/PostmillApprovalDialog.jsx): the explicit human step for paid generation.
// The approval client is a fake that answers like the server (services/postmill/host-core); no network, no Clerk, no MuAPI.

import React from 'react';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import PostmillApprovalDialog from '../../components/modals/PostmillApprovalDialog.jsx';
import { buildPlanFromRequest } from '../../services/postmill/host-core/src/plan';

const priced = { mode: 'full', requests: [{ rowKey: 'a', request: { model: 'wan2.7-image-to-video', prompt: 'p', imageUrls: ['https://cdn.example.com/a.png'], durationSeconds: 5 } }, { rowKey: 'b', request: { model: 'wan2.7-image-to-video', prompt: 'q', imageUrls: ['https://cdn.example.com/a.png'], durationSeconds: 5 } }] };
const unpriced = { mode: 'hybrid', rows: ['a', 'b'], shared: { model: 'bytedance-seedream-v3', prompt: 'hero' } };

function fakeClient() {
  const summaryOf = (plan) => { const r = buildPlanFromRequest(plan, 'user_1'); if (!r.ok) throw new Error(r.message); return r.summary; };
  return {
    previewSpend: vi.fn(async (plan) => ({ ok: true, plan: summaryOf(plan), maxSpendUsdLimit: 100 })),
    approveSpend: vi.fn(async (plan, extra) => ({ ok: true, authorization: { maxSpendUsd: extra.maxSpendUsd, maxJobs: summaryOf(plan).jobCount, planHash: extra.planHash }, signature: 's', plan: summaryOf(plan) })),
  };
}

beforeEach(() => cleanup());

describe('PostmillApprovalDialog (spend)', () => {
  test('shows the server estimate and "Approve spend up to $N for M jobs"; approving sends the shown plan hash and limit', async () => {
    const client = fakeClient();
    const onApproved = vi.fn();
    render(<PostmillApprovalDialog open kind="spend" plan={priced} client={client} onCancel={() => {}} onApproved={onApproved} />);
    expect(await screen.findByText(/Estimated total \$0\.20 for 2 jobs/)).toBeTruthy();
    const btn = screen.getByRole('button', { name: 'Approve spend up to $0.20 for 2 jobs' });
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    await waitFor(() => expect(onApproved).toHaveBeenCalledTimes(1));
    expect(client.approveSpend.mock.calls[0][1]).toMatchObject({ maxSpendUsd: 0.2, planHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(client.approveSpend.mock.calls[0][1].acceptUnpriced).toBeUndefined();
  });

  test('unknown prices are flagged; Approve stays disabled until a limit is typed and the unpriced box is ticked', async () => {
    const client = fakeClient();
    render(<PostmillApprovalDialog open kind="spend" plan={unpriced} client={client} onCancel={() => {}} onApproved={() => {}} />);
    expect((await screen.findAllByText('Price unknown')).length).toBeGreaterThan(0);
    expect(screen.getByRole('alert').textContent).toMatch(/Price unknown for bytedance-seedream-v3/);
    const approve = screen.getByRole('button', { name: /Approve spend up to/ });
    expect(approve.disabled).toBe(true);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5' } });
    expect(screen.getByRole('button', { name: 'Approve spend up to $5.00 for 1 job' }).disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox'));
    const ok = screen.getByRole('button', { name: 'Approve spend up to $5.00 for 1 job' });
    expect(ok.disabled).toBe(false);
    fireEvent.click(ok);
    await waitFor(() => expect(client.approveSpend).toHaveBeenCalledTimes(1));
    expect(client.approveSpend.mock.calls[0][1]).toMatchObject({ maxSpendUsd: 5, acceptUnpriced: true });
  });

  test('a limit below the estimate cannot be approved', async () => {
    render(<PostmillApprovalDialog open kind="spend" plan={priced} client={fakeClient()} onCancel={() => {}} onApproved={() => {}} />);
    await screen.findByText(/Estimated total/);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '0.05' } });
    expect(screen.getByRole('button', { name: /Approve spend up to/ }).disabled).toBe(true);
  });

  test('when the server says the plan changed, the new price is shown and nothing is approved', async () => {
    const client = fakeClient();
    client.approveSpend.mockRejectedValueOnce(Object.assign(new Error('The plan changed'), { code: 'plan_changed', details: { plan: buildPlanFromRequest({ ...priced, requests: priced.requests.slice(0, 1) }, 'user_1').summary } }));
    const onApproved = vi.fn();
    render(<PostmillApprovalDialog open kind="spend" plan={priced} client={client} onCancel={() => {}} onApproved={onApproved} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Approve spend up to $0.20 for 2 jobs' }));
    expect(await screen.findByText(/The price changed/)).toBeTruthy();
    expect(screen.getByText(/Estimated total \$0\.10 for 1 job/)).toBeTruthy();
    expect(onApproved).not.toHaveBeenCalled();
  });
});
