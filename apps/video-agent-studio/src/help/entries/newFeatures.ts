import type { HelpEntries } from '../types';

/**
 * Controls added with the upstream sync: multi-agent review plans, change review, network import,
 * planar tracking and screen replacement, motion tracking and speech auditioning.
 */
export const NEW_FEATURES_HELP: HelpEntries = {
  // ── Multi-agent review plan (TeamReview) ────────────────────────────────────
  'multi-agent edit plan': { what: 'The plan a team of specialist agents proposed for your timeline: copy, layout, picture, sound and pacing.', how: 'Read each group, untick any edit you do not want, then press Apply checked. One undo reverts all of it.' },
  'team plan': { what: 'The edits the review agents agreed on, grouped by specialist.', how: 'Open a group to see each edit, untick what you do not want, then apply the rest.' },
  'editing brief': { what: 'The goal the agents were given for this review.', how: 'Read it to check the agents understood you. If it is wrong, ask for a new review in chat with a clearer request.' },
  'selected clips only': { what: 'Limits the review to the clips you have selected.', how: 'Select clips on the timeline first, then tick this so the other clips are left alone.' },
  'clips in scope': { what: 'The clips the agents are allowed to change.', how: 'Check this list before applying. Change the selection and ask for a new review to widen or narrow it.' },
  'copy$': { what: 'Edits to on-screen words: titles, captions and wording.', how: 'Untick any wording change you do not want.' },
  'layout$': { what: 'Edits to where things sit on the frame.', how: 'Untick a move or resize you do not want.' },
  'source frames': { what: 'Edits that change which part of the picture is used.', how: 'Untick a crop, trim or reframe you do not want.' },
  'source audio': { what: 'Edits to the sound that came with your clips.', how: 'Untick any volume or cleanup change you do not want.' },
  'mix$': { what: 'Edits that balance voice, music and effects against each other.', how: 'Untick a level change you do not want. Gain is in decibels: negative is quieter.' },
  'pacing & trims': { what: 'Edits that tighten the timing by trimming and moving clips.', how: 'Untick a trim you do not want. Trims close up the gap unless the edit says later clips stay in place.' },
  'stop role': { what: 'Stops one specialist agent that is still working.', how: 'Press it if one role is taking too long. The other roles keep going.' },
  'retry role': { what: 'Runs one specialist agent again after it failed or timed out.', how: 'Press it on the role that failed. The rest of the plan is kept.' },
  'select all': { what: 'Ticks every edit in the plan.', how: 'Press it, then untick the few you want to skip.' },
  'clear selection': { what: 'Unticks every edit in the plan.', how: 'Press it, then tick only the edits you want.' },
  'apply checked': { what: 'Applies every ticked edit to the timeline in one step.', how: 'Tick what you want and press it. One undo takes all of it back.' },
  'gain (db)': { what: 'How much louder or quieter this edit makes the audio, in decibels.', how: 'Change the number before applying. Negative is quieter, positive is louder.' },
  'font size': { what: 'The text size this edit would use.', how: 'Change the number before applying.' },
  'trim end to length': { what: 'Shortens the clip to the length you give and leaves later clips where they are.', how: 'Type the length in seconds. This leaves a gap after the clip, so close it up if you do not want one.' },

  // ── Change review (Agent change log) ────────────────────────────────────────
  'change location': { what: 'Jumps the preview to where the agent changed the timeline.', how: 'Press it to move the playhead to the change, then compare Before and After.' },
  'before$': { what: 'Shows the timeline as it was before the agent edited it.', how: 'Press it, then press After to compare.' },
  'after$': { what: 'Shows the timeline with the agent\u2019s edits.', how: 'Press it, then press Before to compare.' },

  'stop comparison': { what: 'Stops playing the before or after version.', how: 'Press it to go back to the normal preview.' },

  // ── Network and cloud import ────────────────────────────────────────────────
  'nas, smb and cloud drives': { what: 'Brings in media from a network drive or a direct cloud link.', how: 'Choose a file or folder from a mounted share, or paste a direct link, then import.' },
  'choose file': { what: 'Picks one file from your computer or a mounted network drive.', how: 'Press it and pick the file. It is copied into the project.' },
  'import folder': { what: 'Imports every supported media file in a folder, including network shares.', how: 'Press it and pick a folder. Large folders take a while, and you can cancel.' },
  'direct cloud media url': { what: 'Downloads a media file from a direct HTTPS link.', how: 'Paste a link that points straight at the file, not at a web page, then press Download and import.' },
  'download and import': { what: 'Downloads the file from the link and adds it to your media pool.', how: 'Press it once the link is pasted. A progress bar shows the download.' },

  // ── Planar tracking and screen replacement ──────────────────────────────────
  'replacement image or video': { what: 'The picture or clip that will replace the screen in your footage. It loops and is muted.', how: 'Press Choose file and pick an image or video that has the same shape as the screen.' },
  'adjust$': { what: 'Lets you move the four corner handles that mark the screen.', how: 'Drag each corner to a corner of the screen in the first frame. Corners must not cross or sit too close.' },
  'track and preview': { what: 'Follows the screen through the shot and shows the replacement on it.', how: 'Press it after placing the corners. Watch the preview for slipping, then adjust and track again if needed.' },
  'apply replacement': { what: 'Writes the tracked screen replacement onto the timeline.', how: 'Press it when the preview looks right. One undo takes it all back.' },
  'planar tracking and screen replacement': { what: 'Replaces a flat screen in your footage, such as a phone or monitor, with your own picture or video.', how: 'Select a clip, mark the four corners of the screen, track it, then apply.' },

  // ── Motion tracking ─────────────────────────────────────────────────────────
  'apply mode': { what: 'Chooses what the tracking result does to the clip.', how: 'Pick Follow to attach something to the moving object, or Stabilize to remove camera shake.' },
  'stabilize the selected video': { what: 'Uses the tracked motion to steady shaky footage.', how: 'Select a clip, draw a box on something that should stay still, and analyze.' },
  'minimum confidence': { what: 'How sure the tracker must be before it keeps a point.', how: 'Raise it to ignore doubtful points, or lower it if tracking stops too early.' },
  'start analysis': { what: 'Starts tracking the box you drew through the clip. It runs on this computer and nothing is uploaded.', how: 'Draw a box around the target in the frame, then press it.' },
  'analyze again': { what: 'Runs the tracking again with the current box and settings.', how: 'Adjust the box or the confidence, then press it.' },
  'cancel tracking': { what: 'Stops the tracking that is running.', how: 'Press it if tracking is taking too long. Nothing is applied.' },
  'apply keyframes': { what: 'Writes the tracked movement onto the clip as keyframes.', how: 'Press it when the result looks right. One undo removes all of them.' },

  // ── Media pool actions ──────────────────────────────────────────────────────
  'upload from phone': { what: 'Sends clips from your phone into this project.', how: 'Open the link or scan the code on your phone, pick the clips, and they appear in the pool.' },
  'add solid color': { what: 'Adds a plain colour clip you can use as a background.', how: 'Press it and pick a colour. Drag the clip onto the timeline.' },
  'new folder': { what: 'Creates a folder in the media pool.', how: 'Press it, name the folder, then drag media into it.' },
  'cancel import': { what: 'Stops an import that is still running.', how: 'Press it to cancel. Files that already started will finish.' },

  // ── Speech audition ─────────────────────────────────────────────────────────
  'close cuts': { what: 'Plays the join where a cut was closed so you can hear whether it sounds natural.', how: 'Listen to the join. If it clicks or sounds abrupt, adjust the cut padding.' },
};
