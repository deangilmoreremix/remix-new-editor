// [remix] Hover help for the Publish tab: its four pages (Share & Leads, Social, Contacts, Email). Email is honest by design: it adds
// contacts to the user's own MailerLite account and never sends the emails itself; the help says so.
import type { HelpEntry } from '../help-content';
import { e } from './e';

export const ENTRIES: Record<string, HelpEntry> = {
  'publish tab share': e('Share & Leads', 'Publish the video and see who signed up.', 'Create the public video page and its link, choose how it is shared, and read the leads that arrive from its forms.', ['Open Share & Leads.', 'Publish the video and copy the link.', 'Check Leads for sign-ups.']),
  'publish tab social': e('Social', 'Post a video to your social networks.', 'Pick one of your videos, then choose networks, caption and thumbnail on the next screen.', ['Open Social.', 'Choose a video card.', 'Finish the post on the next screen.']),
  'publish tab contacts': e('Contacts', 'Everyone you can reach, in one list.', 'Gathers contacts from CSV imports, your video forms and your landing pages. The same email is shown once even if it came from several places.', ['Open Contacts.', 'Import a CSV or wait for leads to arrive.', 'Search, filter and download the list.']),
  'publish tab email': e('Email', 'Add your contacts to MailerLite with your video link.', 'Pushes your contacts and the video link into your own MailerLite account, so you can send the campaign from there. This page does not send any email.', ['Open Email.', 'Connect MailerLite with your API token.', 'Choose who, check the link, then press Add to MailerLite.']),

  // Social
  'publish social source exports': e('Your exports', 'Videos you rendered in the Export tab.', 'Lists the finished videos from the Export tab. Render one there first and it shows up here.', ['Select Your exports.']),
  'publish social source media': e('Media pool', 'Videos you added to this project.', 'Lists the video files in your Media pool, so you can post one without exporting.', ['Select Media pool.']),
  'publish social source templates': e('Template videos', 'Ready-made sample videos.', 'Lists built-in template videos you can post as they are.', ['Select Template videos.']),
  'publish social search': e('Search videos', 'Find a video by name.', 'Narrows the cards below to videos whose name matches what you type.', ['Type part of a name.']),
  'publish social aspect': e('Aspect ratio', 'Show only one shape of video.', 'Filters by shape: 16:9 landscape, 9:16 portrait (Reels, Shorts, TikTok) or 1:1 square.', ['Choose a shape, or All aspect ratios.']),
  'publish social video': e('Video card', 'Post this video.', 'Opens the social publishing screen for this video, where you choose networks, caption and thumbnail. If the file is not online yet it is uploaded first (the card says "Will upload").', ['Press the card.', 'Wait while it is made ready.', 'Finish the post on the next screen.']),
  'publish more': e('Show more', 'Load the next part of the list.', 'The list is shown in pages. This adds the next page.', ['Press Show more.']),

  // Contacts
  'publish contacts source all': e('Everyone', 'All contacts, from every place.', 'Shows every contact. The number is how many there are.', ['Select Everyone.']),
  'publish contacts source imported': e('Imported', 'Contacts you uploaded from a CSV.', 'Shows contacts that came from a CSV file you imported.', ['Select Imported.']),
  'publish contacts source leads': e('Video leads', 'People who sent a form in your video.', 'Shows contacts captured by the forms and email gates inside your published videos.', ['Select Video leads.']),
  'publish contacts source landing': e('Landing pages', 'People who signed up on a landing page.', 'Shows contacts captured by your landing pages.', ['Select Landing pages.']),
  'publish contacts import': e('Import CSV', 'Add contacts from a spreadsheet file.', 'Reads a CSV file that has an Email column (name and company are optional) and adds the rows to your contacts. Rows without a valid email are skipped and counted.', ['Press Import CSV.', 'Choose the file.', 'Read the note that says how many were added or skipped.']),
  'publish contacts export': e('Download CSV', 'Save the list as a spreadsheet.', 'Downloads the contacts currently shown (after search and filters) as contacts.csv.', ['Set the filters you want.', 'Press Download CSV.']),
  'publish contacts refresh': e('Refresh', 'Load the contacts again.', 'Fetches the list from your forms and landing pages again, so new sign-ups appear.', ['Press Refresh.']),
  'publish contacts search': e('Search contacts', 'Find a contact.', 'Narrows the list to rows matching the name, email or company you type.', ['Type part of a name, email or company.']),
  'publish contacts remove': e('Remove', 'Delete this contact.', 'Removes this contact from the list where it was stored. It is only offered for contacts you can delete.', ['Press Remove on the row.']),

  // Email
  'publish email step connect': e('Step 1: Connect MailerLite', 'Link your own MailerLite account.', 'Your MailerLite API token lets this page add contacts to your account. The token stays in this browser and is sent only when you press a button here.', ['Get a token in MailerLite under Integrations > API.', 'Paste it and press Connect.']),
  'publish email step who': e('Step 2: Who should get it?', 'Choose which contacts to add.', 'Picks the group of contacts to add: everyone, imported, video leads or landing pages. Only contacts with an email address are used.', ['Pick a group.', 'Check the count underneath.']),
  'publish email step link': e('Step 3: Which video link?', 'The link saved on each contact.', 'The link saved with every contact in a "video page url" field, so your campaign can include it. It fills in when the video is published; you can paste any https link instead.', ['Publish the video in Share & Leads, or paste a link that starts with https://.']),
  'publish email step send': e('Step 4: Add them to MailerLite', 'Send the contacts to MailerLite.', 'Adds the chosen contacts, each with the video link, to your MailerLite account (and to a group if you pick one). No email is sent from here; you send your campaign in MailerLite.', ['Optionally pick a group.', 'Press Add to MailerLite.', 'Open MailerLite and send your campaign.']),
  'publish email audience all': e('Everyone', 'All contacts with an email.', 'Adds every contact that has an email address.', ['Select Everyone.']),
  'publish email audience imported': e('Imported', 'Contacts from a CSV.', 'Adds only contacts you imported from a CSV.', ['Select Imported.']),
  'publish email audience leads': e('Video leads', 'People who sent a video form.', 'Adds only people captured by the forms in your videos.', ['Select Video leads.']),
  'publish email audience landing': e('Landing pages', 'People from a landing page.', 'Adds only people captured by your landing pages.', ['Select Landing pages.']),
  'publish email token': e('MailerLite API token', 'Your key to your MailerLite account.', 'A password-like key from MailerLite (Integrations > API). It is kept in this browser and used only for the buttons on this page.', ['Paste the token.', 'Press Connect.']),
  'publish email connect': e('Connect', 'Check the token and link the account.', 'Saves the token in this browser and checks it with MailerLite. If it works, your groups load.', ['Paste a token.', 'Press Connect.']),
  'publish email disconnect': e('Disconnect', 'Forget the MailerLite token.', 'Removes the saved token from this browser. Nothing in MailerLite is changed.', ['Press Disconnect.']),
  'publish email remove token': e('Remove saved token', 'Delete the token that did not work.', 'Removes the saved token from this browser so you can paste a new one.', ['Press Remove saved token.', 'Paste a new token.']),
  'publish email link': e('Video link', 'The link added to every contact.', 'Must start with https://. It is stored in each contact\'s "video page url" field in MailerLite.', ['Check or paste the link.']),
  'publish email group': e('MailerLite group', 'Put the contacts in a group.', 'Optionally adds the contacts to one of your MailerLite groups, which makes it easy to send a campaign to just them.', ['Choose a group, or No group.']),
  'publish email send': e('Add to MailerLite', 'Add the contacts and link to MailerLite.', 'Sends the chosen contacts, each with the video link, to your MailerLite account in batches. It never sends an email. It is greyed out and says why until the account is connected, there are contacts, and the link is valid.', ['Finish steps 1 to 3.', 'Press Add to MailerLite.', 'Read the result, then send your campaign in MailerLite.']),
};

// Demo clips recorded on production. The Email clip only points at the MailerLite token and Add steps (the QA account has no key), so the token, connect and send cards have no clip.
export const CLIPS: Record<string, string> = {
  'publish tab share': 'publish-share-leads',
  'publish tab social': 'publish-social',
  'publish social source exports': 'publish-social',
  'publish social source media': 'publish-social',
  'publish social source templates': 'publish-social',
  'publish social aspect': 'publish-social',
  'publish social video': 'publish-social',
  'publish tab contacts': 'publish-contacts',
  'publish contacts source all': 'publish-contacts',
  'publish contacts source imported': 'publish-contacts',
  'publish contacts source leads': 'publish-contacts',
  'publish contacts source landing': 'publish-contacts',
  'publish contacts import': 'publish-contacts',
  'publish contacts export': 'publish-contacts',
  'publish contacts search': 'publish-contacts',
  'publish tab email': 'publish-email',
  'publish email step connect': 'publish-email',
  'publish email step who': 'publish-email',
  'publish email step link': 'publish-email',
  'publish email step send': 'publish-email',
  'publish email audience all': 'publish-email',
  'publish email audience imported': 'publish-email',
  'publish email audience leads': 'publish-email',
  'publish email audience landing': 'publish-email',
};
