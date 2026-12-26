// @vitest-environment jsdom
// The Progress panel stays mounted while another tab is shown, so a call finished meanwhile must appear when the tab is opened again.
import { describe, it, expect, afterEach } from 'vitest';
import { screen, waitFor, cleanup } from '@testing-library/react';
import 'fake-indexeddb/auto';
import { mountSmartSalesPanel } from '../mountSmartSales';
import { SmartSalesStorage } from '../Storage';

afterEach(() => { cleanup(); document.body.innerHTML = ''; });

describe('Progress tab reads again each time it is shown', () => {
  it('shows "No practice calls yet", then the call saved afterwards once the tab is shown again, then empty after it is deleted', async () => {
    const customerId = 'user_progress_refresh';
    const host = document.createElement('div');
    document.body.appendChild(host);
    const handle = mountSmartSalesPanel('dashboard', host, { customerId });
    await screen.findByText(/No practice calls yet/);

    const storage = new SmartSalesStorage(customerId);
    await storage.saveSession({ id: 's1', startedAt: Date.now() - 60_000, endedAt: Date.now(), mode: 'free', industryId: 'dentists', objectionId: 'too-expensive', difficulty: 'medium', outcome: 'followup', overall: 72 });
    // Still the stale view until the page shows the tab again.
    expect(screen.queryByText(/No practice calls yet/)).not.toBeNull();

    handle.update({ shown: 1 });
    await waitFor(() => expect(screen.queryByText(/No practice calls yet/)).toBeNull());

    await storage.deleteSession('s1');
    handle.update({ shown: 2 });
    await screen.findByText(/No practice calls yet/);
  });
});
