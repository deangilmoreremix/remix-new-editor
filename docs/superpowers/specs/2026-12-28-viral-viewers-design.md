# Viral feed viewers (Smart Video Viral and GO-Viral) - design

Status: proposed, awaiting approval.

## Intent
Clicking any picture or video in either Viral feed opens a viewer that matches the finished viewer-parity design.

## Design
- **Videos:** the existing viewer (shared player on the left, details and actions on the right). No new video player.
- **Images:** the same two-column frame with every button of the video viewer. Meaning on a still image:
  - Play, skip back/forward, loop, speed, scrubber: a slideshow through the current list (speed = seconds per image).
  - Captions / CC: show the prompt as a caption over the image.
  - Improve Picture, Info, Zoom & View, Auto (shape), Advanced (capture, share, bookmarks): act on the image.
  - Mini player and picture in picture: float the image. Picture in picture must be tested; images hosted elsewhere may block it.
  - Mute, volume, sound, waveform: shown greyed out, since an image has no sound.
  - Items with several images also show them as a strip.
- **Full screen:** the viewer (image and video) fills the screen with its controls; Esc or the same button returns.
- **Right panel (both):** title, author, model, date, prompt, Copy prompt, Create This Style,
  Personalize This Demo, Source, More like this.
- **Opening:** the whole card and the trending row open the viewer. Card buttons keep their current behaviour.
- **Previous/next:** follows the list as currently filtered and sorted. Stacked layout on phones.
- **Site styling:** each site keeps its own accent and panel style.
- No Download or Publish on feed items: they are other creators' posts (builder's call, open to change).

## Approaches considered
- A, two-column Library layout (chosen for video; proposed for images): everything visible, mostly reuse.
- B, full-screen with a pull-up drawer: bigger media, hides the prompt, more new work.
- C, only connect the clicks: quickest, sites stay different, no image tools.

## What it touches
- Smart Video Viral (`src/components/SmartVideoViral.js`): connect card clicks; the play button stops accepting clicks
  once autoplay starts; text ids are read with `parseInt`, which breaks several buttons. Fix both.
- Shared viewer (`PreviewMediaModal.jsx`, one copy in each repo): picture and view tools are video-only today and
  need to work on images.
- `MediaDetailView.js` (smartvid) and `GoAiViralStudio.tsx` (GO); GO reuses the Library viewer's layout.

## Not included
Library and other studios' image viewing. Changes to the video player itself.
