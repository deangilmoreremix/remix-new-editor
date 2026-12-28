/** Maps a video template + typed props + brand to what Remotion's Player / web renderer needs. */
import type { BrandSlots } from '../visual/brandSlots'
import { StoryboardVideo, type StoryboardVideoProps } from './StoryboardVideo'
import { buildStoryboard, type Storyboard, type VideoFormat, type VideoId, type VideoPropsMap } from './storyboard'

export interface BizComposition {
  id: string
  component: typeof StoryboardVideo
  inputProps: StoryboardVideoProps
  width: number
  height: number
  fps: number
  durationInFrames: number
  storyboard: Storyboard
}

export function compositionFor<K extends VideoId>(id: K, props: VideoPropsMap[K], brand: BrandSlots, format: VideoFormat = 'landscape'): BizComposition {
  const storyboard = buildStoryboard(id, props, format)
  return {
    id: `biz-${id}`, component: StoryboardVideo, inputProps: { storyboard, brand },
    width: storyboard.width, height: storyboard.height, fps: storyboard.fps, durationInFrames: Math.max(1, storyboard.durationInFrames), storyboard,
  }
}
