import React from 'react';
import { StudioFilm, StudioItem, studioFrames } from './StudioFilm';
import { VIDEO_ITEMS } from './reels/VideoReel';
import { IMAGE_ITEMS } from './reels/ImageReel';
import { CINEMA_ITEMS } from './reels/CinemaReel';
import { DIRECTOR_ITEMS } from './reels/DirectorReel';
import { STORYBOARD_ITEMS } from './reels/StoryboardReel';
import { EDIT_ITEMS } from './reels/EditReel';
import { CHARACTER_ITEMS } from './reels/CharacterReel';
import { INFLUENCER_ITEMS } from './reels/InfluencerReel';
import { AVATAR_ITEMS } from './reels/AvatarReel';
import { LIPSYNC_ITEMS } from './reels/LipsyncReel';
import { AIVFX_ITEMS } from './reels/AivfxReel';
import { EFFECTS_ITEMS } from './reels/EffectsReel';
import { WORKBENCH_ITEMS } from './reels/WorkbenchReel';
import { TEMPLATES_ITEMS } from './reels/TemplatesReel';
import { VIDEOAGENT_ITEMS } from './reels/VideoagentReel';

export const STUDIO_REELS: { id: string; items: StudioItem[] }[] = [
  { id: 'video', items: VIDEO_ITEMS }, { id: 'image', items: IMAGE_ITEMS }, { id: 'cinema', items: CINEMA_ITEMS }, { id: 'director', items: DIRECTOR_ITEMS },
  { id: 'storyboard', items: STORYBOARD_ITEMS }, { id: 'edit', items: EDIT_ITEMS }, { id: 'character', items: CHARACTER_ITEMS }, { id: 'influencer', items: INFLUENCER_ITEMS },
  { id: 'avatar', items: AVATAR_ITEMS }, { id: 'lipsync', items: LIPSYNC_ITEMS }, { id: 'aivfx', items: AIVFX_ITEMS }, { id: 'effects', items: EFFECTS_ITEMS },
  { id: 'workbench', items: WORKBENCH_ITEMS }, { id: 'templates', items: TEMPLATES_ITEMS }, { id: 'videoagent', items: VIDEOAGENT_ITEMS },
];
export const StudioReelComp: React.FC<{ id: string; bgm: boolean }> = ({ id, bgm }) => <StudioFilm items={STUDIO_REELS.find((r) => r.id === id)!.items} bgm={bgm} bgmFromBeat={0} />;
export const reelDuration = (id: string) => studioFrames(STUDIO_REELS.find((r) => r.id === id)!.items);
