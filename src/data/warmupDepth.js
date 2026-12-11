// Long-form sections for the SmartWarmupAI feature pages (/email-warmup/<slug>/), merged over the short page data
// by data.mjs. A page here may replace its headline (h1) and lead, and adds `sections` (shown after "What you get"):
//   { h2, lead, items: [{ title, text }] }
// Every statement is grounded in what the studio and its Help site describe; nothing here promises inbox placement,
// a result, or a feature the dashboard does not have. No prices. Keep this file identical in every repo that serves the pages.

/** @type {Record<string, { h1?: string, lead?: string, sections: { h2: string, lead: string, items: { title: string, text: string }[] }[] }>} */
export const DEPTH = {
  warmup: {
    h1: 'Warm every mailbox up the way a real sender would',
    lead: 'A new mailbox has no history, and mailbox providers notice. Warmup gives each one a steady, human-looking routine of small exchanges before it carries a campaign, and keeps watching how that mail lands.',
    sections: [
      {
        h2: 'What warmup mail is',
        lead: 'Warmup is real email between mailboxes that are warming at the same time, kept deliberately small and plain.',
        items: [
          { title: 'Short plain-text messages', text: 'Each message is brief and unformatted. It carries no open or click tracking, so it behaves like ordinary correspondence rather than marketing.' },
          { title: 'Threads and replies', text: 'A mailbox picks a partner it has not used recently, then decides whether to start a thread or answer one, so the traffic has the back-and-forth of a real conversation.' },
          { title: 'Separate from your campaigns', text: 'Warmup uses its own content. Your campaign copy stays in your campaigns, and your contacts never receive warmup mail.' },
        ],
      },
      {
        h2: 'The ramp',
        lead: 'Volume starts low and climbs a little each day. You can change every number, or leave the defaults alone.',
        items: [
          { title: 'Start, increase, ceiling', text: 'The default plan opens at 10 emails a day, adds one a day and stops climbing at 40. A free Gmail or Outlook.com account tops out at 25.' },
          { title: 'Spread through the day', text: 'Sends are spread across your warmup hours with some jitter, never fired in one burst, on the days you choose.' },
          { title: 'Real numbers adjust themselves', text: 'The day\'s target is limited by how many partners are available, reduced and spaced out if a mailbox\'s health slips, and held where it is after a recent spam placement.' },
          { title: 'Start, pause, stop', text: 'Pause stops warmup in both directions. Stop ends participation entirely. Either way the ramp history and any holds are kept.' },
        ],
      },
      {
        h2: 'Health you can see',
        lead: 'Warmup does not guess where mail lands. It looks.',
        items: [
          { title: 'Every email is checked', text: 'When a warmup email reaches the partner\'s mailbox, SmartWarmupAI records whether it arrived in the inbox, a Gmail tab such as Promotions, or spam. Nothing is sampled.' },
          { title: 'Inbox rate per mailbox', text: 'The Accounts list shows each mailbox\'s inbox rate for the last seven days. Open it for the day-by-day split and a breakdown by recipient provider.' },
          { title: 'Failures surface quickly', text: 'Provider and sign-in errors from the last day appear on the mailbox\'s Warmup tab, so you can reconnect it instead of wondering why volume dropped.' },
        ],
      },
      {
        h2: 'Pools',
        lead: 'A pool is the group of mailboxes that warm one another.',
        items: [
          { title: 'One pool at a time', text: 'A mailbox belongs to exactly one pool. Lower-trust traffic is kept in its own pool so it does not mix into the reputation of the rest.' },
          { title: 'Standing travels with it', text: 'If a mailbox moves between pools, its warmup standing goes with it. A quarantine or block is not cleared by moving.' },
          { title: 'Spam only slows it down', text: 'Spam placement holds or reduces volume. Complaints and bounces can take a mailbox out of the exchange. Only clear abuse leads to a block.' },
        ],
      },
      {
        h2: 'Out of your way',
        lead: 'Warmup should not add clutter to the inbox you read every day.',
        items: [
          { title: 'Kept out of your inbox', text: 'Warmup messages are filtered out of the unified inbox, and your connected mail client can have them filed away as they arrive.' },
          { title: 'Cleaned up on a schedule', text: 'A retention setting removes old warmup mail from the mailbox so it does not pile up.' },
          { title: 'Never a placement promise', text: 'Warmup builds a track record. It does not guarantee that any email reaches the inbox.' },
        ],
      },
    ],
  },

  mailboxes: {
    h1: 'Bring every mailbox you send from into one place',
    lead: 'Connect Google, Microsoft or any mail server, see the health of every account on one list, and set sending limits mailbox by mailbox.',
    sections: [
      {
        h2: 'Connect almost anything',
        lead: 'Use the account you already have.',
        items: [
          { title: 'Google and Microsoft', text: 'Sign in with Gmail, Google Workspace or Microsoft to connect an account.' },
          { title: 'Any IMAP and SMTP server', text: 'Add other providers with their server details. A server with its own certificate is supported too.' },
          { title: 'Reconnect without losing history', text: 'If a sign-in expires or a password changes, reconnect the account and keep its settings, tags and warmup history.' },
        ],
      },
      {
        h2: 'Health on one list',
        lead: 'The Accounts list is built to tell you which mailbox needs attention.',
        items: [
          { title: 'A status for every account', text: 'Each mailbox shows its connection state, how it is warming and its current health band, with amber for warnings and red only for real account problems.' },
          { title: 'Filter and group', text: 'Filter by status, provider or tag. Tag mailboxes by client or domain, then send a campaign from a tag instead of picking accounts by hand.' },
          { title: 'A drawer for each mailbox', text: 'Open any mailbox for its overview, deliverability, analytics, warmup, sending and settings tabs in one place.' },
        ],
      },
      {
        h2: 'Many mailboxes at once',
        lead: 'Setting up a roster should not mean the same form fifty times.',
        items: [
          { title: 'Bulk connect', text: 'Add many accounts in one go, then apply the same warmup and sending settings to all of them.' },
          { title: 'Let a client connect their own', text: 'Send a connect link so a client signs in to their own mailbox themselves, without ever sharing a password with you.' },
        ],
      },
      {
        h2: 'Sending controls',
        lead: 'Every mailbox has its own limits and its own details.',
        items: [
          { title: 'Daily cap and minimum gap', text: 'Set how much each mailbox may send in a day and how long it waits between emails.' },
          { title: 'Your own tracking domain', text: 'Give a mailbox a tracking domain on your own domain, so links point at an address you control.' },
          { title: 'Signatures and sent copies', text: 'Apply one signature to many mailboxes, and decide whether sent mail is also kept and filed in the mailbox itself.' },
        ],
      },
      {
        h2: 'What gets synced',
        lead: 'Your inbox arrives with its recent history, so conversations are not cut off at the moment you connect.',
        items: [
          { title: 'The last 90 days', text: 'The most recent 90 days come in newest first, up to 5,000 messages, and new mail syncs alongside.' },
          { title: 'Folders you can skip', text: 'Tell a mailbox not to sync a folder, for example one that another tool fills. Inbox, sent, drafts, spam, trash and archive always sync.' },
        ],
      },
    ],
  },

  campaigns: {
    h1: 'Sequences that read like one person writing back',
    lead: 'Build a sequence on a canvas, test up to six versions of any email, and let follow-ups stay in the same conversation until the lead replies.',
    sections: [
      {
        h2: 'Writing a step',
        lead: 'Each step is an email, a wait or a decision, and the email editor is built for plain, personal messages.',
        items: [
          { title: 'Test up to six versions', text: 'Turn on A/B testing for a step and add up to five variants beside the original. Drag the traffic split or balance it evenly.' },
          { title: 'Variables and AI help', text: 'Insert contact fields, fall back to a default when a field is empty, and use Write with AI for a first draft you then edit.' },
          { title: 'Plain text, attachments, preview', text: 'Keep it plain, add attachments where they belong, and preview the email rendered the way it will be sent before anything goes out.' },
        ],
      },
      {
        h2: 'Follow-ups',
        lead: 'A follow-up should feel like a reply, not a new pitch.',
        items: [
          { title: 'Same thread', text: 'A follow-up can reply inside the conversation it follows, so the lead sees one thread instead of a pile of unrelated emails.' },
          { title: 'Stops when it should', text: 'A sequence stops on a reply, can stop when a meeting is booked, and can leave a lead alone when they are also in another campaign.' },
          { title: 'Branch on behaviour', text: 'Send different next steps depending on whether the lead opened, clicked or replied, and route replies by what they say.' },
          { title: 'Wait and spacing', text: 'Set the wait between steps, with spacing that keeps follow-ups from landing as a block.' },
        ],
      },
      {
        h2: 'Leads',
        lead: 'See every lead, where it stands and what happens next.',
        items: [
          { title: 'Statuses at a glance', text: 'Each lead shows whether it is waiting, in progress, replied, bounced or finished, and who has opened, clicked or replied.' },
          { title: 'What a lead does next', text: 'Open one lead to see the step it is on and when the next email is due.' },
          { title: 'Out of office and pauses', text: 'Hold one lead\'s sequence without unsubscribing them, and let away messages with a return date pause it until then.' },
        ],
      },
      {
        h2: 'Sending',
        lead: 'Your schedule and your limits decide when mail goes out.',
        items: [
          { title: 'Rotate across mailboxes', text: 'Send from mailboxes picked by tag, by hand or all active ones, with volume spread across them instead of piled onto one.' },
          { title: 'Today\'s plan, worked out', text: 'See how many emails each mailbox will send today and why, given its cap, its ramp-up and the campaign\'s own schedule.' },
          { title: 'Ramp-up and limits', text: 'Start a campaign gently and let it rise, with a daily limit per mailbox and sending days and hours that fit the leads you are writing to.' },
          { title: 'A campaign that pauses itself', text: 'If its mailboxes are gone or its list runs out, a campaign stops instead of quietly widening to mailboxes you never chose.' },
        ],
      },
    ],
  },

  inbox: {
    h1: 'Every reply from every mailbox, already sorted',
    lead: 'Replies from all your mailboxes arrive in one inbox, tagged as they come in, with the automated mail kept out of the way.',
    sections: [
      {
        h2: 'Labels everyone understands',
        lead: 'A label means the same thing on a contact, a conversation and a form.',
        items: [
          { title: 'A shared set of labels', text: 'Labels are one list for the whole workspace. A label anyone creates is available to everyone, and the next teammate sees it on the conversation.' },
          { title: 'Added automatically', text: 'Automatic tagging adds labels such as Interested, Meeting or Pricing alongside your own. It never removes a label a person applied.' },
          { title: 'Filter with one click', text: 'Each label shows its own count in the sidebar, so you can open just the hot replies.' },
        ],
      },
      {
        h2: 'Automated mail stays quiet',
        lead: 'Auto-replies, receipts and codes should not compete with people.',
        items: [
          { title: 'Views that sort themselves', text: 'Action required, Hot leads, Needs a reply, Follow up, Declined and Automated sit beside Drafts, Sent, Archive, Spam and Trash.' },
          { title: 'Your own mail, too', text: 'Warmup traffic from other services can be filed away, so the list shows conversations rather than noise.' },
        ],
      },
      {
        h2: 'Clear a morning from the keyboard',
        lead: 'The inbox is built for working through replies quickly.',
        items: [
          { title: 'Keyboard shortcuts', text: 'Move between conversations, reply, archive and snooze without reaching for the mouse.' },
          { title: 'Act without opening', text: 'Hover a row to archive or file it, or tick several and apply mark read, snooze, archive or delete to all of them.' },
          { title: 'Snooze and send later', text: 'Hide a conversation until it matters again, and schedule a reply to go out later.' },
        ],
      },
      {
        h2: 'A drafted reply, when you want one',
        lead: 'The inbox agent writes a draft. You decide whether it goes.',
        items: [
          { title: 'Off until you turn it on', text: 'The agent is an explicit choice. Nothing is drafted until you enable it.' },
          { title: 'Grounded in the conversation', text: 'A draft uses the whole thread, the contact\'s record, their campaign and your workspace voice, so it answers what was actually asked.' },
          { title: 'You approve every one', text: 'Review the draft, then approve and send or discard it. Nothing leaves without your say-so.' },
        ],
      },
      {
        h2: 'Room to change your mind',
        lead: 'Sending from a shared inbox needs a few safeguards.',
        items: [
          { title: 'Undo send', text: 'Instant sends wait a few seconds, with a countdown and a Cancel button that returns the email to the composer intact.' },
          { title: 'Reply from the right mailbox', text: 'Choose which mailbox a reply comes from, so the contact keeps hearing from the address they wrote to. Forward, or pause that contact\'s follow-ups.' },
          { title: 'Templates and booking links', text: 'Insert a saved reply or a booking link while you write.' },
        ],
      },
    ],
  },

  'lead-finder': {
    h1: 'Find the businesses worth emailing, on a map',
    lead: 'Search by business type and place, draw the area you want, score and filter what you find, then add the best results to your contacts.',
    sections: [
      {
        h2: 'Search an area',
        lead: 'Start from the place you sell into.',
        items: [
          { title: 'Category or free text', text: 'Pick a business type or type what you are looking for, then search the part of the map you are looking at.' },
          { title: 'Draw your own shape', text: 'Draw a rectangle, a circle or a custom outline to search exactly the area you mean, and lasso several results at once.' },
          { title: 'Saved searches', text: 'Keep a search so a teammate can run the same one again later.' },
        ],
      },
      {
        h2: 'People and emails',
        lead: 'A business is only useful once you can reach someone there.',
        items: [
          { title: 'Read the website', text: 'The finder reads a business\'s site for emails, social links and the people it names.' },
          { title: 'Find one person\'s address', text: 'Enter a name and a title to work out a likely address, or add someone whose address you already know.' },
          { title: 'Your own sources', text: 'Connect your own search source in Integrations if you want to use it for finding results.' },
        ],
      },
      {
        h2: 'Score, filter and organize',
        lead: 'Spend your time on the best prospects.',
        items: [
          { title: 'Color the map', text: 'Show results by reachability, status, score or rating so strong prospects stand out.' },
          { title: 'Filter the list', text: 'Narrow results with filters and organize them into the groups you work from.' },
          { title: 'Export or add', text: 'Export the list, or add what you found to your contacts and into a campaign.' },
        ],
      },
    ],
  },

  crm: {
    h1: 'From the first email to a booked meeting, in one place',
    lead: 'Every send, open, click and reply lands on the contact\'s timeline, deals and tasks live next to it, and bookings arrive on their own.',
    sections: [
      {
        h2: 'Contacts with a timeline',
        lead: 'One page for everything a person did.',
        items: [
          { title: 'Activity timeline', text: 'See each email sent, opened, clicked and replied to, plus labels, notes and where the contact came from.' },
          { title: 'Custom fields and labels', text: 'Add the fields your team uses, label contacts, then filter, sort and choose the columns you want.' },
          { title: 'Edit one or many', text: 'Change a single contact, or select many and update them together.' },
        ],
      },
      {
        h2: 'Import a messy spreadsheet',
        lead: 'Bring in a CSV, TSV or Excel file without cleaning it first.',
        items: [
          { title: 'Map, review, import', text: 'Match each column to a field, preview the contacts they will become, then import. Files up to 50 MB and 50,000 rows are accepted.' },
          { title: 'Know what you are importing', text: 'A review step reports rows missing a usable address and what the list looks like before anything is written.' },
          { title: 'Sync from a sheet', text: 'Pull from a Google Sheet on demand through the same mapping screen.' },
        ],
      },
      {
        h2: 'Deals and tasks',
        lead: 'Nothing answered waits in an inbox nobody checks.',
        items: [
          { title: 'Pipelines and deals', text: 'Move deals through the stages of a pipeline you define, with the contact\'s history one click away.' },
          { title: 'A task list for the workspace', text: 'Tasks carry a type, due date, priority, status and owner, with a table view and a view grouped by due date.' },
          { title: 'Replies can open follow-ups', text: 'Use an automation to turn a positive reply into a deal or a task for the right person.' },
        ],
      },
      {
        h2: 'Already have a CRM?',
        lead: 'Keep it as the source of truth.',
        items: [
          { title: 'HubSpot or Pipedrive mode', text: 'Run the workspace\'s CRM on HubSpot or Pipedrive, with contacts and activity kept in step.' },
          { title: 'Salesforce sync', text: 'Sync activity to the timeline, write lead status back, and carry opt-outs in both directions.' },
          { title: 'Bookings arrive', text: 'Calendly and Cal.com meetings are tracked on the contact when they are booked, rescheduled or canceled.' },
        ],
      },
    ],
  },

  automations: {
    h1: 'When this happens, do that, without writing code',
    lead: 'A reply, a booking, a bounce or a form submission can start a flow that branches, posts to Slack, updates your CRM and adds people to campaigns, all on one canvas.',
    sections: [
      {
        h2: 'When: anything can start a flow',
        lead: 'Pick the event that should kick things off.',
        items: [
          { title: 'Replies, bounces and unsubscribes', text: 'React to a reply, a bounce, an unsubscribe or a spam complaint as it happens.' },
          { title: 'Meetings and forms', text: 'Start from a form submission, a new contact, or a meeting that is booked, rescheduled or canceled.' },
          { title: 'Warmup and webhooks', text: 'Start when a mailbox\'s warmup health changes, when an outside system posts to the automation\'s own URL, or from a campaign step.' },
        ],
      },
      {
        h2: 'Then: act in your tools',
        lead: 'Conditions decide the path, and actions do the work.',
        items: [
          { title: 'Branch with conditions', text: 'Test the event\'s data, including the reply\'s intent and its labels, to send different events down different paths.' },
          { title: 'Tell the team', text: 'Post a card to Slack or Discord with the contact and subject, or call any URL with a webhook.' },
          { title: 'Update your CRM', text: 'Create or update a HubSpot contact, Pipedrive person, Salesforce record or Close lead.' },
          { title: 'Create contacts and enrol them', text: 'Make or update a contact from the event, label it and add it to a campaign.' },
        ],
      },
      {
        h2: 'AI steps',
        lead: 'Let a model read the reply and decide.',
        items: [
          { title: 'Classify, extract, generate', text: 'Ask a model to label a reply, pull out a field such as a date or a name, or draft text for a later step.' },
          { title: 'Ask a yes or no question', text: 'A condition can ask the model a plain-language question about the event and branch on the answer.' },
        ],
      },
      {
        h2: 'Testing and history',
        lead: 'See every run, and catch what fails.',
        items: [
          { title: 'Test before you rely on it', text: 'Run an automation against a sample event and see what each step would do.' },
          { title: 'A history of runs', text: 'Open any past run to see which path it took and where it stopped.' },
          { title: 'An error branch', text: 'Give a step an on-error path so a failing action alerts someone instead of failing silently.' },
        ],
      },
      {
        h2: 'Recipes teams set up first',
        lead: 'A few flows that earn their keep on day one.',
        items: [
          { title: 'Interested replies become deals', text: 'When a reply is classified as interested, create a deal and a task for the owner and ping the channel.' },
          { title: 'Form leads go straight into a campaign', text: 'When a form comes in, create the contact and enrol it in the right campaign.' },
          { title: 'A throttled mailbox reaches the right person', text: 'When a mailbox\'s warmup health changes, send the details to whoever manages that mailbox.' },
        ],
      },
    ],
  },

  sending: {
    h1: 'Every mailbox keeps a workday, like the person who owns it',
    lead: 'Sending behavior gives each mailbox its own start time, lunch break, pace and finish, in its own timezone, so mail goes out over a working day instead of in a burst.',
    sections: [
      {
        h2: 'Ranges, not fixed values',
        lead: 'A new workday is rolled for each mailbox every morning.',
        items: [
          { title: 'Start and finish', text: 'Mailboxes open at a slightly different minute each day, and nothing is scheduled after the day\'s rolled finish.' },
          { title: 'A lunch break', text: 'A quiet gap in the middle of the day, with its own start and length drawn each day.' },
          { title: 'Uneven spacing', text: 'The delay between emails is drawn fresh for every send, so the gaps are never the same twice.' },
          { title: 'A daily target', text: 'By default a mailbox aims for about 30 cold emails a day, capped per hour so the day does not land in a single burst.' },
        ],
      },
      {
        h2: 'Several limits, working together',
        lead: 'An email goes out only when every limit agrees.',
        items: [
          { title: 'The mailbox\'s workday', text: 'Working days, hours and breaks in the mailbox\'s own timezone.' },
          { title: 'The campaign\'s schedule', text: 'The campaign\'s own sending days, hours and per-mailbox daily limit.' },
          { title: 'The recipient\'s day', text: 'Optionally hold each email until the clock where the recipient reads mail reaches the hour you chose.' },
        ],
      },
      {
        h2: 'Your mailbox sends your email',
        lead: 'Mail leaves through the mailbox you connected.',
        items: [
          { title: 'A familiar address', text: 'Recipients see the mailbox they know, signed in to the provider, rather than a relay they have never heard of.' },
          { title: 'Your own tracking domain', text: 'Tracked links can use a domain of your own instead of a shared one.' },
        ],
      },
      {
        h2: 'More mailboxes, never one pushed harder',
        lead: 'Volume grows by adding senders.',
        items: [
          { title: 'Spread across mailboxes', text: 'A campaign rotates across its senders, so adding a mailbox adds capacity without raising any one mailbox\'s load.' },
          { title: 'Choose ranges to fit', text: 'Tighten or widen each range to suit the way your recipients work, and keep the defaults if you are unsure.' },
        ],
      },
    ],
  },

  analytics: {
    h1: 'Cold email numbers you can make decisions with',
    lead: 'Analytics counts people, not machines. Bots, scanners and opens classified as automated are recorded but never counted, so opens and replies are not inflated by machine traffic.',
    sections: [
      {
        h2: 'What counts',
        lead: 'Machines are recorded, never counted.',
        items: [
          { title: 'Bots are filtered', text: 'Crawlers, link previews, prefetches and security gateways that announce themselves are served normally but never counted.' },
          { title: 'Auto-opens are shown separately', text: 'Opens classified as automated, such as instant opens and many privacy-proxy fetches, are kept as proof of delivery and listed as auto-opens that do not count.' },
          { title: 'Sent, opened, clicked, replied, bounced', text: 'Every rate is explained, with positive replies counted on their own so you can see interested leads, not just activity.' },
        ],
      },
      {
        h2: 'Per campaign',
        lead: 'See which step earns the replies.',
        items: [
          { title: 'Step performance', text: 'Compare every step of a sequence side by side, with daily and hourly charts.' },
          { title: 'Choose your period', text: 'View the last 7, 30 or 90 days, all time, or a custom range. A period follows the emails sent in it, however late the replies come.' },
          { title: 'A live activity feed', text: 'Watch individual opens, clicks, replies and bounces as they arrive.' },
        ],
      },
      {
        h2: 'Down to the inbox',
        lead: 'Find the mailbox at fault.',
        items: [
          { title: 'Per-mailbox results', text: 'See how each sending mailbox performs, not just the campaign it sent for.' },
          { title: 'How an open was read', text: 'Each open records what it was read on, such as the device and mail client.' },
        ],
      },
      {
        h2: 'A/B tests',
        lead: 'No winner on a handful of sends.',
        items: [
          { title: 'Compare variants fairly', text: 'See how each version of a step performs and pick a winner once the numbers are meaningful.' },
          { title: 'Share with your team', text: 'Campaign analytics are shared across the workspace for members with permission to view them.' },
        ],
      },
    ],
  },

  deliverability: {
    h1: 'Know where your email lands before your prospects do',
    lead: 'Each mailbox is judged on its own reputation, checked at the domain level, and slowed down when it slips, so one bad mailbox does not take the rest down with it.',
    sections: [
      {
        h2: 'One mailbox at a time',
        lead: 'Every mailbox is its own sender with its own limits.',
        items: [
          { title: 'Health bands', text: 'A mailbox is healthy, on watch, throttled, in quarantine or blocked. Watch starts at 10% spam placement and throttled at 20%.' },
          { title: 'Slowed before it is stopped', text: 'A mailbox that slips has its volume reduced and spaced out first. Stronger measures are kept for complaints, high bounce rates and clear abuse.' },
          { title: 'Lifts on its own', text: 'Watch and throttled bands lift automatically once the signals recover.' },
        ],
      },
      {
        h2: 'Sending domains',
        lead: 'Every domain checked, with the fix spelled out.',
        items: [
          { title: 'SPF, DKIM and DMARC', text: 'Check each sending domain\'s authentication records and see exactly which one is missing or wrong.' },
          { title: 'Records to paste', text: 'Where a record is needed, the exact value is shown ready to copy into your DNS.' },
          { title: 'Failing domains stop sending', text: 'A domain that fails authentication is held back until it is fixed, so you do not send mail that cannot pass.' },
        ],
      },
      {
        h2: 'The Advisor',
        lead: 'It tells you what is wrong and offers to fix it.',
        items: [
          { title: 'Findings by severity', text: 'Problems are listed with how serious they are and the evidence behind them.' },
          { title: 'Fix with an agent', text: 'Let an agent make the change, or follow the steps and paste the records yourself.' },
          { title: 'Snooze or dismiss', text: 'Hide a finding for a week or a month, or stop suggesting it until the problem returns.' },
        ],
      },
      {
        h2: 'Placement tests',
        lead: 'Find out where a real email lands.',
        items: [
          { title: 'Seed inboxes across providers', text: 'Send a copy of your email from one of your mailboxes to a panel of seed inboxes at different providers.' },
          { title: 'See the result per copy', text: 'Each copy is reported as primary inbox, a Gmail tab, spam, or not delivered at all.' },
        ],
      },
      {
        h2: 'Suppression and verification',
        lead: 'Once someone opts out, every campaign knows.',
        items: [
          { title: 'Never emailed again', text: 'A bounce that clearly says the address cannot receive mail, a spam complaint or an unsubscribe suppresses the contact across the workspace.' },
          { title: 'Checked before sending', text: 'New contacts are verified in the background, and undeliverable addresses are skipped before they become hard bounces.' },
          { title: 'An opt-out in every email', text: 'Each campaign email carries a simple way to stop hearing from you, by reply or by link.' },
        ],
      },
    ],
  },

  integrations: {
    h1: 'Works with the tools you already use',
    lead: 'Send replies to your CRM, alerts to Slack and bookings from your calendar, mostly with one sign-in, and use signed webhooks for everything else.',
    sections: [
      {
        h2: 'CRM',
        lead: 'Run your CRM on another tool, or keep it in step.',
        items: [
          { title: 'HubSpot and Pipedrive', text: 'Connect with one click and either push contacts on reply or run the whole workspace\'s CRM there.' },
          { title: 'Salesforce', text: 'Two-way sync with activity on the timeline, lead status written back and opt-outs both ways.' },
          { title: 'Close', text: 'Connect with an API key and create or update a lead when someone replies.' },
        ],
      },
      {
        h2: 'Slack and Discord',
        lead: 'Work replies without leaving chat.',
        items: [
          { title: 'Notifications to channels or DMs', text: 'Route replies, bounces and warmup health alerts where your team already looks.' },
          { title: 'Work replies in Slack', text: 'Read and act on inbox replies from a channel, and ask the AI assistant from Slack.' },
        ],
      },
      {
        h2: 'In and out',
        lead: 'Every event out to your own code, and every booking back in.',
        items: [
          { title: 'Zapier, Make and n8n', text: 'Fan events out to any of them with your API key, and carry them into the apps those tools connect to.' },
          { title: 'Calendly and Cal.com', text: 'Bookings, reschedules and cancellations land on the contact automatically.' },
          { title: 'Data sources', text: 'Import Apollo lists and enrich contacts with your own credits, or run rows from a Clay table in and replies back out.' },
        ],
      },
      {
        h2: 'Verify before you send',
        lead: 'Use the verification service you already pay for.',
        items: [
          { title: 'MillionVerifier and CleanMyList', text: 'Check every contact\'s address through your own account instead of the built-in check.' },
        ],
      },
      {
        h2: 'Webhooks for the rest',
        lead: 'If there is no connector, there is a webhook.',
        items: [
          { title: 'Signed deliveries', text: 'Every delivery is signed, so your receiver can confirm it came from here.' },
          { title: 'A delivery log', text: 'See each delivery, and redeliver a failed event with a click.' },
        ],
      },
    ],
  },

  developers: {
    h1: 'Everything in the dashboard is an API call',
    lead: 'Add contacts, launch campaigns, read replies and react to events from your own code, with scoped keys, signed webhooks and clear errors.',
    sections: [
      {
        h2: 'Five ways in',
        lead: 'Pick the one that fits the job.',
        items: [
          { title: 'The command line', text: 'Create a campaign, check mailbox health, read the inbox and move contacts in and out from your terminal.' },
          { title: 'An MCP server', text: 'Connect an AI client with OAuth or an API key, with the right tools exposed for it.' },
          { title: 'JavaScript and TypeScript', text: 'A typed client with auto-pagination, automatic retries and a live event stream.' },
          { title: 'Python and Go', text: 'The same surface in two more languages, so a back end in either fits in.' },
          { title: 'Plain HTTPS and JSON', text: 'Call the REST API directly with any client, with an OpenAPI description for generating your own.' },
        ],
      },
      {
        h2: 'Webhooks',
        lead: 'Every event, signed and logged.',
        items: [
          { title: 'Choose your events', text: 'Subscribe to the events you care about and verify your endpoint before it goes live.' },
          { title: 'Signed and verifiable', text: 'Each delivery carries a signature over the raw body that your receiver checks.' },
          { title: 'Retried and replayable', text: 'Failed deliveries are retried, an endpoint that keeps failing is switched off, and any delivery can be redelivered from the log.' },
        ],
      },
      {
        h2: 'Realtime',
        lead: 'The stream the dashboard runs on.',
        items: [
          { title: 'Live events', text: 'Watch events as they happen from the command line or through the SDKs.' },
        ],
      },
      {
        h2: 'Built to be relied on',
        lead: 'Permissions and errors you can plan around.',
        items: [
          { title: 'Scoped keys', text: 'Give each key only the permissions it needs, and use OAuth apps when you act for other people.' },
          { title: 'Errors with a code', text: 'Failures return a stable error code you can branch on, not just a message to read.' },
          { title: 'Safe retries', text: 'Send an Idempotency-Key with a request and repeating it returns the stored response instead of doing the work twice.' },
        ],
      },
    ],
  },

  founders: {
    h1: 'Cold outreach for founders, without risking your own inbox',
    lead: 'Keep founder@ for your real conversations. Set up separate sending mailboxes, warm them, and let the replies come to one inbox you can work through in minutes.',
    sections: [
      {
        h2: 'Why not just use your own inbox?',
        lead: 'Three ways one inbox lets a founder down.',
        items: [
          { title: 'One inbox carries everything', text: 'Customers, investors and cold prospects all land in the same place, and a bad week of outreach can hurt the mail that matters most.' },
          { title: 'Replies wait for you', text: 'Cold replies sit between everything else and get answered late, when they are already cold.' },
          { title: 'One mailbox hits a ceiling', text: 'A single mailbox can only send so much a day before you are pushing it harder than it should go.' },
        ],
      },
      {
        h2: 'The setup',
        lead: 'Six steps, most of them done once.',
        items: [
          { title: 'Send cold from a separate domain', text: 'Use a domain that is not your main one, so your company domain stays out of it.' },
          { title: 'Connect a few mailboxes', text: 'Three or four sending mailboxes is plenty to start, each with its own limits.' },
          { title: 'Publish SPF, DKIM and DMARC', text: 'The deliverability page shows which records are missing and the exact values to add.' },
          { title: 'Warm them up', text: 'Start warmup on every mailbox and give it time before the first campaign.' },
          { title: 'Write in plain text', text: 'Short and personal beats designed. Keep it plain.' },
          { title: 'Judge by replies, not opens', text: 'Opens are the weakest signal. Reply rate and positive replies tell you more.' },
        ],
      },
      {
        h2: 'A week, once warmed',
        lead: 'At the default pace of about 30 emails a mailbox a day, five mailboxes send roughly 150 a weekday.',
        items: [
          { title: 'About 750 emails a week', text: 'Spread across mailboxes and across the working day, rather than in one burst.' },
          { title: 'founder@ sends none of them', text: 'Replies come to one inbox with labels, so the interested ones are the first you see.' },
        ],
      },
    ],
  },

  agencies: {
    h1: 'Every client\'s outreach, from one account',
    lead: 'Give each client a workspace with its own mailboxes, contacts, campaigns and reports, while your team works from one agency view.',
    sections: [
      {
        h2: 'Kept apart',
        lead: 'Each client sees only their own work.',
        items: [
          { title: 'A workspace per client', text: 'Open a new workspace for a client, or bring in one you already own. Each keeps its own data and members.' },
          { title: 'View as a client', text: 'See a client\'s workspace exactly as they do before you share anything with them.' },
          { title: 'Staff and roles', text: 'Add your own team to the agency and give each person only the access their job needs.' },
        ],
      },
      {
        h2: 'Client access',
        lead: 'Invite the client, and pick what they can touch.',
        items: [
          { title: 'Client connect links', text: 'Send a link so a client connects their own mailbox themselves, without sharing a password.' },
          { title: 'Client roles', text: 'Give a client a role with exactly the permissions you want, from read-only reports to running their own campaigns.' },
          { title: 'Copy campaigns across', text: 'Build a campaign once and copy it to a client\'s workspace.' },
        ],
      },
      {
        h2: 'Reporting your clients can read',
        lead: 'Show results without giving anyone a login.',
        items: [
          { title: 'Client reports', text: 'Share reports and send them by email so clients see the results without opening the dashboard.' },
          { title: 'White-label', text: 'Put your own name, logo, accent colour and website on the pages clients see, and serve the dashboard from your own domain.' },
        ],
      },
      {
        h2: 'One pool, shared on purpose',
        lead: 'Clients share one sending pool, with limits that still protect every mailbox.',
        items: [
          { title: 'A shared send pool', text: 'Every client workspace sends from one monthly pool, with an optional cap per client.' },
          { title: 'Per-mailbox safety still applies', text: 'One client cannot push a mailbox past its own limits, whatever is left in the pool.' },
          { title: 'Agency inbox and home', text: 'See activity across clients in one place, and jump into whichever workspace needs you.' },
        ],
      },
    ],
  },

  sales: {
    h1: 'Outreach your whole sales team can share',
    lead: 'Every rep sends from their own mailbox, volume is shared across the team, and each reply goes back to the person who wrote to the contact.',
    sections: [
      {
        h2: 'One mailbox per rep',
        lead: 'A shared sales@ address carries everyone\'s mistakes.',
        items: [
          { title: 'Reputation stays personal', text: 'Each rep builds their own mailbox\'s track record, so one rep\'s mistake does not drag down the others.' },
          { title: 'Warm and limit each one', text: 'Every mailbox warms up and has its own daily cap and workday.' },
          { title: 'Rotation picks a rep', text: 'A campaign rotates across the reps\' mailboxes, so volume is shared rather than stacked on one.' },
        ],
      },
      {
        h2: 'Replies find the right rep',
        lead: 'The follow-up and the reply both stay with the person the contact heard from.',
        items: [
          { title: 'Follow-ups stay with them', text: 'A sequence continues from the mailbox that started it, or from another one you choose.' },
          { title: 'The reply lands with them', text: 'Answers reach the unified inbox, labelled and ready to work.' },
          { title: 'A task opens for them', text: 'An automation can create a task or a deal for the rep whose email got the reply.' },
        ],
      },
      {
        h2: 'Your stack',
        lead: 'Keep the CRM and the chat your team already uses.',
        items: [
          { title: 'CRM sync', text: 'Run on HubSpot or Pipedrive, or sync with Salesforce, so reps stay in the tool they know.' },
          { title: 'Slack alerts', text: 'Send replies and bounces to a channel, or to the rep directly.' },
          { title: 'Roles for the team', text: 'Invite teammates and give each the permissions that fit, from reading to running campaigns.' },
        ],
      },
    ],
  },

  recruiters: {
    h1: 'Candidate outreach that reads like a person wrote it',
    lead: 'Each recruiter sends from their own warmed mailbox in plain text, using a short sequence that stops as soon as a candidate replies.',
    sections: [
      {
        h2: 'The cadence',
        lead: 'Three messages, then it stops.',
        items: [
          { title: 'First message', text: 'A short note that says who you are and why this person, with one clear question.' },
          { title: 'A follow-up', text: 'Sent in the same thread a few days later, so it reads as a reply rather than a new pitch.' },
          { title: 'A last note', text: 'A brief close that leaves the door open, then nothing more.' },
        ],
      },
      {
        h2: 'Plain text',
        lead: 'What to leave out of a recruiting email.',
        items: [
          { title: 'No formatting for formatting\'s sake', text: 'Plain text with a personal opening reads as one person writing to another.' },
          { title: 'Personalize with fields', text: 'Use variables for name, company and role, with fallbacks so no blank ever shows.' },
          { title: 'Test two openings', text: 'Try a second subject or first line against the original and keep the one that gets answered.' },
        ],
      },
      {
        h2: 'The team',
        lead: 'A mailbox each, and one list of opt-outs for all of them.',
        items: [
          { title: 'Reputation stays with the person who earned it', text: 'Every recruiter builds their own mailbox, so a rough week for one does not touch the rest.' },
          { title: 'An unsubscribe covers everyone', text: 'Once a candidate opts out, no campaign in the workspace emails them again.' },
          { title: 'Replies in one inbox', text: 'Candidate and client replies are labelled as they arrive and can be moved into a pipeline.' },
        ],
      },
    ],
  },

  fundraising: {
    h1: 'Warm up now. Send when the deck is ready.',
    lead: 'Investor outreach goes wrong when the mailbox is set up the same week as the raise. Start warming weeks ahead, then send a short, careful sequence at the right hour.',
    sections: [
      {
        h2: 'Three mistakes',
        lead: 'How founders burn a domain in the middle of a raise.',
        items: [
          { title: 'Setting up the mailbox the week of the raise', text: 'A brand new sender with no history looks unusual. Connect it and warm it up well before you need it.' },
          { title: 'Copying your co-founders on every email', text: 'Extra recipients on every message add noise and risk. Copy colleagues deliberately, one lead at a time.' },
          { title: 'Sending to the whole list at 9am Tuesday', text: 'Everyone gets mail at the same moment from the same sender. Spread it out instead.' },
        ],
      },
      {
        h2: 'The sequence',
        lead: 'Two emails. The second is a reply to the first.',
        items: [
          { title: 'Connect and warm', text: 'Connect the mailbox and start warmup as early as you can.' },
          { title: 'Write the sequence', text: 'A short first email, then a follow-up in the same thread.' },
          { title: 'Build the list', text: 'Add the investors you want to reach to a campaign, with the fields you personalize on.' },
          { title: 'Send, then reply fast', text: 'When someone answers, the sequence stops and the thread is yours.' },
        ],
      },
      {
        h2: 'Their working hours',
        lead: 'Land in each partner\'s morning, wherever they are.',
        items: [
          { title: 'Send-time optimization', text: 'Hold each email until the clock where the recipient reads mail reaches the hour you chose.' },
          { title: 'Your own workday too', text: 'The sending mailbox keeps its own working hours, with a start, a break and a finish.' },
        ],
      },
      {
        h2: 'When they reply',
        lead: 'The sequence stops, and the thread is yours.',
        items: [
          { title: 'Stop on reply', text: 'A reply ends the sequence immediately, so nobody is nudged after they have answered.' },
          { title: 'Move it into a pipeline', text: 'Create a deal for each interested investor and track the conversation to a meeting.' },
        ],
      },
    ],
  },
};
