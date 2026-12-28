// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import 'fake-indexeddb/auto';
import { mountSmartSalesPanel, type KeyState } from '../mountSmartSales';

const base: KeyState = { status: 'unknown', mask: null, saved: true, busy: '', message: '' };
afterEach(() => { cleanup(); document.body.innerHTML = ''; });

const mount = async (props: Record<string, unknown>) => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const handle = mountSmartSalesPanel('settings', host, { customerId: 'user_settings', ...props } as never);
  await screen.findByText('Advanced AI key');
  return handle;
};

describe('Settings tab: Advanced AI workspace and key', () => {
  it('opens the original workspace screens through the page and lists the four links', async () => {
    const onOpenHosted = vi.fn();
    await mount({ keyState: base, onOpenHosted });
    for (const id of ['team', 'company', 'offer', 'account']) expect(document.querySelector(`[data-open-hosted="${id}"]`)).not.toBeNull();
    fireEvent.click(document.querySelector('[data-open-hosted="team"]') as HTMLElement);
    expect(onOpenHosted).toHaveBeenCalledWith('team');
  });

  it('shows only the masked key and the connection state, and can remove it only when connected', async () => {
    const onRemoveKey = vi.fn();
    const handle = await mount({ keyState: { ...base, status: 'connected', mask: 'sk-p…abcd' }, onRemoveKey, onCheckKey: vi.fn() });
    expect(screen.getByTestId('key-status').textContent).toContain('Connected');
    expect(screen.getByTestId('key-status').textContent).toContain('sk-p…abcd');
    fireEvent.click(screen.getByRole('button', { name: 'Remove from Advanced AI' }));
    expect(onRemoveKey).toHaveBeenCalledTimes(1);
    handle.update({ keyState: { ...base, status: 'missing' } });
    await screen.findByText('Not connected');
    expect((screen.getByRole('button', { name: 'Remove from Advanced AI' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('asks the customer to save a key first when none is saved, without contacting the server', async () => {
    const onCheckKey = vi.fn();
    await mount({ keyState: { ...base, saved: false }, onCheckKey, onOpenApiSettings: vi.fn() });
    expect(screen.getByText(/You have not saved an OpenAI key yet/)).toBeTruthy();
    expect(onCheckKey).not.toHaveBeenCalled();
  });

  it('lists the modes that need no key', async () => {
    await mount({ keyState: base });
    for (const m of ['Free Practice', 'Local AI', 'Academy', 'Library', 'Progress']) expect(screen.getAllByText(m).length).toBeGreaterThan(0);
    expect(screen.getByText('Uses your OpenAI key')).toBeTruthy();
  });
});
