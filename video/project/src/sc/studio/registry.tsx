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
import { ANIMATE_ITEMS } from './reels/AnimateReel';
import { IMAGETOIMAGE_ITEMS } from './reels/ImagetoimageReel';
import { IMAGETOVIDEO_ITEMS } from './reels/ImagetovideoReel';
import { TEXTTOIMAGE_ITEMS } from './reels/TexttoimageReel';
import { TEXTTOVIDEO_ITEMS } from './reels/TexttovideoReel';
import { VIDEOTOVIDEO_ITEMS } from './reels/VideotovideoReel';
import { MOTIONDIRECTOR_ITEMS } from './reels/MotiondirectorReel';
import { CINEMATEMPLATES_ITEMS } from './reels/CinematemplatesReel';
import { PHOTO_ITEMS } from './reels/PhotoReel';
import { PRODUCTSHOT_ITEMS } from './reels/ProductshotReel';
import { UPSCALE_ITEMS } from './reels/UpscaleReel';
import { ASSETEDITOR_ITEMS } from './reels/AsseteditorReel';
import { AUDIO_ITEMS } from './reels/AudioReel';
import { VIDEOTOOLS_ITEMS } from './reels/VideotoolsReel';
import { VIDEORENDER_ITEMS } from './reels/VideorenderReel';
import { TIMELINE_ITEMS } from './reels/TimelineReel';
import { WATERMARK_ITEMS } from './reels/WatermarkReel';
import { RECORDER_ITEMS } from './reels/RecorderReel';
import { CAMPAIGN_ITEMS } from './reels/CampaignReel';
import { BRAND_ITEMS } from './reels/BrandReel';
import { BRANDNA_ITEMS } from './reels/BrandnaReel';
import { FINDBRAND_ITEMS } from './reels/FindbrandReel';
import { LEADFINDER_ITEMS } from './reels/LeadfinderReel';
import { OUTREACH_ITEMS } from './reels/OutreachReel';
import { PERSONALIZER_ITEMS } from './reels/PersonalizerReel';
import { SCHEDULER_ITEMS } from './reels/SchedulerReel';
import { VIRAL_ITEMS } from './reels/ViralReel';
import { ZACKD_ITEMS } from './reels/ZackdReel';
import { LIBRARY_ITEMS } from './reels/LibraryReel';
import { CONTENTLIB_ITEMS } from './reels/ContentlibReel';
import { ACADEMY_ITEMS } from './reels/AcademyReel';
import { EXPLORE_ITEMS } from './reels/ExploreReel';
import { APPS_ITEMS } from './reels/AppsReel';

export const STUDIO_REELS: { id: string; items: StudioItem[] }[] = [
  { id: 'video', items: VIDEO_ITEMS }, { id: 'image', items: IMAGE_ITEMS }, { id: 'cinema', items: CINEMA_ITEMS }, { id: 'director', items: DIRECTOR_ITEMS },
  { id: 'storyboard', items: STORYBOARD_ITEMS }, { id: 'edit', items: EDIT_ITEMS }, { id: 'character', items: CHARACTER_ITEMS }, { id: 'influencer', items: INFLUENCER_ITEMS },
  { id: 'avatar', items: AVATAR_ITEMS }, { id: 'lipsync', items: LIPSYNC_ITEMS }, { id: 'aivfx', items: AIVFX_ITEMS }, { id: 'effects', items: EFFECTS_ITEMS },
  { id: 'workbench', items: WORKBENCH_ITEMS }, { id: 'templates', items: TEMPLATES_ITEMS }, { id: 'videoagent', items: VIDEOAGENT_ITEMS },
  { id: 'animate', items: ANIMATE_ITEMS }, { id: 'imagetoimage', items: IMAGETOIMAGE_ITEMS }, { id: 'imagetovideo', items: IMAGETOVIDEO_ITEMS }, { id: 'texttoimage', items: TEXTTOIMAGE_ITEMS }, { id: 'texttovideo', items: TEXTTOVIDEO_ITEMS }, { id: 'videotovideo', items: VIDEOTOVIDEO_ITEMS }, { id: 'motiondirector', items: MOTIONDIRECTOR_ITEMS }, { id: 'cinematemplates', items: CINEMATEMPLATES_ITEMS }, { id: 'photo', items: PHOTO_ITEMS }, { id: 'productshot', items: PRODUCTSHOT_ITEMS }, { id: 'upscale', items: UPSCALE_ITEMS }, { id: 'asseteditor', items: ASSETEDITOR_ITEMS }, { id: 'audio', items: AUDIO_ITEMS }, { id: 'videotools', items: VIDEOTOOLS_ITEMS }, { id: 'videorender', items: VIDEORENDER_ITEMS }, { id: 'timeline', items: TIMELINE_ITEMS }, { id: 'watermark', items: WATERMARK_ITEMS }, { id: 'recorder', items: RECORDER_ITEMS }, { id: 'campaign', items: CAMPAIGN_ITEMS }, { id: 'brand', items: BRAND_ITEMS }, { id: 'brandna', items: BRANDNA_ITEMS }, { id: 'findbrand', items: FINDBRAND_ITEMS }, { id: 'leadfinder', items: LEADFINDER_ITEMS }, { id: 'outreach', items: OUTREACH_ITEMS }, { id: 'personalizer', items: PERSONALIZER_ITEMS }, { id: 'scheduler', items: SCHEDULER_ITEMS }, { id: 'viral', items: VIRAL_ITEMS }, { id: 'zackd', items: ZACKD_ITEMS }, { id: 'library', items: LIBRARY_ITEMS }, { id: 'contentlib', items: CONTENTLIB_ITEMS }, { id: 'academy', items: ACADEMY_ITEMS }, { id: 'explore', items: EXPLORE_ITEMS }, { id: 'apps', items: APPS_ITEMS },
];
export const StudioReelComp: React.FC<{ id: string; bgm: boolean }> = ({ id, bgm }) => <StudioFilm items={STUDIO_REELS.find((r) => r.id === id)!.items} bgm={bgm} bgmFromBeat={0} />;
export const reelDuration = (id: string) => studioFrames(STUDIO_REELS.find((r) => r.id === id)!.items);
