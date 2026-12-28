// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MyTemplates, { latestPerName } from '../MyTemplates';
import { createProject, addLayer, makeTextLayer } from '../model';
import type { SavedDesign } from '../personalized';

const design = (name: string, at: number, text: string): SavedDesign => {
  let project = createProject(1280, 720, {});
  project = addLayer(project, makeTextLayer(project, 'headline', text));
  return { id: `${name}-${at}`, name, at, width: 1280, height: 720, project };
};

vi.mock('../personalized', async (orig) => {
  const real = await orig<typeof import('../personalized')>();
  return { ...real, listDesigns: vi.fn() };
});
import { listDesigns } from '../personalized';

describe('latestPerName', () => {
  it('keeps the newest version of each name, newest first', () => {
    const out = latestPerName([design('A', 1, 'x'), design('B', 5, 'y'), design('A', 3, 'z')]);
    expect(out.map((d) => `${d.name}@${d.at}`)).toEqual(['B@5', 'A@3']);
  });
});

describe('MyTemplates', () => {
  it('shows an empty state with how to add one', async () => {
    (listDesigns as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    render(<MyTemplates onOpen={() => {}} />);
    expect(await screen.findByTestId('my-templates-empty')).toBeTruthy();
  });

  it('opens a saved design with its fields intact', async () => {
    (listDesigns as ReturnType<typeof vi.fn>).mockResolvedValue([design('Intro', 9, 'Hi {{firstName}}')]);
    const onOpen = vi.fn();
    render(<MyTemplates onOpen={onOpen} />);
    fireEvent.click(await screen.findByTestId('my-template-Intro'));
    await waitFor(() => expect(onOpen).toHaveBeenCalled());
    expect((onOpen.mock.calls[0][0].layers[0] as { text: string }).text).toBe('Hi {{firstName}}');
    expect(screen.getByText(/· fields/)).toBeTruthy();
  });
});
