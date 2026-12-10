// [remix] Hover help for the Analytics tab: its four views (Analytics, Audience, Retarget, Alerts), the report screens and the heatmaps.
// Keys are matched in lower case; controls carry data-help="<key>". Wording follows what the screens really show: first-party viewer
// data from the published video page, never named people.
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  // ── The four views under the Analytics tab ────────────────────────────────
  'analytics view analytics': e('Analytics view', 'Plays, watch time, clicks and leads.',
    'The main report for the published video: how many plays, how long people watched, how many finished, which buttons they clicked and how many leads you captured.',
    ['Publish the video first.', 'Pick a period (Today, 7, 30 or 90 days, or a custom range).', 'Use Overview, Engagement, Conversions and Heatmaps to look closer.']),
  'analytics view audience': e('Audience view', 'New and returning viewers and what they care about.',
    'Groups viewing sessions into new and returning viewers and shows which topics of your video held attention. Viewers stay anonymous: you see counts, not names.',
    ['Open Audience.', 'Choose 7, 30 or 90 days.', 'Map sections to interests in Retarget so the topics have names.']),
  'analytics view retarget': e('Retarget view', 'Suggested follow-ups based on what viewers did.',
    'Shows follow-up ideas drawn from observed engagement and lets you tell SmartVideo what each part of your video is about. Nothing is sent to anyone automatically.',
    ['Open Retarget.', 'Press Create follow-up on a suggestion to start a personalised video.', 'Map each section to a product, service or topic and save the mapping.']),
  'analytics view alerts': e('Alerts view', 'Your alert history and alert settings.',
    'Lists the alerts you received for this video (new leads, high interest, button clicks, milestones) and holds the preferences for which alerts reach you and how.',
    ['Open Alerts.', 'Read or mark alerts as read.', 'Change alert, push, quiet-hour and email preferences, then press Save preferences.']),
  'analytics notification settings': e('Notification settings', 'Choose which alerts you get, and how.',
    'Opens the account-wide alert preferences: which alerts show in the app, which also send a push to your devices, quiet hours, email, and the browser push switch. It works before anything is published.',
    ['Press the button to open the settings.', 'Turn alert types on or off, set quiet hours and the thresholds.', 'Press Save preferences.']),
  'analytics open publish': e('Open Publish & Leads', 'Go to Publish to share the video.',
    'Analytics only fills in for a video that has been published, because viewers are measured on its hosted page. This takes you to the Publish tab.',
    ['Press the button.', 'Publish the video and copy its link.', 'Share the link; plays and clicks start to appear here.']),
  'analytics publish video': e('Publish video', 'Go to Publish so analytics can start.',
    'An exported MP4 cannot report plays or clicks. Publishing creates the hosted video page that does. Your editable project is kept.',
    ['Press Publish video.', 'Publish from the Publish tab.', 'Come back to Analytics after people have watched.']),
  'analytics try again': e('Try again', 'Load this report again.',
    'The report could not be loaded (for example a lost connection). This asks for the data again; nothing is changed.',
    ['Check your connection.', 'Press Try again.']),

  // ── Demo videos ───────────────────────────────────────────────────────────
  'analytics demo video': e('Demo video', 'See what a finished report looks like.',
    'A sample video with example analytics, so you can see how plays, retention and heatmaps look before you have real viewers. The numbers are examples, not yours.',
    ['Press a demo card to open it.', 'Press it again to close it.']),
  'analytics demo remove': e('Remove demo videos', 'Hide the sample videos.',
    'Hides the demo cards once you no longer need them. A small link stays so you can bring them back.',
    ['Press Remove demo videos.', 'Use Show demo videos to bring them back.']),
  'analytics demo show': e('Show demo videos', 'Bring the sample videos back.',
    'Shows the demo cards again after you removed them.',
    ['Press Show demo videos.']),

  // ── Report header ─────────────────────────────────────────────────────────
  'analytics period': e('Reporting period', 'Choose the days the report covers.',
    'Limits every number on the screen to Today, the last 7, 30 or 90 days, or a custom range you pick with two dates.',
    ['Press a period.', 'For Custom, set the From and To dates.']),
  'analytics custom date': e('Custom date', 'First or last day of a custom range.',
    'Sets one end of the custom range. The From date cannot be after the To date.',
    ['Pick Custom as the period.', 'Set From and To.']),
  'analytics copy video url': e('Copy video URL', 'Copy the link to the published video.',
    'Copies the public link of the published video so you can paste it into an email or a post. It is disabled until the video is published.',
    ['Press Copy video URL.', 'Paste the link where you want to share it.']),
  'analytics tab overview': e('Overview', 'Headline numbers and plays over time.',
    'Plays, unique viewers, completion rate, average watch time, button clicks and leads, a daily plays chart, where viewers come from, and a marketing insight.',
    ['Open Overview.', 'Use the period buttons to change the dates.']),
  'analytics tab engagement': e('Engagement', 'Where viewers keep watching or leave.',
    'The retention curve (share of sessions reaching each point of the video), forms and buttons shown along it, a version comparison, and the most engaged sections.',
    ['Open Engagement.', 'Read the curve: dips show where people stop watching.', 'Click a section to jump the preview to it.']),
  'analytics tab conversions': e('Conversions', 'Clicks on your buttons and forms.',
    'Counts interactions with the calls to action in the published video, next to total button clicks and leads captured.',
    ['Open Conversions.', 'Compare the bars to see which button gets used most.']),
  'analytics tab heatmaps': e('Heatmaps', 'Where viewers click, watch and scroll.',
    'Aggregated heatmaps from the published page: clicks, call-to-action performance, video engagement and scroll depth. Small samples are hidden to protect individual viewers.',
    ['Open Heatmaps.', 'Pick a type and filter by video, dates, device, button and campaign.', 'Export the numbers as CSV or print the report.']),

  // ── Overview tiles ────────────────────────────────────────────────────────
  'analytics stat video plays': e('Video plays', 'How many times the video was played.', 'Counts each time a viewer started playback on the published page in this period.', ['Change the period to compare.']),
  'analytics stat unique viewers': e('Unique viewers', 'Different people who watched.', 'Estimated distinct viewers, counted from anonymous sessions. A dash means it could not be measured.', ['Change the period to compare.']),
  'analytics stat completion rate': e('Completion rate', 'Share of plays that reached the end.', 'The percentage of viewing sessions that watched to the end of the video.', ['Look at Engagement to see where the rest left.']),
  'analytics stat avg watch time': e('Average watch time', 'How long a viewer watches on average.', 'The mean time watched per viewing session, in minutes and seconds.', ['Compare it with the video length.']),
  'analytics stat cta clicks': e('CTA clicks', 'Clicks on your call-to-action buttons.', 'Counts clicks on the buttons you added to the video, such as Book a call or Visit website. A click is a click, not a confirmed sale or booking.', ['Open Conversions to see each button.']),
  'analytics stat leads captured': e('Leads captured', 'People who sent a form.', 'Counts forms and email gates submitted from the published video in this period.', ['Open Publish > Share & Leads to see them.']),
  'analytics followup': e('Plan personalized follow-up', 'Open Retarget to plan a follow-up.',
    'Takes you to the Retarget view, where suggested follow-ups for the people who engaged are listed. Nothing is sent automatically.',
    ['Press the button.', 'Press Create follow-up on a suggestion.']),
  'analytics section': e('Section', 'Jump the preview to this section.',
    'Each section is a scene of your timeline. Pressing one moves the preview to where it starts, so you can see the moment viewers reacted to.',
    ['Press a section.', 'Watch the preview from that point.']),
  'analytics opportunity': e('Marketing opportunity', 'A suggested action based on viewer behaviour.',
    'An alert that something notable happened, such as strong interest or a surge in clicks, with a plain explanation and a suggested next step.',
    ['Read the explanation and suggestion.', 'Press it to open the alert.']),
  'analytics preview play': e('Play preview', 'Play the video here.', 'Loads the project preview inside the report so you can watch the moment you are looking at.', ['Press play.']),

  // ── Heatmaps ──────────────────────────────────────────────────────────────
  'heatmap type click': e('Click heatmap', 'Where viewers click on the page.', 'A map of clicks on the published page, grouped so no single viewer can be picked out.', ['Select Click heatmap.', 'Use the CTA filter to look at one button.']),
  'heatmap type cta': e('CTA performance', 'Which buttons get clicked.', 'A table of each call to action with how often it was shown and clicked.', ['Select CTA performance.']),
  'heatmap type engagement': e('Video engagement', 'Where in the video viewers watch.', 'A strip along the video showing which moments are watched most and where viewers drop off.', ['Select Video engagement.']),
  'heatmap type scroll': e('Scroll depth', 'How far down the page viewers scroll.', 'Shows the share of viewers who reached each part of the published page.', ['Select Scroll depth.']),
  'heatmap video': e('Heatmap video', 'Pick the video to report on.', 'Chooses which of your published videos the heatmap is built from.', ['Open the list and choose a video.']),
  'heatmap date range': e('Heatmap date range', 'Days the heatmap covers.', 'Limits the heatmap to the last 7, 30 or 90 days or a custom range.', ['Pick a range.', 'For Custom, set two dates.']),
  'heatmap device': e('Device', 'Filter by phone, tablet or desktop.', 'Shows only viewers on the chosen kind of device. The layout of the page differs by device, so heat is easier to read per device.', ['Choose All devices, Mobile, Tablet or Desktop.']),
  'heatmap cta': e('CTA filter', 'Show clicks on one button.', 'Narrows the click heatmap to a single call to action. It only works with the Click heatmap type.', ['Select the Click heatmap.', 'Choose a button, or All clicks.']),
  'heatmap campaign': e('Campaign filter', 'Show viewers from one campaign link.', 'Narrows the report to viewers who came through a tracked link with that campaign name.', ['Choose a campaign, or All traffic.']),
  'heatmap intensity': e('Intensity', 'Make the heat stronger or softer.', 'Changes how bright the heat colours are. It does not change any numbers.', ['Drag the slider.']),
  'heatmap overlay': e('Overlay', 'Show or hide the heat layer.', 'Turns the coloured heat layer on or off so you can see the layout underneath. It does not change any numbers.', ['Tick or untick Overlay.']),
  'heatmap export csv': e('Export CSV', 'Download the heatmap numbers.', 'Saves the figures shown as a spreadsheet file. Hidden small samples stay hidden in the file.', ['Press Export CSV.']),
  'heatmap print': e('Print report', 'Print or save the report as PDF.', 'Opens your browser print dialog with the heatmap report, so you can print it or save it as a PDF.', ['Press Print report.', 'Choose a printer or Save as PDF.']),

  // ── Audience and Retarget panels ──────────────────────────────────────────
  'audience segment': e('Audience segment', 'A group of viewers and how many sessions.', 'Counts viewing sessions for a group such as new or returning viewers in the chosen period. These are anonymous sessions, not people with names.', ['Change the period to compare.']),
  'retarget create followup': e('Create follow-up', 'Start a follow-up from this suggestion.', 'Opens a personalised follow-up video for the viewers behind this suggestion. It is only a suggestion; nothing is sent until you choose to.', ['Read the observed behaviour.', 'Press Create follow-up.']),
  'retarget interest type': e('Interest type', 'What kind of topic this section is.', 'Labels a section as a service, product, offer, topic, pricing or call to action, so viewer interest can be grouped.', ['Pick a type for each section.']),
  'retarget interest label': e('Interest name', 'Name the product or topic.', 'The name viewers\' interest in this section is counted under, for example "Roof repair". Leave it empty to not track the section.', ['Type a short name.', 'Press Save mapping.']),
  'retarget save mapping': e('Save mapping', 'Save what each section is about.', 'Stores the interest names for your sections. Viewers use them after you publish the video again.', ['Fill in the names.', 'Press Save mapping.', 'Publish the video again so viewers use it.']),
  'retarget sections text': e('Sections by time', 'Type the sections by time.', 'For a video with fewer than two scenes, write one section per line with its start time, like 0:45 Pricing. Each becomes an interest of the same name.', ['Type one line per section.', 'Press Save sections.']),
  'retarget save sections': e('Save sections', 'Turn the typed sections into interests.', 'Reads the lines you typed, checks the times, and saves them as the video\'s sections.', ['Press Save sections.']),
};

// Closest existing clips. The Analytics views have no recording of their own yet (see docs/TIMELINE_EDITOR_HELP_AUDIT.md).
export const CLIPS: Record<string, string> = {
  'analytics view analytics': 'export-and-publish',
  'analytics open publish': 'export-and-publish',
  'analytics publish video': 'export-and-publish',
  'analytics copy video url': 'export-and-publish',
};
