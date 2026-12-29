// @vitest-environment jsdom
// D3: a business saved through the Video Pages bridge (smartvideo_clients / the account route) is listed in the Personalizer hub,
// and the hub's own local clients are kept.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { clientProfileStore } from '../clientProfileStore.js';
import { saveProfileToClients } from '../../../shared/profileBridge/savedProfileStore';
import { beamToVideoPages } from '../../../shared/profileBridge/profileBridge';
import { createClient, importClients, loadClients } from '../../../features/personalization/shared/personalization/clientProfile';

const vp = () => beamToVideoPages({ name: 'Acme Dental' }, { website: 'https://acme.example', savedAt: '2026-12-01T00:00:00.000Z' });
const rehydrate = () => { clientProfileStore.setState({ clients: [], currentClientId: null, hydrated: false }); clientProfileStore.hydrate(); };

describe('hub shows account-saved clients (D3)', () => {
  beforeEach(() => { localStorage.clear(); rehydrate(); });

  it('lists a bridge-saved business on hydrate and keeps existing local clients', () => {
    localStorage.setItem('remix_personalization_clients_v1', JSON.stringify([{ id: 'hub-1', name: 'Local Cafe', updatedAt: '2026-12-01T00:00:00Z' }]));
    saveProfileToClients('user_1', vp());
    rehydrate();
    const names = clientProfileStore.getClients().map((c) => c.businessName || c.name);
    expect(names).toEqual(expect.arrayContaining(['Local Cafe', 'acme.example']));
  });

  it('syncFromAccount pulls the account copy first, then lists it; another owner is never shown', async () => {
    const pull = vi.fn(async () => {
      const mine = createClient({ name: 'From account', website: 'https://acct.example' });
      const other = createClient({ name: 'Other owner', website: 'https://other.example', savedProfile: { ownerId: 'user_2', host: 'other.example' } });
      expect(loadClients()).toHaveLength(2); void mine; void other;
      return { state: 'synced', changed: true };
    });
    const added = await clientProfileStore.syncFromAccount('user_1', { pull });
    expect(pull).toHaveBeenCalledWith('user_1');
    expect(added).toBe(1);
    expect(clientProfileStore.getClients().map((c) => c.name)).toEqual(['From account']);
  });

  it('removing a client in the hub forgets it everywhere, so it does not come back', () => {
    saveProfileToClients('user_1', vp());
    rehydrate();
    const id = clientProfileStore.getClients()[0].id;
    clientProfileStore.removeClient(id);
    rehydrate();
    expect(clientProfileStore.getClients()).toHaveLength(0);
    importClients([]);
  });
});
