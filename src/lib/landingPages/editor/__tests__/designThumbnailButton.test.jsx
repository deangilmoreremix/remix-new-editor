import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PageContext } from '../context.js';
import { imageField } from '../ImageField.jsx';

const open = vi.fn();
vi.mock('../../../../components/thumbnail-free/designerDialog.js', () => ({ openThumbnailDesigner: (...a) => open(...a) }));

const Inner = ({ label, kind, value, onChange }) => imageField(label, kind).render({ value, onChange, name: 'slotImage' });
const Field = ({ label, kind, value = '', onChange = () => {} }) => (
  <PageContext.Provider value={{ page: { title: 'For Priya', video_url: 'https://v.example/a.mp4' }, tokens: {}, handlers: {}, preview: true, getStyle: () => null, getTray: () => [] }}>
    <Inner label={label} kind={kind} value={value} onChange={onChange} />
  </PageContext.Provider>
);

beforeEach(() => { open.mockReset(); localStorage.clear(); });

describe('Design a thumbnail beside the video-slot picture', () => {
  it('is offered for the video slot picture and puts the saved picture in the field', async () => {
    open.mockResolvedValue({ url: 'https://cdn.example/t.png', project: { layers: [] } });
    const onChange = vi.fn();
    render(<Field label="Picture in the video slot (e.g. a personalized image)" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Design a thumbnail' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('https://cdn.example/t.png'));
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ source: 'video-pages', videoUrl: 'https://v.example/a.mp4', headline: 'For Priya', initialProject: null }));
  });

  it('reopens the editable design when the current picture was made here', async () => {
    const { rememberThumbProject } = await import('../../../../components/thumbnail-free/thumbProjects.js');
    rememberThumbProject('https://cdn.example/t.png', { layers: [{ id: 'a' }] });
    open.mockResolvedValue(null);
    const onChange = vi.fn();
    render(<Field label="Picture in the video slot" value="https://cdn.example/t.png" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit / redesign thumbnail' }));
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(open.mock.calls[0][0].initialProject).toEqual({ layers: [{ id: 'a' }] });
    expect(onChange).not.toHaveBeenCalled();           // closed without a picture: the field keeps its value
  });

  it('shows a message and keeps the old picture when the designer fails', async () => {
    open.mockRejectedValue(new Error('chunk failed'));
    const onChange = vi.fn();
    render(<Field label="Picture in the video slot" value="https://old.example/x.png" onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit / redesign thumbnail' }));
    await waitFor(() => expect(document.querySelector('[data-design-error]').textContent).toBe('chunk failed'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('is not offered for ordinary image fields or video fields', () => {
    const { unmount } = render(<Field label="Logo image" />);
    expect(screen.queryByRole('button', { name: /thumbnail/i })).toBeNull();
    unmount();
    render(<Field label="Video you made" kind="video" />);
    expect(screen.queryByRole('button', { name: /thumbnail/i })).toBeNull();
  });
});
