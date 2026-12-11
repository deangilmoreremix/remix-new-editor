// [remix] Hover help for Publish > Share & Leads: the publish card (link, custom link, tracking), the Leads table with its follow-up
// tools, and the personal-links panel. Wording follows what the screens do: leads only arrive from the PUBLISHED link, never from
// editor tests, and scores are a plain 0-100 rule on what the form answers show (no AI guesses).
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  // ── Publish card ──────────────────────────────────────────────────────────
  'leads publish title': e('Title', 'The name of the published video.', 'Shown on the published page and in your lists. You can change it and press Update to apply.', ['Type a title.', 'Press Publish or Update published video.']),
  'leads publish button': e('Publish video', 'Make the hosted video page and its link.', 'Publishes this timeline as a web page with a link anyone can open. Forms and buttons in the video work there and collect leads. Pressing it again updates the page with your latest edits.', ['Check the title.', 'Press Publish video.', 'Copy the link and share it.']),
  'leads unpublish': e('Unpublish', 'Take the page offline, or put it back.', 'Unpublish stops the link from working. Republish makes the same page available again. Your project and leads are kept.', ['Press Unpublish to take it offline.', 'Press Republish to bring it back.']),
  'leads open retarget': e('Open Retarget', 'See follow-up suggestions for this video.', 'Opens the Retarget view in Analytics, where suggestions based on what viewers did are listed.', ['Press Open Retarget.']),
  'leads copy': e('Copy', 'Copy this to the clipboard.', 'Copies the text next to it (link, embed code or tracked link) so you can paste it elsewhere.', ['Press Copy.', 'Paste it where you need it.']),
  'leads share link': e('Link', 'The public address of the video page.', 'Anyone with this link can watch the published video. Read-only here.', ['Press Copy to copy it.']),
  'leads embed code': e('Embed', 'HTML to put the video on your own website.', 'A snippet of HTML you paste into a web page to show the published video there.', ['Press Copy.', 'Paste it into your page.']),
  'leads link business': e('Business name in link', 'The first part of your custom link.', 'Chosen once, and it is yours alone. It appears in all your links, like /v/your-business/. Letters, numbers and dashes.', ['Type a short name.', 'Press Save link.']),
  'leads link slug': e('Video name in link', 'The last part of your custom link.', 'Names this video inside your link, like /v/your-business/video-name. You can rename it any time; old links keep working.', ['Type a short name.', 'Press Save link.']),
  'leads link save': e('Save link', 'Save the custom address.', 'Stores the business and video names so the link reads nicely. Old links keep working after a rename.', ['Fill both names.', 'Press Save link.']),
  'leads link domain': e('Your own domain', 'Show the video on your own web address.', 'Optional. Enter a domain such as videos.yourbusiness.com. Saving it asks us to connect and verify it; until then the normal link works.', ['Type your domain.', 'Press Save domain.']),
  'leads link domain save': e('Save domain', 'Request your own domain.', 'Saves the domain. It goes live after we connect and verify it.', ['Press Save domain.']),
  'leads link privacy': e('Who can find it', 'Public, or only people with the link.', 'Public lets search engines list the page. Unlisted keeps it out of search; only people who have the link can open it.', ['Choose Public or Unlisted.']),
  'leads tracked link': e('Tracked link', 'A version of the link that shows where leads came from.', 'Adds the place you chose and an optional campaign name to the link. Share this version and each lead shows its Source in the table.', ['Pick where you will share it.', 'Optionally add a campaign name.', 'Press Copy.']),
  'leads link preset': e('Where you will share it', 'Label the link with the channel.', 'Choose email, newsletter, social post and so on. The label travels with the link so leads show where they came from.', ['Choose a place.', 'Copy the tracked link.']),
  'leads link campaign': e('Campaign name', 'Optional name added to the tracked link.', 'Lets you tell apart different sends, such as "spring-sale". It appears with the lead\'s source.', ['Type a short name.', 'Copy the tracked link.']),
  'leads preview': e('Preview as viewer', 'See the page the way viewers do.', 'Opens the live published page in a window so you can check it before sharing. It needs the video to be live.', ['Press Preview as viewer.', 'Close the window when done.']),
  'leads preview close': e('Close preview', 'Close the viewer preview.', 'Closes the preview window and returns to the page.', ['Press Close.']),
  'leads view page': e('View published page', 'Open the live page in a new tab.', 'Opens the published video page in your browser, exactly as a viewer sees it.', ['Press the link.']),
  'leads download mp4': e('Download MP4', 'Go to Export to save a video file.', 'Takes you to the Export tab to render a plain MP4. An MP4 has no forms or buttons and cannot report plays; use the link for that.', ['Press Download MP4.', 'Choose quality in Export and render.']),
  'leads qr card': e('Add QR end card', 'Put a QR code to the page at the end.', 'Adds a QR code and link to the last seconds of the timeline, so people watching the MP4 can reach the published page. It is added to the overlay lane and you can edit it.', ['Publish first.', 'Press Add QR end card.', 'Edit it in the Edit tab if needed.']),

  // ── Leads table ───────────────────────────────────────────────────────────
  'leads kpi total': e('Total leads', 'Everyone who sent a form.', 'The number of sign-ups collected from the published video.', ['Use the filters below to narrow the list.']),
  'leads kpi list builder': e('List Builder leads', 'Sign-ups from email gates.', 'Leads collected by List Builder elements, the email gate shown before or during the video.', ['Add a List Builder in the Elements tab.']),
  'leads kpi lead generator': e('Lead Generator leads', 'Sign-ups from lead forms.', 'Leads collected by Lead Generator forms placed in the video.', ['Add a Lead Generator in the Elements tab.']),
  'leads kpi signup rate': e('Of viewers signed up', 'Leads compared with views.', 'Total leads divided by views of the published page. A dash means there are no views yet.', ['Share the link to get views.']),
  'leads kpi mp4': e('From MP4 link', 'Leads from the QR or link in an MP4.', 'Leads who came from the link or QR code placed in an exported MP4 rather than from the page directly.', ['Add a QR end card to track this.']),
  'leads chart': e('Leads per day', 'How many leads arrived each day.', 'One bar per day. Hover a bar to see the date and the count.', ['Hover a bar.']),
  'leads form chip': e('Form filter', 'Show leads from one form.', 'Narrows the table to leads that came from one form or email gate. The number is how many.', ['Press a form.', 'Press All to see everything.']),
  'leads status chip': e('Status filter', 'Show leads with one follow-up status.', 'Narrows the table to leads you marked New, Contacted, Qualified, Won or Lost. Press the same one again to clear it.', ['Press a status.']),
  'leads search': e('Search leads', 'Find a lead.', 'Narrows the table to leads whose answers match what you type.', ['Type part of a name or email.']),
  'leads range': e('Date range', 'Show leads from a period.', 'Limits the table to leads that arrived in the chosen period.', ['Choose a range.']),
  'leads refresh': e('Refresh', 'Load the latest leads.', 'Fetches new leads and form figures again.', ['Press Refresh.']),
  'leads csv': e('Download CSV', 'Save the leads as a spreadsheet.', 'Downloads the leads currently shown (after search and filters) as a CSV file.', ['Set the filters.', 'Press Download CSV.']),
  'leads xlsx': e('Download Excel', 'Save the leads as an Excel file.', 'Downloads the leads currently shown as an .xlsx workbook.', ['Set the filters.', 'Press Download Excel.']),
  'leads merge': e('Merge repeat sign-ups', 'Show one row per email per form.', 'When the same email signs up on the same form more than once, only the latest row is shown, with a count of how many times.', ['Tick the box.']),
  'leads sort score': e('Sort by lead score', 'Order leads by score.', 'Sorts the table by the 0-100 lead score: high to low, then low to high, then back to newest first. The score comes from what the lead filled in and where they came from.', ['Press Score to change the order.']),
  'leads repeat tag': e('Repeat sign-ups', 'Times this email signed up here.', 'Shows how many times this email signed up on this form. Only the latest row is shown while merging is on.', ['Untick Merge repeat sign-ups to see each one.']),
  'leads delete': e('Delete lead', 'Remove this lead.', 'Permanently deletes this lead from your list after you confirm. It cannot be undone.', ['Press the cross.', 'Confirm when asked.']),
  'leads status': e('Lead status', 'Where this lead is in your follow-up.', 'Mark each lead New, Contacted, Qualified, Won or Lost, so you can filter your list. Only you see it.', ['Choose a status.']),
  'leads tag remove': e('Remove tag', 'Take this tag off the lead.', 'Removes this tag from the lead. The lead stays.', ['Press the cross on the tag.']),
  'leads tag add': e('Add tag', 'Label the lead.', 'Type a short word and press Enter to tag the lead, for example "webinar". Only you see tags.', ['Type a tag.', 'Press Enter.']),
  'leads note': e('Note', 'Write a private note on this lead.', 'Opens a box for a note about this lead. Only you can see it. A dot means a note is saved.', ['Press Note.', 'Type, then press Save.']),
  'leads note text': e('Note text', 'Your private note.', 'Up to 2000 characters. It is saved only with this lead and never shown to the viewer.', ['Type your note.', 'Press Save.']),
  'leads note cancel': e('Cancel', 'Close without saving.', 'Closes the note box and drops what you typed.', ['Press Cancel.']),
  'leads note save': e('Save', 'Save the note.', 'Saves the note on this lead.', ['Press Save.']),
  'leads open form': e('Leads for this form', 'Jump to the leads of this form.', 'Opens Publish > Share & Leads filtered to the leads collected by this form. If the video is not published yet, it takes you to Publish.', ['Press the button.']),

  // ── Personal links (vanilla panel) ────────────────────────────────────────
  'personal links sync': e('Add / refresh links', 'Make a link for every contact.', 'Adds one personal link for each new contact and refreshes the details of the existing ones. Edits you made by hand stay.', ['Press the button.']),
  'personal links csv': e('Download CSV', 'Save the personal links as a spreadsheet.', 'Downloads every personal link with its contact, ready to use in a mail merge.', ['Press Download CSV.']),
  'personal links copy': e('Copy link', 'Copy this person\'s link.', 'Copies the link that opens the video filled with this contact\'s details.', ['Press Copy link.', 'Paste it into your message.']),
  'personal links edit': e('Edit', 'Change what this link shows.', 'Opens the fields the link fills in, so you can correct a name or company for just this link.', ['Press Edit.', 'Change the fields.', 'Press Save changes.']),
  'personal links new': e('New link', 'Give this person a new address.', 'Creates a new link address. The old one stops working. It asks you to confirm.', ['Press New link.', 'Press again to confirm.']),
  'personal links toggle': e('Turn off / Turn on', 'Disable or enable this link.', 'A link that is off shows nothing to the person. Turn it back on later if you change your mind.', ['Press Turn off.', 'Press Turn on to restore it.']),
  'personal links remove': e('Remove', 'Delete this personal link.', 'Deletes the link for good after you confirm.', ['Press Remove.', 'Press again to confirm.']),
  'personal links save': e('Save changes', 'Keep your edits to this link.', 'Saves the fields you changed for this one link.', ['Press Save changes.']),
  'personal links reset': e('Back to contact\'s details', 'Undo your edits to this link.', 'Puts the link back to using the contact\'s own details.', ['Press the button.']),
  'personal links cancel': e('Cancel', 'Close without saving.', 'Closes the editor and drops your changes.', ['Press Cancel.']),
  'personal links refresh': e('Refresh', 'Load the views again.', 'Reloads the table of how many times each contact opened, played and finished the video.', ['Press Refresh.']),
};

// Closest existing clips for the pieces that have one. The publish card, leads table and personal links have no recording of their own.
export const CLIPS: Record<string, string> = {
  'leads publish button': 'export-and-publish',
  'leads download mp4': 'export-and-publish',
  'leads kpi list builder': 'list-builder',
  'leads kpi lead generator': 'lead-generator',
};
