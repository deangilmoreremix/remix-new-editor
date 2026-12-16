// Rich content for the Timeline Editor lesson (see extraCatalog.js). Written from the Timeline Editor guide
// (src/data/askKb/timeline.json): the same explanations the guide page and the landing section show, so the three
// never disagree. The "See" tab adds the demo clips from src/data/timelineClips.json, one section per clip.
import { TIMELINE_LESSON_ID } from '../extraCatalog.js';

export const LESSONS_16 = [
  {
    id: TIMELINE_LESSON_ID,
    slug: TIMELINE_LESSON_ID,
    order: 4.5,
    title: 'Editing with the Timeline Editor',
    summary: 'A feature-by-feature tour of the Timeline Editor, with a short screen recording of each feature in use.',
    time: '~30 minutes',
    prerequisites: [],
    problem:
      'Generating clips is only half of making a video. The film is made in the editor: cutting clips, adding names and titles, putting a form in front of viewers, adding captions and exporting. The Timeline Editor does all of that in one place, and each feature is easiest to learn by watching it used once.',
    concept: [
      'Create a project in the Project Manager, add your video, and place it on the timeline from the Edit tab.',
      'The tool sidebar has the Blade (split), Ripple Trim, Roll Trim, Slip and Slide tools, plus Mask, Music, Fill Gap and Extend.',
      'Lower thirds put a name and title bar over the video, with a template, style and in and out animation.',
      'A Lead Generator is an opt-in form inside the video. A List Builder is an email gate at the very start.',
      'Other overlays (call-to-action button, Smart Text, stickers, hotspots, pauses, loops, choose-your-path questions) make the video interactive.',
      'The Library holds animations, effects, transitions, colour looks, sound effects and stock media.',
      'The clip properties panel (Show inspector) has captions, effects, blend modes, zoom, position and keyframes.',
      'The Export tab sets the format, aspect ratio and bitrate; Publish shares the video, collects leads and emails contacts.',
    ],
    doIt: [
      'Open the Timeline Editor, choose New project, type a name, then open the Edit tab and add your video.',
      'Split the clip with the Blade tool, then go back to the Selection tool.',
      'Add a Lower Third from Add to timeline, then type the speaker name and title and set its start and end seconds.',
      'Add a Lead Generator form or a List Builder gate, then write the headline, button text and success message.',
      'Select the clip, choose Show inspector, and import or generate captions.',
      'Open the Library and add one animation, one effect and one sound effect.',
      'Open Export, choose the format and aspect ratio, and review the settings before you render.',
    ],
    launchIt: [
      'Publish the video and share its link, so the lead form or list builder collects names and emails.',
      'Open the Leads view to see who filled in the form, and email your contacts from Publish.',
      'Use the Analytics tab to see plays and watch time for the published video.',
    ],
    exercises: [
      'Make a 30-second video with a lower third in the first five seconds and a lead form near the end.',
      'Add captions and compare the video with the sound off.',
      'Add a list builder gate and open the preview as a viewer would: fill in the email box to start the video.',
    ],
    relatedTemplateIds: [],
    relatedAssetIds: [],
  },
];
