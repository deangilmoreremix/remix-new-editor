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

SmartWarmupAI (#/smartwarmupai, under Agents in the side menu) embeds a full email outreach dashboard with two tabs at the top: Dashboard and Help. It opens on Accounts (your mailboxes). The dashboard's own side menu has Inbox; an Email group (Accounts, Campaigns, Contacts, Lead finder, Forms, Analytics, Reports, Deliverability, Placement tests); a CRM group (Pipelines, Deals, Tasks, Meetings); a Resources group (Templates, Integrations, Automations, API Keys, Audit log); and Settings. Ask Remie in the header opens its AI assistant. Deep links open a view directly: #/smartwarmupai/mailboxes, /campaigns, /inbox, /contacts, /pipeline (Deals), /deliverability, /automations, /integrations, /dashboard (Analytics), /settings (Settings > Profile) and /help (the Help tab, optionally followed by a page path such as #/smartwarmupai/help/guides/warmup/). Important: the studio is built in demo mode, so it shows a recorded sample workspace (Sunrise Labs, with sample mailboxes, campaigns, contacts and replies). You can click around, create and edit things, but nothing is really sent or connected, changes are kept only in the browser and disappear when you reload, and views without recorded data say 'This view has no recorded demo data yet.' Connecting real mailboxes, real warmup, sending campaigns, integrations and the AI assistant need a real compatible backend configured by whoever runs this app. The dashboard and Help are based on an open-source project and renamed to SmartWarmupAI; pages and labels about plans, billing, 'SmartWarmupAI Cloud', pricing or support describe the original project's hosted service, not a SmartWarmupAI plan.

**Best for:** Teams and agencies who send cold email and want mailbox warmup, sequences, replies, contacts and simple CRM in one place.

## When to use it

- You want to warm up new mailboxes before cold outreach.
- You want to send a multi-step email sequence with follow-ups and stop on reply.
- You want all prospect replies from many mailboxes in one inbox.
- You want to check inbox placement, bounce and spam rates.
- You want to track deals, tasks and meetings from email replies.
- You want to explore how an email outreach tool works using demo data.

## Key features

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

## Every feature, one by one

### Connect mailboxes (Accounts)

Open Accounts in the side menu or go to #/smartwarmupai/mailboxes (the studio also opens here by default). The list shows each mailbox with Warmup, Inbox, Health and Last observed, and filters Healthy, Warming and Needs attention, plus Search by email… and Tags. Click Add account and choose Google (Sign in with Google for Workspace, App password for personal Gmail or any Workspace mailbox, or Workspace domain grant), Microsoft (Whole organization or Sign in one mailbox), Other (SMTP / IMAP), or Import mailboxes. Sending domains lists your domains; Invite client to connect sends a client a link to connect their own mailbox. Click a mailbox to open its drawer with tabs Overview, Deliverability, Analytics, Warmup, Sending and Settings.

**Why use it:** Every warmup, campaign and inbox feature works on the mailboxes you connect here.

**You need:** A real mailbox and its sign-in (Google or Microsoft account, an app password, or SMTP / IMAP details).

**Watch out:** In demo mode the list shows sample mailboxes and no real account can be connected. Google and Microsoft sign-in only work if the deployment has them set up; otherwise the dialog says the provider is not configured and SMTP / IMAP still works.

### Warmup

Open a mailbox from Accounts and go to its Warmup tab, then click Start warmup (Resume warmup if paused; Pause stops it while keeping the ramp history). Ramp configuration sets Starting volume, Daily increase, Maximum volume and Reply rate; the Help guide gives defaults of 10 emails a day rising by 1 a day to 40. Sending window sets Start time and End time; Sending days offers Every day, Weekdays, Follow sending plan or single days. Where warmup mail goes chooses its own folder, leaving it in the inbox, or archiving it. The drawer also shows Warmup today, Reply target, Days warming and Warmup reputation, and Domain authentication checks SPF, DKIM and DMARC. Several mailboxes can be started at once from the list.

**Why use it:** Warmup sends natural-looking emails between participating mailboxes and records where they land, so you can spot delivery problems before cold outreach.

**You need:** A connected mailbox.

**Watch out:** Real warmup needs a real backend and other participating mailboxes; a self-hosted setup only warms against its own mailboxes. Warmup does not guarantee inbox placement. In demo mode the numbers are sample data and nothing is sent.

### Campaigns and sequences

Open Campaigns or go to #/smartwarmupai/campaigns. Click New campaign: enter the Campaign name, choose Who should get it? (a lead list, or Import new leads from a CSV), What will they receive? (the email steps), When, and from which mailboxes? (Start as soon as it launches or On a date, Sending window, Maximum per mailbox per day, and Tracking and replies switches: Stop on reply, Stop on meeting booked, Track opens, Track clicks, Add UTM parameters, Unsubscribe header), then Review and launch shows a Launch plan. Each campaign has tabs Overview, Leads, Steps, Schedule and Settings. Steps can be Email, If / else, If they reply, Switch, Go to a step or AI step; Write with AI suggests email copy and subject ideas. Folders groups campaigns.

**Why use it:** Sends a multi-step cold email sequence from several mailboxes and stops when someone replies.

**You need:** Connected mailboxes, leads, and at least one email step.

**Watch out:** Launching really sends only with a real backend and real mailboxes. In demo mode campaigns are samples and edits are lost on reload. Write with AI needs an AI connection.

### Inbox

Open Inbox at the top of the side menu or go to #/smartwarmupai/inbox. It gathers replies from all your mailboxes. Views include Action required, Hot leads, Needs a reply, Follow up, Declined and Automated, with folders Drafts, Sent, Archive, Spam and Trash. Open a conversation to Reply or Forward, send later (up to 29 days out), Snooze, Mark as unread, Archive thread, pause the contact's follow-ups, insert a saved reply or booking link, or use Edit with AI. AI-drafted replies show Approve & send and Discard. A contact panel shows who you are talking to, with Add as contact.

**Why use it:** Handle every prospect reply in one place instead of opening each mailbox.

**You need:** Connected mailboxes that receive replies.

**Watch out:** Warmup mail never appears here. In demo mode the conversations are samples and replies are not really sent.

### Contacts

Open Contacts or go to #/smartwarmupai/contacts. Tabs: All contacts, Segments, Labels and Suppression list. Add people with New contact, Import (a file in four steps: Upload, Map columns, Review, Import), Sheet sync, or From contacts; Export downloads them. Open a contact to see and edit their details and custom fields.

**Why use it:** Keeps your prospect lists clean and ready to add to campaigns.

**You need:** Contact details or a CSV file.

**Watch out:** In demo mode imported or added contacts are kept only until you reload. Sheet sync needs a real backend and a connected sheet.

### Lead finder

Open Lead finder in the side menu (there is no studio deep link). Pick a category or type what to look for, move the map, then Search this area, or draw a rectangle, circle or shape to search inside it. Results can be shown on the map by Reachability, Status, Score or Rating, and lassoed to select several.

**Why use it:** Finds businesses to contact directly inside the outreach dashboard.

**You need:** What to look for and an area on the map.

**Watch out:** This is separate from SmartVideo's own Lead Finder studio (#/leadfinder). In demo mode results are recorded samples.

### CRM: Pipelines, Deals, Tasks, Meetings

Under CRM in the side menu: Pipelines (stages a deal moves through; New pipeline), Deals (New deal; deep link #/smartwarmupai/pipeline), Tasks (follow-up to-dos) and Meetings / Calls (calls you schedule and calls prospects book, with Join call, Reschedule and Cancel).

**Why use it:** Tracks interested prospects from first reply to closed deal.

**You need:** A pipeline with stages; deal, task or meeting details.

**Watch out:** If a CRM such as HubSpot or Salesforce is connected, these pages may show records from it. Demo data is sample only.

### Templates and Forms

Templates (side menu, Resources) holds reusable subject + body for cold opens, follow-ups and replies; click New template. Forms (side menu, Email) creates hosted lead-capture forms you can embed anywhere.

**Why use it:** Reuse your best emails and collect new leads from your website.

**You need:** Template text; form fields.

**Watch out:** Forms need a real backend to be live for visitors. Some form views may have no demo data.

### Automations

Open Automations or go to #/smartwarmupai/automations. Click New automation, pick a trigger (for example a meeting booked) and connect what should happen: ping Slack, create a deal, push to your CRM, or fire a webhook. The page counts Automations, Active and Action steps.

**Why use it:** Saves manual work when something happens with a prospect.

**You need:** A trigger and at least one action; connected integrations for actions that use them.

**Watch out:** Actions only run with a real backend and connected apps.

### Integrations

Open Integrations or go to #/smartwarmupai/integrations to connect the tools your team already uses, including HubSpot, Salesforce, Pipedrive, Apollo and Clay, plus community apps. Connected shows what is linked.

**Why use it:** Syncs contacts and deals with your CRM and lead tools.

**You need:** An account with the other tool.

**Watch out:** Connecting needs a real backend; it does not work in demo mode.

### Analytics and Reports

Analytics (#/smartwarmupai/dashboard) shows Emails sent, Open rate and Reply rate over a chosen period. Reports lets you share campaign results with clients by link or by email.

**Why use it:** See which campaigns work and share results with clients.

**You need:** Campaign sends.

**Watch out:** Demo numbers are recorded samples.

### Deliverability and Placement tests

Deliverability (#/smartwarmupai/deliverability) shows inbox placement, bounce and complaint health across your mailboxes: Inbox rate, Spam rate, Bounce rate and Complaint rate, per mailbox and campaign. Placement tests (side menu) sends test copies to seed inboxes; click New test or New batch.

**Why use it:** Find out whether your emails land in the inbox or in spam, and fix problems early.

**You need:** Connected mailboxes; for a test, the email to check.

**Watch out:** Real tests need a real backend. Spam placement is judged at Google, Microsoft and Yahoo only (per the Help guide).

### Settings

Settings at the bottom of the side menu (deep link #/smartwarmupai/settings opens Profile). Groups: Account (Profile, Notifications, Security), Workspace (Members, Teams, Roles & access, Workspace, Sending, Website tracking, Branding, Inbox tagging, AI skills, Billing, Limits), Developers (Mailbox sign-in, OAuth apps, Webhooks, Connections) and Advanced (SmartWarmupAI Cloud or Linked instances, Migrate from another tool, Data, Danger zone).

**Why use it:** Set your timezone, team, sending rules, branding and AI behaviour.

**You need:** None to look around.

**Watch out:** Billing and 'SmartWarmupAI Cloud' describe the original open-source project's hosted service and plans, renamed; they are not SmartWarmupAI plans and nothing can be bought there. Avoid Danger zone actions. Some items show only for owners or certain permissions.

### Ask Remie (AI assistant)

Click Ask Remie in the dashboard header (or press Ctrl/Cmd+I) to open its AI assistant, which can answer questions about your campaigns and take actions, asking for approval first.

**Why use it:** Get quick answers or have routine work done by chat inside the dashboard.

**You need:** A question or request.

**Watch out:** Needs a real backend with an AI connection; whether it answers in demo mode is not confirmed. This is separate from the Ask SmartVideo assistant.

### Help

Click the Help tab above the dashboard, or go to #/smartwarmupai/help. It has Guides (for example mailboxes, warmup, campaigns, sequences, unibox, contacts and CRM, deliverability), Learn articles (cold email rules, SPF, DKIM and DMARC, warmup pools), the API reference and self-hosting notes, with search. Open a page directly with its path and a trailing slash, for example #/smartwarmupai/help/guides/warmup/. Help links clicked inside the dashboard open in this tab.

**Why use it:** Detailed explanations of every dashboard feature.

**You need:** None.

**Watch out:** The Help pages come from the original open-source project, renamed. Pages about hosted plans, billing, pricing, partnership, community or support describe that project's service, not SmartWarmupAI.

## How to use it

1. Open #/smartwarmupai.
2. Connect a mailbox with Add account (real backend only).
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

1. In Accounts click Add account and connect a mailbox (real backend).
2. Open the mailbox, go to Warmup and click Start warmup.
3. Import your prospects in Contacts.
4. In Campaigns click New campaign, add two Email steps and turn on Stop on reply.
5. Review and launch, then watch replies in Inbox.

### Explore the demo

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

- **Demo mode**: You cannot connect real mailboxes or send real email. Workaround: Use it to learn the dashboard; ask whoever runs the app to set up a real backend for real use.
- **Changes not saved**: Campaigns, contacts and settings you change disappear after a reload. Workaround: Treat demo edits as practice only.
- **Renamed upstream pages**: Billing, Cloud and some Help pages read as if they were SmartWarmupAI's own service. Workaround: Ignore plans, pricing and support details there; they belong to the original project.

## Troubleshooting

- **Nothing is actually sent** Why: The studio is in demo mode with recorded sample data. Fix: A real compatible backend must be configured by the app owner.
- **Plans and prices look like SmartWarmupAI's** Why: The original project's hosted-service pages were renamed automatically. Fix: Ignore them; they are not SmartWarmupAI plans.
- **Emails land in spam** Why: New mailboxes or domains without SPF, DKIM and DMARC, or sending too much too soon. Fix: Fix Domain authentication, keep warmup on, lower Maximum per mailbox per day and run a Placement test.

## FAQ

**Can I connect my real Gmail or Outlook here?**

Only when the app owner has connected a real backend. By default the studio runs on demo data and nothing is connected or sent.

**Why does my work disappear when I reload?**

In demo mode changes are kept only in your browser for that session.

**Are the plans on the Billing page SmartWarmupAI plans?**

No. Billing and 'SmartWarmupAI Cloud' come from the original open-source project's hosted service and were renamed; they are not SmartWarmupAI plans.

**How fast does warmup ramp up?**

According to the Help guide, by default it starts at 10 emails a day and rises by 1 a day to 40. You can change this in Ramp configuration on the mailbox's Warmup tab.

**How do I open a view directly?**

Use #/smartwarmupai/ followed by mailboxes, campaigns, inbox, contacts, pipeline, deliverability, automations, integrations, dashboard, settings or help.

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
