# Warm Up Mailboxes and Run a Safe Cold Email Sequence

> Connect mailboxes, warm them up, launch a stop-on-reply sequence, manage replies in one inbox and check deliverability.

**Track:** AI Agents & Automation  
**Time:** ~45 minutes  
**Prerequisites:** None

## The Problem

You want to run cold email for a client, but a new mailbox sending 200 emails on day one lands in spam and replies scatter across inboxes. You need a process: warm up, send a short sequence that stops on reply, and check results before scaling.

## The Concept

- SmartWarmupAI (#/smartwarmupai) has Accounts, Campaigns, Inbox, Contacts, CRM, Deliverability and an Ask Remie assistant.
- The studio is built in demo mode: sample numbers, nothing sent, no real mailboxes and edits lost on reload.
- Warmup sets a ramp, sending window and days; the Help default starts at 10 a day rising by 1 to 40, with no placement guarantee.
- Campaigns use a wizard with Email and logic steps and switches like Stop on reply and Unsubscribe header.
- Check SPF, DKIM and DMARC, keep sends modest, run a Placement test and keep the Suppression list current.

## Do It

### Step 1: Open the dashboard and check the mode

Open #/smartwarmupai and go to Accounts. In demo mode the numbers are samples, nothing is sent and edits vanish on reload, so treat it as practice; real use needs a real backend.

* *You should see:* The Accounts list shows mailboxes with Warmup, Inbox and Health.

### Step 2: Check authentication and start warmup

Open a mailbox, check Domain authentication for SPF, DKIM and DMARC, then on the Warmup tab click Start warmup. The Help default is 10 emails a day rising by 1 to 40.

* *Example:* Start 10, daily increase 1, max 40
* *You should see:* The drawer shows Warmup today and Days warming.

### Step 3: Import properly sourced contacts

In Contacts click Import, upload a CSV, map the columns and review. Only import prospects you have a legitimate reason to email.

* *Example:* prospects.csv
* *You should see:* The imported people show on All contacts.

### Step 4: Build a safe two-step campaign

In Campaigns click New campaign, add two Email steps and turn on Stop on reply and Unsubscribe header. Set a low Maximum per mailbox per day.

* *Example:* Step 2 follow-up after 3 days
* *You should see:* Review and launch shows a Launch plan with both steps.

### Step 5: Run a placement test before you launch

Open Placement tests in the side menu and click New test to check where your email lands before a big send.

* *You should see:* A test appears in Placement tests (sample data in demo mode).

### Step 6: Launch and work replies in one inbox

Click Review and launch, then open Inbox and work replies in views such as Action required and Hot leads. In demo mode these replies are samples.

* *You should see:* Replies from all mailboxes appear in one Inbox list.

### Step 7: Review results and slow down if needed

Open Analytics for Emails sent, Open rate and Reply rate, then Deliverability for Inbox rate and Spam rate. If spam is high, lower daily sends and fix authentication.

* *You should see:* You can read sent, reply, inbox and spam rates.

## Launch It

- Offer cold email setup for B2B clients: warm mailboxes, build the sequence, handle replies and share Reports.
- Combine with video: import the Video Outreach links .csv and put each link in an Email step.
- Send responsibly: relevant contacts, clear opt-out, honor unsubscribes and never buy or scrape lists to spam.

## Exercises

- Easy: Explore Inbox, Campaigns and Deliverability. Success: you explain how warmup mail differs from campaign mail.
- Medium: Build a two-step practice campaign with Stop on reply and an unsubscribe header. Success: the Launch plan shows both settings.
- Hard: Write a one-page launch plan with ramp, daily cap, authentication checklist and metrics. Success: it states numbers and what you change if spam rises.

---

## Reference

## What it is

SmartWarmupAI (#/smartwarmupai, under Marketing & Outreach in the side menu) embeds a full email outreach dashboard with two tabs at the top: Dashboard and Help. It opens on Accounts, which lists your mailboxes. Ask Remie in the header opens its AI assistant.

The dashboard's own side menu has Inbox and Settings, plus three groups. The Email group has Accounts, Campaigns, Contacts, Lead finder, Forms, Analytics, Reports, Deliverability and Placement tests. The CRM group has Pipelines, Deals, Tasks and Meetings. The Resources group has Templates, Integrations, Automations, API Keys and Audit log.

Deep links open a view directly. They are #/smartwarmupai/mailboxes, /campaigns, /inbox, /contacts, /pipeline (Deals), /deliverability, /automations, /integrations, /dashboard (Analytics), /settings (Settings > Profile) and /help. The Help link opens the Help tab, and it can be followed by a page path such as #/smartwarmupai/help/guides/warmup/.

In the header row above the dashboard, next to the Dashboard and Help tabs, a 'Features' link on the right opens the public SmartWarmupAI feature pages at /email-warmup. These include a hub and pages for warmup, mailboxes, campaigns, inbox, lead finder, CRM, automations, sending, analytics, deliverability, integrations and developers. They also include use-case pages for founders, agencies, sales teams, recruiters and fundraising. The same pages are linked as 'Feature pages →' under the SmartWarmupAI card in the Apps hub.

Important: as built here, the dashboard is not in demo mode. It talks to the live SmartWarmupAI backend and uses your SmartVideo sign-in as its login, so there is no separate sign-in screen. After a quiet period, the backend can need up to a minute to wake up. The studio then shows 'Starting SmartWarmupAI… this can take up to a minute after a quiet period.'

A recorded sample-data mode only appears when a copy of the app is built without the live settings. It uses a sample workspace called Sunrise Labs. Nothing is really sent or saved there, and views without data say 'This view has no recorded demo data yet.' Real mailboxes, warmup and sending still depend on the mailboxes you connect. They also depend on Google or Microsoft sign-in being set up for the deployment, and on connected apps.

The dashboard and Help are based on an open-source project and renamed to SmartWarmupAI. Pages and labels about plans, billing, 'SmartWarmupAI Cloud', pricing or support describe the original project's hosted service. They do not describe a SmartWarmupAI plan.

**Best for:** Teams and agencies who send cold email and want mailbox warmup, sequences, replies, contacts and simple CRM in one place.

## When to use it

- You want to warm up new mailboxes before cold outreach.
- You want to send a multi-step email sequence with follow-ups and stop on reply.
- You want all prospect replies from many mailboxes in one inbox.
- You want to check inbox placement, bounce and spam rates.
- You want to track deals, tasks and meetings from email replies.

## Key features

- 'Features' link in the studio's top row opens the public SmartWarmupAI feature pages (/email-warmup); the Apps hub card has a matching 'Feature pages →' link.
- Runs on the live backend with your SmartVideo sign-in (no separate login); wakes with a 'Starting SmartWarmupAI…' message after a quiet period.
- Dashboard and Help tabs, with deep links to each main view
- Accounts: Add account for Google, Microsoft or any SMTP / IMAP mailbox
- Warmup per mailbox with a ramp, sending window and sending days
- Campaigns with a step-by-step New campaign wizard and a sequence of steps
- Inbox with views such as Action required, Hot leads and Needs a reply
- Contacts with segments, labels, suppression list, import and sheet sync
- Lead finder map search
- CRM: Pipelines, Deals, Tasks and Meetings
- Templates and hosted lead-capture Forms
- Automations and Integrations (HubSpot, Salesforce, Pipedrive, Apollo, Clay)
- Analytics, Reports, Deliverability and Placement tests
- Settings for account, workspace, developers and advanced options
- Ask Remie AI assistant
- Help site with guides
- API Keys: create scoped keys with rate limit, expiry and IP allowlist; see traffic; revoke or delete.
- Audit log: 90 days of workspace changes with filters, details and paging (owners and admins).

## Every feature, one by one

### Connect mailboxes (Accounts)

Open Accounts in the side menu or go to #/smartwarmupai/mailboxes. The studio also opens here by default. The list shows each mailbox with Warmup, Inbox, Health and Last observed. It has the filters Healthy, Warming and Needs attention, plus Search by email… and Tags.

Click Add account and choose one of these options. Google offers Sign in with Google for Workspace, App password for personal Gmail or any Workspace mailbox, or Workspace domain grant. Microsoft offers Whole organization or Sign in one mailbox. The other options are Other (SMTP / IMAP) and Import mailboxes.

Sending domains lists your domains. Invite client to connect sends a client a link to connect their own mailbox. Click a mailbox to open its drawer with the tabs Overview, Deliverability, Analytics, Warmup, Sending and Settings.

**Why use it:** Every warmup, campaign and inbox feature works on the mailboxes you connect here.

**You need:** A real mailbox and its sign-in (Google or Microsoft account, an app password, or SMTP / IMAP details).

**Watch out:** Only in a sample-data (demo) copy of the app does the list show sample mailboxes where no real account can be connected. Google and Microsoft sign-in only work if the deployment has them set up; otherwise the dialog says the provider is not configured and SMTP / IMAP still works.

### Warmup

Open a mailbox from Accounts and go to its Warmup tab. Click Start warmup, or Resume warmup if it is paused. Pause stops warmup while keeping the ramp history.

Ramp configuration sets Starting volume, Daily increase, Maximum volume and Reply rate. The Help guide gives defaults of 10 emails a day, rising by 1 a day to 40. Sending window sets Start time and End time. Sending days offers Every day, Weekdays, Follow sending plan or single days. Where warmup mail goes lets you choose its own folder, leave it in the inbox, or archive it.

The drawer also shows Warmup today, Reply target, Days warming and Warmup reputation. Domain authentication checks SPF, DKIM and DMARC. You can start several mailboxes at once from the list.

**Why use it:** Warmup sends natural-looking emails between participating mailboxes and records where they land, so you can spot delivery problems before cold outreach.

**You need:** A connected mailbox.

**Watch out:** Real warmup needs a real backend and other participating mailboxes; a self-hosted setup only warms against its own mailboxes. Warmup does not guarantee inbox placement. In a sample-data (demo) copy the numbers are sample data and nothing is sent.

### Campaigns and sequences

Open Campaigns or go to #/smartwarmupai/campaigns. Click New campaign and enter the Campaign name. Then choose these four things.

Who should get it? Choose a lead list, or Import new leads from a CSV. What will they receive? These are the email steps. When, and from which mailboxes? This sets Start as soon as it launches or On a date, Sending window and Maximum per mailbox per day. It also has the Tracking and replies switches: Stop on reply, Stop on meeting booked, Track opens, Track clicks, Add UTM parameters and Unsubscribe header. Finally, Review and launch shows a Launch plan.

Each campaign has the tabs Overview, Leads, Steps, Schedule and Settings. Steps can be Email, If / else, If they reply, Switch, Go to a step or AI step. Write with AI suggests email copy and subject ideas. Folders groups campaigns.

**Why use it:** Sends a multi-step cold email sequence from several mailboxes and stops when someone replies.

**You need:** Connected mailboxes, leads, and at least one email step.

**Watch out:** Launching really sends only with a real backend and real mailboxes. In a sample-data (demo) copy campaigns are samples and edits are lost on reload. Write with AI needs an AI connection.

### Inbox

Open Inbox at the top of the side menu or go to #/smartwarmupai/inbox. It gathers replies from all your mailboxes. Views include Action required, Hot leads, Needs a reply, Follow up, Declined and Automated. The folders are Drafts, Sent, Archive, Spam and Trash.

Open a conversation to Reply or Forward, or to send later (up to 29 days out). You can also Snooze, Mark as unread, Archive thread, pause the contact's follow-ups, insert a saved reply or booking link, or use Edit with AI. AI-drafted replies show Approve & send and Discard. A contact panel shows who you are talking to, with Add as contact.

**Why use it:** Handle every prospect reply in one place instead of opening each mailbox.

**You need:** Connected mailboxes that receive replies.

**Watch out:** Warmup mail never appears here. In a sample-data (demo) copy the conversations are samples and replies are not really sent.

### Contacts

Open Contacts or go to #/smartwarmupai/contacts. Tabs: All contacts, Segments, Labels and Suppression list. Add people with New contact, Import (a file in four steps: Upload, Map columns, Review, Import), Sheet sync, or From contacts; Export downloads them. Open a contact to see and edit their details and custom fields.

**Why use it:** Keeps your prospect lists clean and ready to add to campaigns.

**You need:** Contact details or a CSV file.

**Watch out:** In a sample-data (demo) copy imported or added contacts are kept only until you reload. Sheet sync needs a real backend and a connected sheet.

### Lead finder

Open Lead finder in the side menu (there is no studio deep link). Pick a category or type what to look for, move the map, then Search this area, or draw a rectangle, circle or shape to search inside it. Results can be shown on the map by Reachability, Status, Score or Rating, and lassoed to select several.

**Why use it:** Finds businesses to contact directly inside the outreach dashboard.

**You need:** What to look for and an area on the map.

**Watch out:** This is separate from SmartVideo's own Lead Finder studio (#/leadfinder). In a sample-data (demo) copy results are recorded samples.

### CRM: Pipelines, Deals, Tasks, Meetings

CRM is in the side menu. It has Pipelines, Deals, Tasks and Meetings / Calls. Pipelines are the stages a deal moves through, with New pipeline. Deals has New deal and the deep link #/smartwarmupai/pipeline. Tasks are follow-up to-dos. Meetings / Calls covers calls you schedule and calls prospects book, with Join call, Reschedule and Cancel.

**Why use it:** Tracks interested prospects from first reply to closed deal.

**You need:** A pipeline with stages; deal, task or meeting details.

**Watch out:** If a CRM such as HubSpot or Salesforce is connected, these pages may show records from it. In a sample-data (demo) copy the records are samples only.

### Templates and Forms

Templates (side menu, Resources) holds reusable subject + body for cold opens, follow-ups and replies; click New template. Forms (side menu, Email) creates hosted lead-capture forms you can embed anywhere.

**Why use it:** Reuse your best emails and collect new leads from your website.

**You need:** Template text; form fields.

**Watch out:** Forms need a real backend to be live for visitors. In a sample-data (demo) copy some form views have no data.

### Automations

Open Automations or go to #/smartwarmupai/automations. Click New automation, pick a trigger (for example a meeting booked) and connect what should happen: ping Slack, create a deal, push to your CRM, or fire a webhook. The page counts Automations, Active and Action steps.

**Why use it:** Saves manual work when something happens with a prospect.

**You need:** A trigger and at least one action; connected integrations for actions that use them.

**Watch out:** Actions only run with a real backend and connected apps.

### Integrations

Open Integrations or go to #/smartwarmupai/integrations to connect the tools your team already uses, including HubSpot, Salesforce, Pipedrive, Apollo and Clay, plus community apps. Connected shows what is linked.

**Why use it:** Syncs contacts and deals with your CRM and lead tools.

**You need:** An account with the other tool.

**Watch out:** Connecting needs a real backend; it does not work in a sample-data (demo) copy.

### Analytics and Reports

Analytics (#/smartwarmupai/dashboard) shows Emails sent, Open rate and Reply rate over a chosen period. Reports lets you share campaign results with clients by link or by email.

**Why use it:** See which campaigns work and share results with clients.

**You need:** Campaign sends.

**Watch out:** In a sample-data (demo) copy the numbers are recorded samples.

### Deliverability and Placement tests

Deliverability (#/smartwarmupai/deliverability) shows inbox placement, bounce and complaint health across your mailboxes: Inbox rate, Spam rate, Bounce rate and Complaint rate, per mailbox and campaign. Placement tests (side menu) sends test copies to seed inboxes; click New test or New batch.

**Why use it:** Find out whether your emails land in the inbox or in spam, and fix problems early.

**You need:** Connected mailboxes; for a test, the email to check.

**Watch out:** Real tests need a real backend. Spam placement is judged at Google, Microsoft and Yahoo only (per the Help guide).

### Settings

Settings is at the bottom of the side menu. The deep link #/smartwarmupai/settings opens Profile. Settings has four groups. Account has Profile, Notifications and Security. Workspace has Members, Teams, Roles & access, Workspace, Sending, Website tracking, Branding, Inbox tagging, AI skills, Billing and Limits. Developers has Mailbox sign-in, OAuth apps, Webhooks and Connections. Advanced has SmartWarmupAI Cloud or Linked instances, Migrate from another tool, Data and Danger zone.

**Why use it:** Set your timezone, team, sending rules, branding and AI behavior.

**You need:** None to look around.

**Watch out:** Billing and 'SmartWarmupAI Cloud' describe the original open-source project's hosted service and plans, renamed; they are not SmartWarmupAI plans and nothing can be bought there. Avoid Danger zone actions. Some items show only for owners or certain permissions.

### Ask Remie (AI assistant)

Click Ask Remie in the dashboard header (or press Ctrl/Cmd+I) to open its AI assistant, which can answer questions about your campaigns and take actions, asking for approval first.

**Why use it:** Get quick answers or have routine work done by chat inside the dashboard.

**You need:** A question or request.

**Watch out:** Needs a real backend with an AI connection; whether it answers in a sample-data (demo) copy is not confirmed. This is separate from the Ask SmartVideo assistant.

### Help

Click the Help tab above the dashboard, or go to #/smartwarmupai/help. It has Guides (for example mailboxes, warmup, campaigns, sequences, unibox, contacts and CRM, deliverability), Learn articles (cold email rules, SPF, DKIM and DMARC, warmup pools), the API reference and self-hosting notes, with search. Open a page directly with its path and a trailing slash, for example #/smartwarmupai/help/guides/warmup/. Help links clicked inside the dashboard open in this tab.

**Why use it:** Detailed explanations of every dashboard feature.

**You need:** None.

**Watch out:** The Help pages come from the original open-source project, renamed. Pages about hosted plans, billing, pricing, partnership, community or support describe that project's service, not SmartWarmupAI.

### API Keys

API Keys is under Resources in the dashboard's side menu. It is only for people allowed to manage API keys. The page shows a summary strip with Active keys, Requests · 24h, Avg latency · 24h and Last call. A "Traffic · last 24h" chart is split into 2xx, 4xx and 5xx.

A "Quick start" curl snippet can be copied. The secret goes in a Bearer header, and responses carry X-RateLimit-Limit and X-RateLimit-Remaining headers. The list of keys has a Search box and a refresh button.

"Create key" opens "Create API key". It has Name (required) and an optional Description. It also has Permissions (Read-only, Full access or Custom scopes), Rate limit in requests per minute (stepper) and Expires (Never, 30 days, 90 days, 365 days). Advanced (IP allowlist) is for allowed IPs or CIDR ranges. The new secret is shown once with a copy button, and a warning says that closing the dialog discards it.

Click a key to open its drawer. It shows created, last used and last IP, requests and errors for 24 hours, endpoint traffic and granted scopes. You can edit and Save the key. You can Revoke it, and requests using it then fail at once. After revoking, you can Delete it for good.

**Why use it:** Let your own scripts, servers or CI call the app's API with limited, trackable access.

**You need:** A key name and at least one permission

**Watch out:** Errors shown are "Name is required" and "Pick at least one permission". A key must be revoked before it can be deleted, and delete cannot be undone. The secret cannot be seen again after you close the dialog. In a sample-data (demo) copy keys are sample data only.

### Audit log

Audit log (under Resources in the side menu) lists the changes made in the workspace over the last 90 days. A strip counts Total events, Creates, Updates and Deletes for the page you see.

The filters are a Search box, an Action pick-list, an Entity pick-list and a date picker ("Any date"). "Clear (n)" resets them. The table has When, Action, Entity and a details arrow. Opening a row shows its Changes, Metadata and the user agent. Use "← Prev" and "Next →" to move between pages, and the refresh button to reload.

**Why use it:** See who changed what, for example before you undo a setting.

**You need:** None

**Watch out:** Only owners and admins can open it; others see "Only owners and admins can view the audit log". The counts only cover the page being shown. In a sample-data (demo) copy the entries are sample data.

## How to use it

1. Open #/smartwarmupai.
2. Connect a mailbox with Add account (through the live service).
3. Start warmup on the mailbox's Warmup tab.
4. Add contacts with New contact or Import.
5. Create and launch a campaign with New campaign.
6. Reply to prospects in Inbox.
7. Review Analytics and Deliverability.

## Inputs

- **Mailbox**: An email account connected with Add account.
- **Ramp configuration** (optional): Starting volume, Daily increase, Maximum volume and Reply rate for warmup.
- **Sending window** (optional): Start time and End time for warmup or campaign sends.
- **Leads**: The contacts a campaign sends to, from a list or an imported CSV.
- **Email steps**: The emails and logic (If / else, If they reply, Switch, AI step) in a campaign.

## What you get

- Warmed-up mailboxes with health and placement data
- Sent cold email sequences
- Replies handled in one inbox
- Contacts, deals, tasks and meetings
- Analytics, deliverability results and shareable reports

## Example workflows

### Warm up and launch a first campaign

1. In Accounts click Add account and connect a mailbox.
2. Open the mailbox, go to Warmup and click Start warmup.
3. Import your prospects in Contacts.
4. In Campaigns click New campaign, add two Email steps and turn on Stop on reply.
5. Review and launch, then watch replies in Inbox.

### Look around the dashboard

1. Open #/smartwarmupai/inbox and read the sample replies.
2. Open #/smartwarmupai/campaigns and open a campaign's Steps tab.
3. Open #/smartwarmupai/deliverability to see inbox and spam rates.

## Use cases

### Agency cold outreach

Warm several client mailboxes and run sequences for each client.

1. Use Invite client to connect so the client connects their mailbox.
2. Start warmup on each mailbox.
3. Create a campaign per client.
4. Share results with Reports.

**Result:** Warmed mailboxes, running campaigns and shareable client reports.

### Video plus email follow-up

Make a personalized video in Video Outreach and send follow-ups from SmartWarmupAI.

1. Create personal links in Video Outreach (#/outreach).
2. Download the links .csv and import it in Contacts.
3. Add the link to an Email step in a campaign.

**Result:** An email sequence that links each prospect to their video.

## Limits to know about

- **Sample-data (demo) copies**: A copy of the app built without the live settings shows a recorded sample workspace: no real mailboxes, nothing sent. Workaround: Use the live site (smartvid.app) while signed in to SmartVideo for real use.
- **Changes not saved (sample-data copies)**: In a sample-data copy, campaigns, contacts and settings you change disappear after a reload. Workaround: Treat edits there as practice only.
- **Renamed upstream pages**: Billing, Cloud and some Help pages read as if they were SmartWarmupAI's own service. Workaround: Ignore plans, pricing and support details there; they belong to the original project.

## Troubleshooting

- **Nothing is actually sent** Why: You are looking at a sample-data (demo) copy of the app, or no mailbox is connected, warmed up or chosen on the campaign. Fix: Use the live site signed in to SmartVideo, connect a mailbox in Accounts, and check the campaign has leads, an Email step and mailboxes chosen.
- **Plans and prices look like SmartWarmupAI's** Why: The original project's hosted-service pages were renamed automatically. Fix: Ignore them; they are not SmartWarmupAI plans.
- **Emails land in spam** Why: New mailboxes or domains without SPF, DKIM and DMARC, or sending too much too soon. Fix: Fix Domain authentication, keep warmup on, lower Maximum per mailbox per day and run a Placement test.

## FAQ

**Can I connect my real Gmail or Outlook here?**

Yes. On the live site, open Accounts and click Add account for Google, Microsoft or Other (SMTP / IMAP). Google and Microsoft need sign-in to be set up for the deployment; SMTP / IMAP always works. A copy of the app built in sample-data (demo) mode connects nothing.

**Why would my work disappear when I reload?**

On the live site it should not: changes are saved to your account. Only a sample-data (demo) copy keeps changes just in your browser for that session.

**Are the plans on the Billing page SmartWarmupAI plans?**

No. Billing and 'SmartWarmupAI Cloud' come from the original open-source project's hosted service and were renamed; they are not SmartWarmupAI plans.

**How fast does warmup ramp up?**

According to the Help guide, by default it starts at 10 emails a day and rises by 1 a day to 40. You can change this in Ramp configuration on the mailbox's Warmup tab.

**How do I open a view directly?**

Use #/smartwarmupai/ followed by mailboxes, campaigns, inbox, contacts, pipeline, deliverability, automations, integrations, dashboard, settings or help.

**Where are the SmartWarmupAI feature pages?**

Click 'Features' at the right of the studio's top row, or 'Feature pages →' under the SmartWarmupAI card in the Apps hub. Both open the public pages at /email-warmup.

**Do I need a separate login?**

No. The dashboard signs you in with your SmartVideo account.

## Tips

- Keep warmup on after campaigns start.
- Set SPF, DKIM and DMARC before sending.
- Use Stop on reply so prospects who answer get no more follow-ups.
- Run a Placement test before a big campaign.
- Warm new mailboxes before cold outreach.
- Keep daily sends per mailbox modest.
- Keep your Suppression list up to date.
- Never click Danger zone actions unless you mean it.

## Related studios

- **Video Outreach**: Personalized video outreach Move there when: You want each prospect to get a video that says their name.
- **Lead Finder**: Find local business prospects Move there when: You need local businesses and a personalized demo video for each.
- **Personalizer**: Personalized pages Move there when: You want a personal landing page to link in your emails.
- **Video Pages**: Video landing pages Move there when: You want one video page to link from every email.
