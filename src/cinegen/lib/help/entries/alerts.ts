// [remix] Hover help for the Alerts view (notification preferences, quiet hours, push) and the Share panel of a project. These panels
// are plain DOM in src/lib/editor/projectLibrary/projectTabs.js, so their controls carry data-help="<key>" in the template strings.
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  'alerts mark all read': e('Mark all as read', 'Clear the unread dots.', 'Marks every alert in the list as read. The alerts stay in the history.', ['Press Mark all as read.']),
  'alerts view analytics': e('View analytics', 'Open the report for this alert.', 'Jumps to the Analytics view of the video this alert is about.', ['Press View analytics.']),
  'alerts view engagement': e('View engagement', 'Open the Audience view.', 'Jumps to the Audience view, where viewers are grouped as new or returning and by interest.', ['Press View engagement.']),
  'alerts open retarget': e('Open Retarget', 'Open the follow-up suggestions.', 'Jumps to Retarget, where follow-up suggestions based on this kind of activity are listed.', ['Press Open Retarget.']),
  'alerts create followup': e('Create follow-up', 'Start a follow-up for this interest.', 'Starts a personalised follow-up about the interest this alert mentions. Nothing is sent until you finish it.', ['Press Create follow-up.']),
  'alerts mark read': e('Mark as read', 'Clear the unread dot on this alert.', 'Marks this one alert as read. It stays in the history.', ['Press Mark as read.']),
  'alerts show older': e('Show older alerts', 'Load earlier alerts.', 'Adds the next page of older alerts to the list.', ['Press Show older alerts.']),
  'alerts group alert': e('Alert (group)', 'Turn a whole group of alerts on or off.', 'Switches every alert type in this group at once. A dash means only some are on. Alerts always show in the app when on.', ['Tick or untick the box.', 'Press Save preferences.']),
  'alerts group push': e('Push (group)', 'Send a push for every alert in this group.', 'Chooses whether alerts in this group also send a push to your devices. Only types that are switched on can send one.', ['Tick or untick the box.', 'Press Save preferences.']),
  'alerts type alert': e('Alert', 'Show this kind of alert in the app.', 'When on, this kind of event adds an alert to your list and the bell. When off, it is not recorded.', ['Tick or untick the box.', 'Press Save preferences.']),
  'alerts type push': e('Push', 'Also send this alert as a push.', 'When on, this kind of alert is also sent as a push to the devices where you turned push on. It follows your quiet hours.', ['Turn push on for this device first.', 'Tick the box.', 'Press Save preferences.']),
  'alerts quiet enable': e('Enable quiet hours', 'Pause pushes and emails overnight.', 'During the hours you set, pushes and emails are held back. Alerts still appear in the app right away.', ['Tick Enable quiet hours.', 'Set From, Until and the time zone.', 'Press Save preferences.']),
  'alerts quiet from': e('Quiet hours start', 'When quiet hours begin.', 'The time of day (in the chosen time zone) when pushes and emails stop. It can be later than the end time, so the hours cross midnight.', ['Pick a time.']),
  'alerts quiet until': e('Quiet hours end', 'When quiet hours finish.', 'The time of day (in the chosen time zone) when pushes and emails start again.', ['Pick a time.']),
  'alerts quiet zone': e('Quiet hours time zone', 'Which clock the hours use.', 'The time zone the quiet hours are measured in, so they stay right when you travel or the clocks change.', ['Choose a time zone.']),
  'alerts quiet summary': e('Summary push', 'One push when quiet hours end.', 'Pushes held back during quiet hours are sent as one summary when quiet hours end. Without it they are dropped.', ['Tick the box.', 'Press Save preferences.']),
  'alerts interest threshold': e('High-interest threshold', 'How much interest triggers an alert.', 'The interest score a topic must reach before you get a high-interest alert. Higher means fewer alerts.', ['Type a number from 10 to 500.', 'Press Save preferences.']),
  'alerts hot prospect score': e('Hot-prospect score', 'Points a person needs to count as hot.', 'Each person earns points once per video for viewing, playing, watching half and nearly all, re-watching, clicking, returning and sending a form. You get one alert when someone reaches this score. The alert never shows their name.', ['Type a number from 20 to 1000.', 'Press Save preferences.']),
  'alerts digest': e('Digest', 'A daily or weekly summary of your alerts.', 'Builds a daily or weekly summary of what happened across your videos. Off turns the summary off.', ['Choose Off, Daily or Weekly.', 'Press Save preferences.']),
  'alerts in app': e('In-app alerts', 'Show alerts inside the app.', 'Master switch for alerts in the bell and in this list. Turn it off to stop recording new alerts.', ['Tick or untick the box.', 'Press Save preferences.']),
  'alerts email': e('Email alerts', 'Also email each alert.', 'Sends alerts to the address on your account. Email follows the same quiet hours as push.', ['Tick the box.', 'Press Save preferences.']),
  'alerts save': e('Save preferences', 'Save your alert settings.', 'Stores all the choices on this form for your whole account, not just this video.', ['Change what you want.', 'Press Save preferences.']),
  'alerts push toggle': e('Push on this device', 'Turn browser push on or off here.', 'Asks your browser for permission and registers this device so pushes can reach it, even when the app is closed. You can turn it off again at any time.', ['Press Enable on this device.', 'Allow notifications when the browser asks.']),
  'alerts push test': e('Send test notification', 'Check that push reaches this device.', 'Sends one test push to this device so you can confirm it works.', ['Enable push first.', 'Press Send test notification.']),
  'alerts push pref': e('Push alerts', 'Save push on for your account.', 'Remembers that you want pushes, so each alert type with Push ticked can send one.', ['Tick the box.']),

  // ── Share panel of a project ──────────────────────────────────────────────
  'share link': e('Share link', 'The public link of the published video.', 'Anyone with this link can watch the published video. It is read-only here.', ['Select the link, or press Copy link.']),
  'share copy': e('Copy link', 'Copy the link to the clipboard.', 'Copies the share link so you can paste it into an email or a message.', ['Press Copy link.', 'Paste it where you want it.']),
  'share toggle': e('Unpublish or publish again', 'Take the video offline, or bring it back.', 'Unpublish takes the video page offline. Publish again puts it back. Your project is kept.', ['Press Unpublish to take it offline.', 'Press Publish again to put the same link back.']),
  'share delete analytics': e('Delete all analytics', 'Erase the viewer data for this video.', 'Permanently deletes the sessions, events and daily totals collected for this video. Alerts and leads are kept. It cannot be undone.', ['Press the button.', 'Confirm when asked.']),
};

// Demo clip recorded on production. Push was left off while recording, so the test notification card has no clip.
export const CLIPS: Record<string, string> = {
  'alerts group alert': 'alert-preferences',
  'alerts group push': 'alert-preferences',
  'alerts type alert': 'alert-preferences',
  'alerts type push': 'alert-preferences',
  'alerts quiet enable': 'alert-preferences',
  'alerts quiet from': 'alert-preferences',
  'alerts quiet until': 'alert-preferences',
  'alerts quiet zone': 'alert-preferences',
  'alerts quiet summary': 'alert-preferences',
  'alerts interest threshold': 'alert-preferences',
  'alerts hot prospect score': 'alert-preferences',
  'alerts digest': 'alert-preferences',
  'alerts save': 'alert-preferences',
  'alerts push toggle': 'alert-preferences',
  'alerts push pref': 'alert-preferences',
};
