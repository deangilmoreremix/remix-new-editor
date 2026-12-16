// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import React from 'react';

vi.mock('../../../studio/retargetAction.js', () => ({ retargetFor: vi.fn() }));
vi.mock('../../../studio/landingPageAction.js', () => ({ openLandingPageFor: vi.fn() }));
import GenerationsPanel from '../GenerationsPanel';

afterEach(cleanup);
const job = (over = {}) => ({ id: 'j1', status: 'completed', modelId: 'm', modelName: 'Model', input: { prompt: 'p' }, output: 'https://cdn.example.com/out.mp4', outputType: 'video', createdAt: Date.now(), ...over });

describe('SmartVideoStudio generations use the shared viewer for videos', () => {
  it('shows a finished video in the viewer, with a real <video> carrying the same src', () => {
    const { container } = render(React.createElement(GenerationsPanel, { jobs: [job()] }));
    expect(container.querySelector('.generation-card-preview [aria-label="Generated video"] .pm-root')).not.toBeNull();
    expect(container.querySelector('.generation-card-preview video').getAttribute('src')).toBe('https://cdn.example.com/out.mp4');
  });
  it('leaves images and audio as they were', () => {
    const { container } = render(React.createElement(GenerationsPanel, { jobs: [job({ id: 'i', output: 'https://cdn.example.com/a.png', outputType: 'image' }), job({ id: 'a', output: 'https://cdn.example.com/a.mp3', outputType: 'audio' })] }));
    expect(container.querySelector('.generation-card-preview img')).not.toBeNull();
    expect(container.querySelector('.generation-card-preview audio')).not.toBeNull();
    expect(container.querySelector('.pm-root')).toBeNull();
  });
});
