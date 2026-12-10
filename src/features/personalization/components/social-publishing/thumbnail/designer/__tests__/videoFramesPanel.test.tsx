import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import VideoFramesPanel from '../VideoFramesPanel'

describe('VideoFramesPanel', () => {
  it('shows an empty state and offers choosing a video', () => {
    render(<VideoFramesPanel onUseBackground={vi.fn()} onUsePicture={vi.fn()} onUseForGif={vi.fn()} />)
    expect(screen.getByText(/No video yet/)).toBeTruthy()
    expect(screen.getByLabelText('Choose a video')).toBeTruthy()
    expect(screen.queryByText('Use the current video')).toBeNull()
  })
  it('offers the current video when the app has one', () => {
    render(<VideoFramesPanel videoUrl="blob:x" onUseBackground={vi.fn()} onUsePicture={vi.fn()} onUseForGif={vi.fn()} />)
    expect(screen.getByText('Use the current video')).toBeTruthy()
  })
})
