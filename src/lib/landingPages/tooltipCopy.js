/**
 * Help text for the newer Video Pages controls. One place, so the words can be tested (every control has text,
 * nothing is empty, no sales words) and reused. Each line says what remix's code does; no promises beyond that.
 * Numbers quoted here come from the code: groups of 5 (CHUNK_SIZE in campaignPanel), batches of 200 (MAX_BATCH),
 * 3 tries (MAX_ATTEMPTS), 1000 CSV rows (MAX_CONTACTS_PER_IMPORT), a 5 MB CSV file, a 1.8 second redirect pause.
 * Ported from OpenHiggsBolt src/apps/video-pages/tooltipCopy.ts, minus the controls remix does not have
 * (brand logo/fonts fields, Apply brand kit, after-send rules) and plus the remix-only ones
 * (Videos step, "replace the other version" save message, click table, People, expiry message/redirect).
 */

/** @type {Record<string, { label: string, text: string }>} */
export const VP_TIPS = {
  brandKit: { label: 'Brand kits', text: 'The colours, fonts, logo and tagline of this page, saved under a name. Using a kit on another page changes its accent and fonts only where they stay readable; the page\'s text is not touched. Up to 20 kits.' },
  savedProfilePicker: { label: 'Start from a saved business', text: 'Lists the businesses you already saved in Personalization or Video Outreach. Using one starts the page from that saved profile instead of reading the website again. You still check and approve every fact and picture, and nothing is published.' },
  saveToClients: { label: 'Save to my clients', text: 'Saves this reviewed profile to your clients so Personalization and Video Outreach can start from it. It happens only when you press the button. When you are signed in the copy is also kept in your account.' },
  businessProfileControl: { label: 'Business profile', text: 'Pick one of your saved businesses, see what it holds and tick what this page may use. Picking one reads no website. Text you edited by hand is kept unless you ask to replace it. Refresh re-reads your account copy, only when you press it.' },
  libraryPanel: { label: 'Brand kits, saved sections and my templates', text: 'Your reusable work. It is kept in this browser and, when you are signed in, saved to your account so it follows you to another computer. Only you can see it.' },
  savedSections: { label: 'Saved sections', text: 'One section of this page, saved so you can add it to another page. Private values such as keys and tracking ids are left out. Text you typed is kept, so read it before you reuse it.' },
  myTemplates: { label: 'My templates', text: 'This page\'s whole design saved under a name. The video, contacts, leads, publish settings and website data are left out. Up to 30 templates.' },
  pageTypeFilter: { label: 'Page type', text: 'Narrows the design list to one kind of page: a video sales letter, a product demonstration, a service proposal, a one-screen page or a local business page. The design you are using always stays in the list.' },
  embedControls: { label: 'Embed on your website', text: 'Responsive keeps the shape and shrinks to fit a narrow screen, up to the width you set. Fixed uses exactly the width and height shown, and scrolls sideways on a narrower screen.' },
  qualificationPanel: { label: 'Form and scoring', text: 'Add questions after the form\'s own boxes, split them into up to 4 steps, and show a box only when an earlier answer matches. Visitors see the questions, never the scores. The rule text is stored with the page, so keep anything private out of it.' },
  qualificationPresets: { label: 'Standard questions', text: 'Budget, start date and interest, each optional. Adding one puts it at the end of the form unless the form already asks the same box.' },
  scoringRules: { label: 'Scoring rules', text: 'You choose the points for each answer, from -100 to 100, up to 20 rules. The total is shown with the reason for each rule. It adds up your choices; it is not a forecast of who will buy.' },
  featuredItem: { label: 'Featured item', text: 'The product or service the top of the page promotes. Its name, text, price, picture and main button fill the first section. Only items you approved are listed, and words you typed yourself are kept. "Let the page decide" leaves the choice to the page.' },
  featuredVideo: { label: 'Featured video', text: 'A video found on the website that you approved. It plays at the top instead of the page\'s own video. Leave it on "My own video (as it is)" to keep the one you chose.' },
  useOnMyPage: { label: 'Use on my page', text: 'Only what you tick reaches the page. Anything left unticked stays in the saved profile but is never added to a page.' },
  brandColor: { label: 'Brand colours', text: 'Colours read from the website. Tick the ones the page may use; an unticked colour is never applied.' },
  brandFont: { label: 'Brand fonts', text: 'Fonts read from the website. Tick this to let the page use them. Leave it unticked to keep the design\'s own fonts.' },
  personalLinks: { label: 'Personal links', text: 'Each contact gets their own link. Their name and company fill the {{tokens}} on the page, and you see who watched. Email stays private. Anyone without that link sees the standard page. Publish the page first so the links work.' },
  csvImport: { label: 'CSV files', text: 'Up to 1000 rows and 5 MB per import. Columns such as first name, company and email are matched for you; change any column, or choose Ignore. Rows that cannot be used are skipped, and the reason is shown before you import.' },
  bulkSelect: { label: 'Choose which businesses', text: 'Select all or Select none changes every saved business in the list. Only ticked ones are added as contacts, up to 200 per batch.' },
  bulkConcurrency: { label: 'How fast it runs', text: 'Contacts are added 5 at a time, one group after the other, so a closed tab or an error loses at most one small group. A batch holds up to 200 contacts.' },
  bulkRetryCancel: { label: 'Batch controls', text: 'Cancel stops after the group in progress and keeps everything already finished. Resume carries on after an interruption such as a closed tab. Retry failed tries only the failed ones again; each item is tried at most 3 times.' },
  bulkSameName: { label: 'Same business name', text: 'When two saved businesses have the same name, the tool cannot tell which one a contact means, so their pages are not filled from either. Give them different names.' },
  bulkBusinessLinks: { label: 'Use each business\'s own links', text: 'Off by default. When on, only calendar and hosted-checkout buttons already on the page are changed to that business\'s own booking or checkout link. Other buttons stay as they are.' },
  bulkVideos: { label: 'Videos step', text: 'A video made for a company is matched to the contact with that company. Videos from your library are never matched on their own, so pick one for each contact. A video that cannot be used is listed underneath.' },
  personalPageApproval: { label: 'Approve a personal page', text: 'Only approved pages are saved, and each shows only on that contact\'s own link. Remove deletes a saved personal page, and that link then shows the standard page.' },
  afterSubmit: { label: 'After the form is sent', text: 'What a visitor sees once they send the form: the thank-you message, a button with your link, or an automatic move to another page after a short pause. A button can use a web, mailto: or tel: link; a redirect needs an http or https link. A link that is not allowed falls back to the thank-you message.' },
  scheduleGoLive: { label: 'Go live at', text: 'Before this time the page is not served and visitors see "not available". Leave it empty to be live as soon as the page is published.' },
  scheduleExpiry: { label: 'Expires at', text: 'After this time the page stops being served. Visitors see the message, or are sent to the link, set below. It must be after the go-live time.' },
  expiryMessage: { label: 'After expiry', text: 'Shown instead of the page once it has expired. If you also give an https link, visitors are sent there instead of seeing the message.' },
  statViews: { label: 'Views', text: 'How many times the page was opened, counted from the stored visit events. A reload counts again. Visitors who send Do Not Track are not counted.' },
  statUnique: { label: 'Unique visitors', text: 'One per visit: a random id the browser keeps for that visit, with no person behind it, so someone who comes back later counts again. Shows a dash when there are no stored visit events.' },
  statPlays: { label: 'Plays', text: 'How many visits started the video. A visit that plays it twice counts once.' },
  statCompleted: { label: 'Completed', text: 'How many visits watched the video to the end.' },
  statCompletion: { label: 'Completion rate', text: 'Visits that finished the video divided by visits that started it. A dash means no visit started it.' },
  statClicks: { label: 'Button clicks', text: 'Clicks on the page\'s buttons, not counting booking and purchase links, which are listed separately in "Clicks by kind".' },
  statLeads: { label: 'Leads', text: 'Forms sent through the page\'s lead form, counted from the leads saved to your account, never from an event a browser sends.' },
  statLeadRate: { label: 'Lead conversion rate', text: 'Saved leads divided by unique visitors. A dash means there is nothing to divide by.' },
  statPeople: { label: 'People (personal links)', text: 'How many of your contacts opened the page through their own personal link.' },
  statBookingPurchase: { label: 'Booking and purchase clicks', text: 'A click on a calendar link counts as a booking click and a click on a hosted-checkout link as a purchase click. These show interest only: appointments and sales are not counted until a connected calendar or checkout confirms them, and none is connected here.' },
  publishShareCard: { label: 'Branded sharing pictures', text: 'A social card picture and a QR code in your accent colour, made in your browser from this page\'s title, colours and link. Download them to post or print. Nothing is uploaded or hosted.' },
  publishQr: { label: 'QR code', text: 'Downloads a QR code (SVG) of this page\'s link, made in your browser. Nothing is uploaded or hosted. Publish the page first so the link works.' },
  publishSlug: { label: 'Link name', text: 'A short name for the page address, for example /p/joes-pizza. Use 3 to 60 letters, numbers and single hyphens. The name is claimed when you save, and only one page can hold it. The old address with the page id keeps working.' },
  publishVisibility: { label: 'Who can see it', text: 'Public pages may appear in search. Anyone with the link is hidden from search but opens for anyone who has the link. Only me hides the page from every visitor; you still see it in the editor. Only me needs a database update and is offered once that is in place.' },
  saveConflict: { label: 'Changed elsewhere', text: 'A newer saved version exists, for example saved in another tab or on another device. Nothing was overwritten, and your edits stay in the editor and on this device. Press Save to choose: replace the other version with yours, or cancel and reload to see it first.' },
};

/** Words that sell instead of explain. The unit test fails if any appears in the copy. */
export const BANNED_WORDS = ['amazing', 'powerful', 'seamless', 'effortless', 'revolutionary', 'cutting-edge', 'game-changing', 'unlock', 'supercharge', 'boost', 'magic', 'instantly', 'easily', 'simply', 'best-in-class', 'world-class', 'stunning'];
