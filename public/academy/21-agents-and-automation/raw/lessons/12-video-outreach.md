# Send Personal Videos That Greet Every Contact by Name

> Record once, clone your own voice, generate a greeting per contact, and share personal links with a booking button and view tracking.

**Track:** AI Agents & Automation  
**Time:** ~45 minutes  
**Prerequisites:** None

## The Problem

Your cold emails get ignored, recording 50 custom videos is impossible and a generic video feels like spam. You want each prospect to see one short video that says their name in your voice, with a booking button and view tracking.

## The Concept

- Video Outreach (#/outreach) runs a campaign: Record, AI intro, Page, Prospects, then Generate & share; only the greeting is personalized.
- Leave a two-second pause at the start of your recording because the greeting plays there.
- Clone only your own voice: 10+ seconds, your MuAPI key and the 'This is my own voice' tick; or use a stock voice.
- Greetings use {{firstname}} or {{company}} up to 70 characters, with a fallback for missing names.
- Each named greeting is a paid speech request on your MuAPI key; you confirm before generating.
- The app does not send email itself, and links contain the contact's name and company, so contact only people you legitimately can.

## Do It

### Step 1: Record your video with a pause

Click + New dynamic video, name it and choose AI greeting, then open Record and choose Both. Start with a two-second pause because the greeting plays there, then click Use this take.

* *You should see:* Your recording card shows its length and that it has sound.

### Step 2: Clone your own voice

Choose My cloned voice, tick 'This is my own voice' and click Clone from my recording. This needs your MuAPI key and at least 10 seconds of speech; clone only your own voice.

* *You should see:* 'Cloned voice ready' appears.

### Step 3: Write the greeting and fallback

Type the greeting with a token, pick there as the fallback and click Generate greeting. Each generate or preview is a paid speech request on your MuAPI key.

* *Example:* Hi {{firstname}}!
* *You should see:* Previewing with the name Mike plays the greeting in your voice.

### Step 4: Set up the landing page

Write a header and message with tokens and add a booking button with an https:// link. Test that link yourself before sharing.

* *Example:* Header: A quick idea for {{company}}
* *You should see:* The live preview shows a sample contact and a working booking button.

### Step 5: Import your contacts

Upload a .csv, match the columns and click Import. Rows without a name or email are skipped and repeated emails are added once; use only people you can legitimately contact.

* *Example:* First name, Email, Company, Website
* *You should see:* The contact list on the right shows everyone imported.

### Step 6: Generate and share the links

Confirm the cost prompt and click Generate campaign. Open two personal links to check the greeting, then use Copy link or Download the .csv of links to paste into your own email tool.

* *You should see:* Each contact has a personal link and the app does not send email itself.

### Step 7: Track who watched

Open Campaigns to see videos, how many watched and button clicks, and per-contact views. Follow up with people who watched.

* *You should see:* Your campaign row shows watched and click counts.

## Launch It

- Offer personalized video outreach to agencies and sales teams: you handle script, list prep and setup.
- Start with 20 well-chosen prospects, read views and clicks and improve your first 10 seconds before scaling.
- Only contact people with a legitimate reason, include an opt-out, honor stop requests and never clone another voice.

## Exercises

- Easy: Record 30 seconds and write a greeting with {{firstname}}. Success: the preview plays it and a blank name hears the fallback.
- Medium: Import five contacts with an https booking link and generate. Success: each link shows the name and the button opens.
- Hard: Run a campaign to 10 consenting contacts and review results after two days. Success: you read views and clicks and note one opening change.

---

## Reference

## What it is

Video Outreach (#/outreach, under Marketing & Outreach in the side menu) runs a whole outreach campaign in six steps, without opening any editor. Record opens the recorder (Screen, Camera, Both or Audio) or takes an uploaded video. AI intro (the Voice step) clones your own voice from the recording or a separate sample, after you tick 'This is my own voice', or uses a stock voice; you write the greeting (for example 'Hi {{firstname}}!'), choose a fallback (there or friend) and click Generate greeting. Page sets the landing page header, message, company fallback and a booking button with an https link, with a live preview. Prospects takes a CSV (with a column-matching table and a downloadable template) or contacts added one at a time. Generate & share voices the greeting for each contact on your MuAPI key, publishes the campaign as one video page, and lists every contact's personal link with Copy link, Download .csv of links and Open landing page. Videos lists your outreach campaigns with videos, watched and button clicks, and per-contact views, plays and clicks. Each personal link opens the public video page (/watch/<id>) with that contact's greeting, the header and message filled with their details, and your booking button. Landing page: like Sendspark, the page belongs to the dynamic video. On the Page step click 'Choose landing page' to pick one of your 33 landing pages (live pictures of each) or the plain video page, then 'Edit page' to change its words, pictures and sections in the visual editor with your recording playing in it, and 'Save page'. Each prospect's link opens that page with their own personal video in it; write {{firstname}} or {{company}} in the page's text to personalize it. After Generate, any change (Edit page, or choosing another page) updates the campaign's page at once, so every prospect's link shows it without generating again. Nothing is saved in Video Pages, and campaign pages are not listed there. The calendar option only applies to the plain video page. Video Outreach needs SmartVideo full access: anyone can open it and look around (a banner says it is a preview), and recording, uploading, generating greetings and campaigns, AI writing and making your first video open the upgrade screen with the plans; buying there carries on with what you clicked. The first time you open Video Outreach, a SmartVideo welcome (five questions, then a last Find My Brand step) asks what you want to do first (Record personal videos or Dynamic videos), who else on your team might use SmartVideo, how many videos you expect to send per month, where you work (company, website, job title) and how you heard about SmartVideo; the last step reads your website to build a Brand Kit you can save or skip. Back and Skip move between questions (where you work cannot be skipped), leaving half-way picks up at the same question, and your answers are saved to your account so it never shows again. Your company, job title and website fill in here. Then 'Your first video' makes a personalized video for you as the first prospect: check your first name, company and website, click 'Make my video' (about 2 minutes, one short speech request on your MuAPI key), watch it being made (your website, your name in the voice, the video, your landing page), then watch it or open it on your landing page. 'Make one for my prospects' opens Create Dynamic Videos; 'Do this later' skips it. Create Dynamic Video (on the Dynamic Videos page) asks for a campaign name and a kind: Multiple variables (the greeting says several details, like name and company), AI greeting ('Hi Name' in your voice) or Same audio (everyone hears your recording as it is, no AI voice; the AI intro step is skipped). Get started then shows how to record for that kind (language, fallback words for variables or a pause for the greeting, 10 seconds to 2 minutes), with Record (Camera, Screen, Camera and screen, or Upload a video), 'Test with our sample video' (the SmartVideo sample presenter) and 'Go Back' to change the name or kind. The Record step is a video editor: on the left Camera, Screen and Both, Upload or select a video you made, Template (Apply template picks the landing page; Edit page changes it), and Customize (Header and Message with Free suggestions, and the Call-to-action, Calendar embed, Talk live and Transcript switches); the video on the right; and tools along the top: the Thumbnail designer, in Sendspark's three tabs - Thumbnail (text overlay of about 5 words with First name, Company and Job title, the fallbacks such as 'there', and the logo overlay: each prospect's logo, one logo found by website or uploaded, or none), Edit Preview (Animated GIF or Still image, Select preview, what is behind your camera bubble) and Edit Styles (text and banner colours, play button, duration badge); GIFs are 600 by 338, 3 seconds, loop forever and stay under about 1.5 MB, and each GIF also gets an Outlook still (its first frame) because Outlook on Windows does not animate GIFs; each prospect's row has Download GIF and the mail-merge .csv has GIF URL and Outlook still URL columns (the picture in your emails: Animated GIF or Still image, the moment from your video, what is behind your camera bubble - as in the video, just your video, or an image you upload - the words with First name, Company and Job title chips, the play button and each prospect's logo, a live preview for any prospect, Download this picture, and Make or Remake thumbnails once the campaign is generated; the Email card's Design thumbnail opens it too), CC (captions and transcript), the language, the script and teleprompter, trim and cut, copy a prospect link, preview the page, Browser check, Share video (on to the next step) and Close. The studio opens on Videos, your library of dynamic videos (like Sendspark): 'Create Dynamic Video' starts one (your voice, details and booking button carry over), each generated video is a card with its thumbnail, prospects, watched and clicks, Open brings it back with its links, and 'New prospects, same video' reuses the recording for a new list. The steps are Record, AI intro (voice and greeting), Page, Prospects and Generate & share. Variable chips (First name, Company, Job title, Last name) insert {{firstname}} and the others into the greeting, header and message. While generating, each prospect shows Waiting, Generating or Ready. Each prospect's row has Copy link, Copy email, Gmail (opens a ready Gmail draft), LinkedIn (copies a short message with their link and opens their profile from the LinkedIn URL column, or LinkedIn messages), Copy GIF, Embed, MP4 and Email. Page design (Page step) picks the plain video page or one of your Video Pages designs; one Generate click then voices every intro, publishes the campaign, publishes the prospect pages on that design and makes every prospect's thumbnail. Website backgrounds and errors: on the Prospects step, 'Check websites' captures every prospect's website now (free) and shows each prospect's status: Website ready, 'URL returned an error. Please use a different URL.', or No website. Error handling (on Prospects and in the Background card) chooses what happens to those prospects: 'Generate video using fallback data' (their video shows your Fallback URL) or 'Don't generate: show an error so I can update it' (Generate stops before anything is voiced or paid for and names them, so you can fix their website or remove them). In the prospect table, an orange Fallback tag marks prospects whose video uses the fallback website. LinkedIn profiles are never connected to or captured; use the Profile card background instead. Social pages as backgrounds: the Website column (shown as 'Website or social page'; CSV columns named Social, Social URL, YouTube, TikTok, Facebook or Instagram match it) also takes a prospect's social profile link, and their own profile page is captured (free, by SmartVideo's own browser) instead of the network's home page. YouTube channels (youtube.com/@name or /channel/...) and TikTok profiles (tiktok.com/@name) work. Facebook, Instagram and X show visitors a login page or block them, so those prospects get 'Page is content restricted. Please try a different page.' and the Error handling choice applies (fallback website, or stop and fix). LinkedIn links are not captured ('LinkedIn pages can't be captured. Use the Profile card background instead.'). A social page gives no logo for thumbnails. Capture with my browser (Prospects step, Website background): for pages that need you signed in (Facebook, Instagram, X), click 'Capture with my browser', which opens a tab named 'SmartVideo capture tab'; go back, click 'Start capturing', choose that tab in Chrome's share window and click Share. Each prospect's page loads in that tab, in your own signed-in browser, and a picture is kept (about 6 seconds a page; keep the tab open; Stop capturing keeps what was captured). SmartVideo never sees your password; the top bar of each page, where your own name and photo show, is cut off. Chrome and Edge on a computer only; LinkedIn is never captured. Each prospect shows a small picture of their background so a wrong one is easy to spot. Upload screenshot (on each prospect) uses your own picture of their page instead of a capture, also for prospects without a link; 'Use their link instead' removes it.

**Best for:** Sales people, founders and agencies who send personalized video to prospects and want each person to hear their own name in the sender's voice.

## When to use it

- You want to record one video and send a personalized version to many contacts.
- You want each contact to hear 'Hi <their name>' in your own voice.
- You want a landing page with a booking button under the video.
- You want a guided setup before working in the Timeline Editor.

## Key features

- Record step with Screen, Camera, Both (face bubble over the screen) and Audio modes, or Upload a video
- Full Recorder button: the browser Remotion Recorder (multiple cameras, captions, scenes, B-roll, end card); Use this video makes its export the campaign video
- Voice cloning from your recording or a separate 10 to 60 second voice sample, only after ticking 'This is my own voice'
- Stock voice option instead of cloning
- Greeting with {{firstname}} or {{company}}, up to 70 characters, with a first-name fallback (there or friend)
- Landing page header, message, company fallback and https booking button with live preview
- Contacts from a CSV (column matching, template download, repeated emails skipped) or added one at a time, up to 500
- Generate campaign: one voiced greeting per contact, a published video page and a personal link per contact, with Stop
- Copy link, Download .csv of links and Open landing page
- Campaigns table with videos, watched and button clicks, and per-contact views, plays and clicks
- Show the calendar: Calendly, Cal.com, Google Calendar appointment, HubSpot, SavvyCal or TidyCal booking pages embedded under the video
- Add from Lead Finder: pick saved leads with an email as contacts
- Email card: thumbnail text, subject and message with {{firstname}}, {{company}} and {{link}}; Make thumbnails; Copy email (with the thumbnail) and Email per contact; mail-merge .csv
- MP4 per contact: download that contact's finished video as a file
- Lip-sync the greeting (optional, paid): your mouth says each contact's name
- Thumbnails: animated GIF (3 seconds, choose where it starts) or still image; play button show/hide, style, colour and opacity; each prospect's company logo; text with {{firstname}}, {{company}}, {{jobtitle}}; Copy GIF and Embed per contact; Opened/Watched/Clicked per contact
- Camera effects in the recorder: background blur, virtual backgrounds (Office, Studio, Gradient or your own image), touch-up and mirror, recorded into the video
- Script card with an AI writer (Script, Email and Page tabs, language picker) and a teleprompter in the recorder
- Edit in the Record step: trim the start and end, cut sections out, add a clip before or after
- Captions and transcript made in your browser, with translations into other languages
- Recorder tools: draw on the screen (pen, arrow, box), camera Spotlight, Restart and Delete
- Landing page: publish the campaign onto any of your Video Pages designs; each contact's link opens their personalized page with their personal video
- Backgrounds behind your camera bubble: each contact's website (with a moving pointer), an image (theirs or yours), or a map of their address
- Output language: the greeting spoken in another language, and one-click translation of greeting, page and email
- Greeting variables: {{firstname}}, {{company}}, {{jobtitle}}
- Videos library: Create Dynamic Video, Open, New prospects same video
- Variable chips for {{firstname}}, {{company}}, {{jobtitle}} and {{lastname}}
- Per-prospect Waiting / Generating / Ready while generating
- Gmail and LinkedIn share buttons per prospect
- Sendspark-style landing page on any Video Pages design, with Your details
- Editor tools (scissors icon on the Record step): Cut, Look, Background, Audio, Captions, Text & graphics, B-roll, Chapters and Export, previewed live and rendered in your browser with Apply edits
- Lip-sync the greeting: your mouth says each prospect's name (one paid MuAPI lip-sync request per different greeting, about $0.05 each; ones already made are reused for free)
- Live alerts: the bell and the campaign's Alerts card update the moment a prospect watches or clicks
- Talk live: prospects can video-call you from their page while you're available
- Add from my contacts: pick prospects from your phone's contacts (Android Chrome)
- One tab edits a campaign at a time; another tab follows along read-only
- Full-screen recorder: camera and microphone pickers, live mic level meter, 3-2-1 countdown, review with trim, Retake / Download / Use this take
- Recorder audio settings: noise suppression, echo cancellation, automatic volume, computer sound in screen recordings, and Test my microphone
- Prospect table: All/Generated/Sent/Watched filters, watched %, Share window (Link, GIF, Embed) and a ⋯ send menu.
- Email and Slack alerts: choose watch and click triggers, save an email or Slack webhook, see Recent activity.
- Welcome questions, Find My Brand step and "Your first video" sample.
- Create dynamic video: Multiple variables, AI greeting or Same audio, with recording guidelines and a sample video.
- Check websites and Error handling (fallback website or stop and fix) for website backgrounds.
- Social pages as backgrounds, Capture with my browser and Upload screenshot.
- Thumbnail designer: text overlay, logo, GIF or still, play button and styles with a live preview.
- Videos home with Search your videos, a sort menu, an In progress card and totals; How far prospects watched (reached 25, 50, 75% and finished).
- Contact checks on your device: Check your list (with Remove duplicates and Undo) and Check the personal fields before generating.
- Free suggestions for header, message and button, and a second button text test.
- Who to follow up first: prospects ranked from what the pages recorded, with Mark followed up.
- QR code and Share in the Share window; Download share pack (.zip) with links.csv, emails.txt and QR codes.
- Get notified: browser push notifications for watches and clicks.
- Needs attention with Try the failed ones again, upload retries and a draft backup you can Restore.
- Browser check: Before you record, Sound check of your recording and What this browser can do.
- Transcript search (studio and prospect page), Speech model on this device (choose or Remove), Saved presets, Device presets, Portrait 4:5, Suggest best moments, Profile card looks.
- Recorder: Even out my voice, Camera quality, Float controls and Float over other windows; take length written into WebM files.

## Modes

- **My cloned voice**: The greeting is spoken in a clone of your own voice (MiniMax through MuAPI).
- **Stock voice**: The greeting uses one of the built-in MiniMax voices; no cloning or consent step.

## Every feature, one by one

### Record

Click Record to open the recorder; it defaults to Both (screen with a round camera bubble) and you can switch to Screen, Camera or Audio. After you stop, the take plays large; drag the Trim handles to cut the start or end, then click Use this take (or Retake, or Download) and the video is uploaded to your storage. Or click Upload a video. The Your recording card shows the length and whether it has sound. Or click Full Recorder (captions, scenes, B-roll) to open the Recorder studio, export there, and click Use this video.

**Why use it:** Every campaign starts from one video.

**You need:** Camera, screen and microphone permission, or a video file.

**Watch out:** Uploading needs you to be signed in. Leave a two-second pause at the start: the personalized greeting plays there.

### Clone your voice

On the Voice step choose My cloned voice, tick 'This is my own voice', then click Clone from my recording or Record a voice sample. The studio takes up to 60 seconds of speech from the recording, prepares it as a WAV sample and clones it with MiniMax through MuAPI. When it finishes it shows 'Cloned voice ready'.

**Why use it:** Contacts hear the greeting in your own voice.

**You need:** At least 10 seconds of your speech, your MuAPI key in Settings > API keys, and the consent tick.

**Watch out:** Only clone your own voice. Clone from my recording works only for a recording made or uploaded during this visit and with sound. Cloning uses your MuAPI credit.

### Greeting and fallback

Type the greeting with tokens, for example 'Hi {{firstname}}!'. Pick what to say when a first name is missing (there or friend), then click Generate greeting. The fallback line ('Hi there!') is generated and saved so contacts without details still hear a greeting. Type a name and click Preview to hear one example.

**Why use it:** Every contact hears a greeting, even with missing details.

**You need:** A cloned or stock voice.

**Watch out:** Up to 70 characters. Each Generate or Preview is one paid speech request on your MuAPI key.

### Customize the landing page

Set the Header and Message with {{firstname}} and {{company}}, what to say if the company is missing, and the Call-to-action button label and Booking link. The preview on the right shows how it reads for a sample contact, Mike at Acme.

**Why use it:** Turns views into booked meetings.

**You need:** A header; a label and an https booking link if the button is on.

**Watch out:** The booking link must start with https://.

### Contacts

Click Upload a .csv, match your columns (First name, Last name, Email, Company, Website) and click Import, or fill the Or add one fields and click Add contact. Download template gives a ready CSV. The list on the right shows everyone with Remove and Remove all, and under it Add more contacts and Download .CSV (your contact list as a file). Below the list the 'Check your list' card flags problems.

**Why use it:** Each contact gets their own personal link.

**You need:** At least a first name or an email per contact.

**Watch out:** Up to 500 contacts. Rows without a name or email are skipped, and repeated emails are added once.

### Generate campaign

Shows how many contacts there are, how many are greeted by name, the voice and the booking button, then Generate campaign voices each contact's greeting, publishes the video page and lists every personal link. Contacts without a first name get the fallback greeting. Stop cancels before anything is published. Regenerate and republish updates the same campaign. Once generated, the same row also has Download .csv of links, Open landing page, See engagement (jumps to the prospect table), Share campaign (opens the Share window for the first prospect) and Download share pack (.zip). A note under the facts says what the pages record: that the page was opened, how far the video was watched and which buttons were clicked, and that nothing is recorded for viewers whose browser sends Do Not Track or Global Privacy Control.

**Why use it:** Gets every contact a link that greets them by name.

**You need:** Steps 1 to 4 complete, sign in, and your MuAPI key.

**Watch out:** Each greeting is a paid speech request on your MuAPI key (repeated names are voiced once); you are asked to confirm first.

### Personal links

Each link opens the public video page with the contact's greeting, the header and message filled with their details, and your booking button. Use Copy link, or Download .csv of links to paste into your email tool.

**Why use it:** Send in emails or messages.

**You need:** A generated campaign.

**Watch out:** Contact details travel in the link itself, so anyone with a link can read the name and company in it.

### Campaigns

Lists your outreach campaigns with the date, number of videos (contacts), how many contacts watched, and booking button clicks. Click a campaign name to see each contact's views, plays and clicks and to open its video page. Refresh reloads. It is the Results table on the Videos step, under the video cards, the totals and 'How far prospects watched'; Create Dynamic Video and New prospects, same video replace the old + New campaign button.

**Why use it:** See who watched and who clicked.

**You need:** Sign in.

**Watch out:** Shows up to 50 recent campaigns. Contact names show for the campaign in this browser; others show contact ids.

### Show the calendar

In Customize, tick 'Show the calendar under the video'. The landing page shows your booking page itself under the button, so contacts book without leaving.

**Why use it:** Fewer clicks to a booked meeting.

**You need:** A Calendly, Cal.com, Google Calendar appointment, HubSpot, SavvyCal or TidyCal https link.

**Watch out:** Other booking sites only get the button.

### Add from Lead Finder

In Contacts, click Add from Lead Finder, tick the saved leads and click Add. Each becomes a contact with the business email, name (as company) and website.

**Why use it:** Send videos to prospects you found in Lead Finder.

**You need:** Leads saved in Lead Finder; signed in.

**Watch out:** Leads without an email can't be added; they have no first name, so they hear the fallback greeting.

### Email and thumbnails

After generating, the Email card sets the thumbnail and the email. Thumbnail: Animated GIF (3 seconds from the point you pick with Select preview) or Still image (pick the frame); the play button (Show, Solid/Outline/Glass, colour, opacity); Logo shows each prospect's company logo found on their website. Make thumbnails creates one per prospect (contacts who would get the same picture share one). Each personal link then has Copy GIF (the clickable thumbnail for pasting into an email), Embed (HTML for email tools), Copy email (the whole email with the thumbnail), Email (your mail app) and a status in the prospect table (Generating, Generated, Sent or Watched, with the percentage watched).

**Why use it:** Video emails get more clicks with a personalized thumbnail.

**You need:** A generated campaign.

**Watch out:** The app doesn't send email itself: paste into Gmail or Outlook, or use a mail-merge tool. Logos need the prospect's website; contacts without one get no logo.

### MP4 per contact

In Personal links, MP4 renders that contact's video (their greeting and website background) in your browser and downloads it.

**Why use it:** Attach the video or post it somewhere links don't work.

**You need:** A generated campaign.

**Watch out:** Rendering takes about as long as the video; MP4 in Chrome and Edge, WebM elsewhere.

### Lip-sync the greeting

In Generate, tick Lip-sync the greeting before generating. The first seconds of your recording are lip-synced to each contact's greeting, so your mouth says their name.

**Why use it:** A more natural personal greeting.

**You need:** A personalized greeting and a recording that starts with you facing the camera.

**Watch out:** Paid: one MuAPI lip-sync video request per distinct greeting, on top of the voice, about a minute each. If one fails, that contact still hears their greeting without lip-sync.

### Camera effects

In the recorder's Camera or Both mode, click Effects. Background: None, Blur (with Blur amount), Office, Studio, Gradient or Upload image. Touch-up softens your skin; Mirror flips the camera. The preview shows the effect and it is recorded into the video, so AI intros made from it keep it.

**Why use it:** Hide a messy room or look more polished.

**You need:** A camera.

**Watch out:** Runs on your device; slower computers may lower the frame rate. The person cut-out is automatic and can miss fine edges.

### Script and teleprompter

In Record, the Script card holds what you'll say. Write with AI drafts it from who it's for and what you want to say, in the language you pick; the Email and Page tabs draft the email (Generate step) and the landing page text (Customize). In the recorder, Teleprompter shows the script over the preview, highlights the current line and scrolls while you record (Speed and Font size; Practice to try it first). It is never recorded. Tick Follow my voice to have it scroll to where you are as you speak instead of at a set speed (speech is recognised on your device with the Moonshine model, downloaded once, about 50 MB).

**Why use it:** Keep eye contact and say it right the first time.

**You need:** A script, typed or written with AI.

**Watch out:** Write with AI is one small text request on your MuAPI key. The script has no {{tokens}}: the same recording goes to everyone and only the greeting at [pause] is personalized.

### Edit the video

Under your recording, Edit sets Start at and End at, cuts sections out (from and to seconds, Cut this part out, Undo), and Combine adds a clip before (an intro) or after (a demo). Apply edits makes the new video in your browser and replaces the recording.

**Why use it:** Remove mistakes and pauses, or join an intro to a demo.

**You need:** A recording.

**Watch out:** Needs Chrome or Edge. Applying edits makes a new video, so the voice sample is taken from it again.

### Captions and transcript

Make captions transcribes your recording in your browser (Whisper, downloaded once). Click any line to fix it. Search the transcript finds lines, and Download .srt, .vtt and .txt save them. Add translation creates captions in another language, also in your browser. The transcript shows under the video on each contact's page.

**Why use it:** Viewers can read along, search and translate.

**You need:** A recording with speech.

**Watch out:** The speech model is about 80 MB and the translation model is larger; both download once.

### Draw, spotlight, restart

While recording Screen or Both, the preview shows your screen: draw with Pen, Arrow or Box in a colour; marks fade after a few seconds and are recorded. In Both, Spotlight makes your camera big in the middle until you click it again. Delete throws the take away; Restart throws it away and starts again.

**Why use it:** Point things out and keep attention on you.

**You need:** Screen or Both mode.

**Watch out:** Draw on the preview in the recorder, not on the shared screen itself.

### Landing page design

The landing page belongs to the dynamic video, as in Sendspark. Choose landing page picks one of your 33 designs (or the plain video page); Edit page opens the visual editor with your recording in the video, and Save page keeps your changes with this video. Each prospect's link opens the page with their own personal video. On Generate & share the Landing page card has the same buttons: any change updates every prospect's link at once. Nothing is saved in Video Pages.

**Why use it:** Use your branded landing page designs for outreach.

**You need:** A generated campaign.

**Watch out:** Designs built from blocks keep their own words; change them in Video Pages. Video events from the personal player are counted on the campaign.

### Image and map backgrounds

In Customize → Video background, An image puts each contact's own picture (the Background image column, an https link) behind your camera bubble, or your uploaded image for everyone else. A map of their address uses the Address column: maps are made when you generate (addresses are looked up on OpenStreetMap). Each contact's website shows with a pointer moving over it (turn it off with the checkbox).

**Why use it:** Make each video feel made for that contact.

**You need:** Address or Background image columns, and a fallback image.

**Watch out:** Addresses are sent to OpenStreetMap to find them. Contacts whose address can't be found get the fallback image.

### Output language

In Voice, Output language sets the language the greeting is spoken in (your cloned or stock voice). Translate greeting, page and email rewrites those texts into it, keeping {{tokens}}.

**Why use it:** Reach prospects in their language.

**You need:** A greeting.

**Watch out:** Translate is one small text request on your MuAPI key; check the result. The main recording stays in the language you recorded it in.

### Editor tools

On the Record step click the scissors icon. Cut: trim, cut sections, add a clip before or after, Remove silences (keeps the greeting pause at the start) and transitions. Look: shape (Same as recording, Landscape 16:9, Square 1:1, Portrait 4:5, Vertical 9:16), rotate, flip, zoom, brightness, contrast, saturation, warmth, vignette. Background: blur, a picture or a solid colour behind you (MediaPipe, frame by frame). Audio: waveform, volume, Make it louder (FFmpeg loudness), background music. Captions: burned-in captions in 5 styles plus .srt and .vtt downloads. Text & graphics: text, name and title, logo or picture (optionally with its background removed by BG0, in your browser), animated stickers, and Saved presets. B-roll: a clip, a picture, or each prospect's own website, full screen or in a corner. Chapters: made from your captions and shown under the video. Export: Device presets (Light, Balanced, Best quality) and File size (Small file, Standard, High quality). The video area plays your edits live; Apply edits renders them from your original recording into a new video; new text, logos and stickers are placed where they cover nothing else, and a card warns you if something overlaps.

**Why use it:** Polish one recording before it becomes hundreds of personal videos, with free tools that run in your browser.

### Personal text and their website

A text with {{firstname}} or {{company}}, and B-roll set to Their website, are not burned into the video: they are added to every prospect's video when you generate, so each prospect sees their own name, company and website.

**Why use it:** Personalize what is on screen, not just what is said.

### Lip-sync the greeting

On Generate & share, tick Lip-sync the greeting. The first seconds of your video are cut out once and each prospect's greeting is lip-synced onto them, so your mouth says their name. Leave a pause at the start at least as long as the longest greeting: you are warned before paying if your first words would be covered. Failed prospects still hear their greeting, with the reason shown.

**Why use it:** The greeting looks natural instead of your mouth not moving.

### Live alerts

When a prospect starts watching, gets to 75% or clicks your button, the bell at the top updates at once and pulses, and on Generate & share the Alerts card shows it (for example “Mike Ross is watching your video · just now”) and adds it to Recent activity. If the live connection drops, the bell still refreshes every few minutes.

**Why use it:** Follow up while they are still on your page.

### Talk live

Turn on “Let prospects call me live” in the Page step (or the editor's Talk live switch), then generate. Click “Live calls off” at the top of Video Outreach to make it “Available for live calls”. While that tab is open, the prospect's page shows “Talk live with <your first name> now”. When they click, you get “Mike Ross wants to talk live” with Accept and Decline; on Accept you are in a video call (Mute, Camera off, Hang up). If you don't answer in 30 seconds, decline, or the call can't connect, their page points them to your booking button. Every call is listed under “Live calls” in Generate & share: who called, when, and whether it was answered (with how long it lasted), missed, declined or didn't connect.

**Why use it:** Turn a warm viewer into a conversation on the spot.

### Add from my contacts

In Prospects on an Android phone in Chrome, Add from my contacts opens the phone's contact picker. Only the people you pick are added; anyone without an email address is skipped and counted.

**Why use it:** Add people you already know without a CSV.

### Open in another tab

If Video Outreach is open in two tabs, only one edits the campaign. The other shows “This campaign is open in another tab”, follows its changes and is read-only. Click Edit here instead to edit there; closing the editing tab hands editing back.

**Why use it:** Two tabs can't overwrite each other's work.

### Recorder layout and recording

The recorder opens full screen. Pick Screen, Camera, Screen + Camera or Audio at the top. The bottom bar has your camera and microphone, a live level meter and the round record button. Recording starts after a 3-2-1 countdown (click to start at once, Esc to cancel; change it to Off or 5 seconds in Settings). While recording, Space pauses and resumes and Esc stops. In Screen and Screen + Camera, 'Choose what to share' shows your screen in the preview before you record. After you stop, the take plays large with Trim handles; Retake records again, Download saves it, Use this take keeps it (trimmed if you moved the handles). The take's length is written into the file, so a downloaded WebM take seeks and shows its length everywhere. While recording, Pause/Resume, Restart, Delete and (Screen + Camera) Spotlight are on the bottom bar, and in Chrome and Edge Float controls opens a small always-on-top window.

**Why use it:** You see yourself clearly, know your mic works before you start, and only keep the part you want.

### Recorder audio settings

Click Settings in the recorder. Microphone picks the mic, with a level meter: 'No sound' means the mic isn't picking you up; 'Too loud' means your voice is distorting, so move back or lower the mic volume. Noise suppression removes steady background noise, Echo cancellation stops speaker sound coming back into the mic, and Automatic volume evens out loud and quiet speech (turn it off if your volume pumps up and down). In Screen and Screen + Camera, Include computer sound records the tab's or screen's sound mixed with your voice; tick 'Share tab audio' or 'Share system audio' in Chrome's share window. Even out my voice (off by default) turns room hiss down between sentences, lifts a quiet voice and stops loud moments from distorting as you record; if the browser cannot do it, the take is recorded as usual. Test my microphone records 4 seconds and plays it back so you can hear how you'll sound. With a camera, Camera quality offers 1080p HD, 720p and 480p, and Countdown offers Off, 3 seconds or 5 seconds. Settings are remembered.

**Why use it:** Clean, even sound without needing an audio editor.

### Prospect table and Share window

After Generate, the 'Generated videos' card lists one row per prospect: thumbnail, name and email (with the line "Hears: ..." showing the exact greeting they get), company, website (an orange "Fallback" tag when their video uses your fallback website), a status (Generating, Generated, Sent or Watched), and the percentage watched (hover it to see "Clicked your button" when they clicked). Filter buttons All, Generated, Sent and Watched show counts. Each row has "Share", a "⋯" menu and "Delete" (asks to confirm and removes their row and link). Share opens a window with three tabs: Link (their personal page, with Copy link, Open, Share where the browser has a share sheet, and a QR code with Download PNG and Download SVG), GIF (or Thumbnail, when the picture is not a GIF; Copy GIF or Copy thumbnail, Download GIF or Download image, and Download Outlook still) and Embed (Copy code snippet for email platforms that take HTML). The ⋯ menu offers Copy link, Copy email, Gmail, Outlook, Email app (only when the prospect has an email), LinkedIn (opens their profile or LinkedIn messages and copies a short message with their link) and Download MP4. Using Copy link, Copy email, Gmail, Outlook, Email app or LinkedIn marks the prospect as Sent.

**Why use it:** See who has seen their video and send each personal link the way you prefer.

**You need:** A generated campaign

**Watch out:** The app does not send the message itself. The Outlook still exists because Outlook on Windows shows only the first frame of a GIF. Delete only removes the prospect from this campaign view.

### Email and Slack alerts

The Alerts card on Generate & share says alerts always show in the bell; tick "Send alerts by email or Slack" to also get them elsewhere. Choose "When they watch (starts, and 75%)" and/or "When they click your button", type "Email me at" (you@company.com) and/or a Slack incoming-webhook link (https://hooks.slack.com/services/…; in Slack use Apps → Incoming Webhooks → add to a channel), then press "Save alerts" (it reads "Saved" for a moment). A "Recent activity" list under it shows the latest alerts for the campaign. Each watch or click raises one alert, and an email or Slack message is sent once even if sending has to be retried.

**Why use it:** Follow up the moment a prospect watches or clicks.

**You need:** An email address and/or a Slack webhook link

**Watch out:** "That email address doesn't look right." and "Paste a Slack incoming-webhook link" appear for bad entries. If your account does not have alerts switched on, it says "Email and Slack alerts aren't switched on for this account yet. The bell still shows who watched."

### Welcome questions and Your first video

The first time you open Video Outreach a full-screen welcome asks, one question per screen with a progress bar, Back and Skip: what to do first ("Record personal videos" or "Dynamic videos", plus "Not sure? Learn it in the SmartVideo Academy"), who else on your team might use SmartVideo (Just myself, 2-5, 6-25, 25+ team members or My agency clients), how many videos you expect to send per month (Just a few, 100+, 1,000+, 5,000+, 10,000+ or Not sure), where you work (Company name, Website, Job title) and how you heard about SmartVideo (a list or "Something else…"). A last step, "Find My Brand", reads your website for logo, colours and images; press "Save my Brand Kit and finish", "Review it in Find My Brand", or Skip. Answers are saved to your account and leaving half-way resumes at the same question. Then "Your first video" makes a personalized sample for you as the first prospect: check your first name, company and website, click "Make my video", watch the steps (capture your website, add your name to the voice, render your video, build your landing page), then watch it or open it on your landing page. "Make one for my prospects" opens Create Dynamic Videos and "Do this later" skips it.

**Why use it:** Get set up with your own company details and see a finished personalized video before you record anything.

**You need:** Your answers (where you work cannot be skipped)

**Watch out:** Shown once; making the first video takes about 2 minutes and uses one short speech request on your MuAPI key.

### Create dynamic video: kinds and guidelines

"Create Dynamic Video" asks for a campaign name and a kind: Multiple variables (the greeting says several details such as name and company), AI greeting ("Hi Name" in your voice) or Same audio (everyone hears your recording as it is, with no AI voice; the AI intro step is skipped). "Get started" then shows the guidelines for that kind ("Multiple Variables Video Guidelines", "AI Greeting Video Guidelines" or "Same Audio Video Guidelines"): language, fallback words or a pause for the greeting, and a length of 10 seconds to 2 minutes. From there you can Record (Camera, Screen, Camera and screen, or Upload a video), press "Test with our sample video" (the SmartVideo sample presenter) or "Go Back" to change the name or kind.

**Why use it:** Pick the right kind of dynamic video and record it the way that kind needs.

**You need:** A campaign name and a kind

**Watch out:** Same audio skips the AI intro step and uses no AI voice.

### Check websites and Error handling

On the Prospects step, "Check websites (N)" captures every prospect's website now (free) and shows each prospect's status: Website ready, "URL returned an error. Please use a different URL." or No website (the button then reads "Websites checked"). "Error handling" decides what happens to prospects without a working website: "Generate video using fallback data" (their video shows your Fallback URL) or "Don't generate: show an error so I can update it" (Generate stops before anything is voiced or paid for and names them). Prospects using the fallback get an orange "Fallback" tag in the table. Each prospect also shows a small picture of their background so a wrong one is easy to spot.

**Why use it:** Catch bad or missing websites before you spend credit.

**You need:** A Website column or a website per prospect

**Watch out:** LinkedIn pages are never captured ("LinkedIn pages can't be captured. Use the Profile card background instead.").

### Social pages, Capture with my browser and Upload screenshot

The Website column (shown as "Website or social page"; CSV columns named Social, Social URL, YouTube, TikTok, Facebook or Instagram match it) also accepts a prospect's social profile link, and their own profile page is captured instead of the network's home page. YouTube channels and TikTok profiles work; Facebook, Instagram and X show a login page or block visitors, so those prospects get "Page is content restricted. Please try a different page." and your Error handling choice applies. For pages that need you signed in, click "Capture with my browser": it opens a tab named "SmartVideo capture tab"; go back, click "Start capturing", choose that tab in Chrome's share window and click Share. Each page loads in your own signed-in browser and a picture is kept (about 6 seconds a page; keep the tab open; "Stop capturing" keeps what was captured). "Upload screenshot" on a prospect uses your own picture of their page (also for prospects without a link); "Use their link instead" removes it.

**Why use it:** Show each prospect their own social profile or a page you captured yourself behind your camera bubble.

**You need:** Social links in the Website column, or screenshots

**Watch out:** Capture with my browser works in Chrome and Edge on a computer only. SmartVideo never sees your password; the top bar of each page (your own name and photo) is cut off. A social page gives no logo for thumbnails.

### Thumbnail designer

The Thumbnail designer (from the Record step toolbar or the Email card's "Design thumbnail") has three tabs. Thumbnail: a text overlay of about 5 words with First name, Company and Job title chips, fallback words such as "there", and the logo overlay (each prospect's logo, one logo found by website or uploaded, or none). Edit Preview: Animated GIF or Still image, "Select preview" for the moment in your video, and what is behind your camera bubble. Edit Styles: text and banner colours, play button and Timestamp badge (Show Timestamp, with its own colour and opacity). It shows a live preview for any prospect, "Download this picture", and "Make thumbnails" or "Remake" once the campaign is generated.

**Why use it:** Make the picture in your email look personal for each prospect.

**You need:** Your video recorded first ("Add your video first.")

**Watch out:** GIFs are 600 by 338, 3 seconds, loop forever and stay under about 1.5 MB; each GIF also gets an Outlook still. The mail-merge .csv has GIF URL and Outlook still URL columns.

### Videos home: search, sort and In progress

Videos is the first pill in the step bar. It opens 'Dynamic Videos' with a Create Dynamic Video button. Once you have saved videos, a 'Search your videos' box, a sort menu (Newest first, Name A to Z, Most watched) and Clear filters appear. A video you have started but not generated shows as an 'In progress' card with a Continue button. Each generated video is a card with its thumbnail, date, prospects, watched and clicks, an Open button and 'New prospects, same video'; the one that is open is tagged 'Open now'. With nothing yet you see the sample presenter video and 'Turn one video into thousands'.

**Why use it:** Find an earlier campaign fast, pick up unfinished work, or reuse one recording for a new list.

**You need:** None to look around; sign in to see watched and click counts.

**Watch out:** The library keeps your last 30 generated videos in this browser only. Watched and clicks come from your account.

### Totals and How far prospects watched

On the Videos step, tiles show Campaigns, Contacts, Watched and Button clicks across your campaigns. Under them, 'How far prospects watched' shows bars for 'Reached 25%', 'Reached 50%', 'Reached 75%' and 'Watched to the end', with how many prospects got that far, the line 'Average N% of the video among N prospects who pressed play.' and a summary such as 'N opened their link · N form leads · N button clicks'.

**Why use it:** See where viewers drop off, not only who pressed play.

**You need:** Sign in and prospects who have opened their links.

**Watch out:** Appears once prospects open their links. Only what the pages really recorded is counted. If your account has no progress data it says 'How far each prospect watched is not available for this account yet.' Nothing is recorded for viewers whose browser sends Do Not Track or Global Privacy Control.

### Check your list

On the Prospects step, once there are contacts, the 'Check your list' card checks them on your device and counts duplicates, 'with an unusual email', 'with a website that does not look right', 'without a first name (fallback used)', 'without a company (fallback used)' and 'without an email'. The first 20 warnings are listed as 'Row N, name: ...'; 'Everything looks good.' shows when nothing is wrong. 'Remove N duplicates' removes repeated contacts and Undo puts them back.

**Why use it:** Fix a messy list before you spend credit on greetings.

**You need:** A contact list.

**Watch out:** Syntax and completeness only: a well-formed email is not proof that mail gets through. Undo is offered only until you add or remove another contact. Removing duplicates clears a generated campaign, so you generate again.

### Check the personal fields

Before the first Generate, the 'Check the personal fields' card lists every {{token}} you use in the greeting, header, message, email subject, email body and thumbnail text, and checks every prospect: '{{token}} is empty for N prospects and has no fallback, so it will be left blank.', '{{token}} uses its fallback for N prospects.' or 'Every prospect has a value for every field.' 'See each prospect' (first 50) shows the value each token gets, or '(empty)'. With no tokens it says 'You are not using any {{tokens}}, so every prospect gets the same words.'

**Why use it:** Catch blanks in a greeting or email before it goes out.

**You need:** Contacts and at least one {{token}} in your words.

**Watch out:** Shown on Generate & share until the campaign is first generated.

### Free suggestions

In the editor's Customize area, under Header and Message, open 'Free suggestions' for ready-made wording: Header, Message (choose what it is for: Introduction, Demo or Follow-up) and Button. Click one to use it; wording keeps your {{tokens}}. Picking a Button text also turns the Call-to-action on.

**Why use it:** Get a starting point for the page words without writing from scratch.

**You need:** None.

**Watch out:** Fixed wording: no AI is used, nothing is sent anywhere and no credit is spent. Check it fits your offer.

### Button text test

With the Call-to-action on, tick 'Test a second button text (each viewer sees one at random)' and fill 'Second button text' (for example 'Get my demo'). Each viewer sees one of the two wordings at random and the page records which text was clicked.

**Why use it:** Learn which button wording gets more clicks.

**You need:** Call-to-action on, a Button label and a Second button text.

**Watch out:** The pick is remembered in the viewer's browser only when they allow full tracking; otherwise a new pick is made each visit.

### Who to follow up first

After prospects start opening links, the 'Who to follow up first' card on Generate & share ranks them by what the pages really recorded and shows each score with its reasons: 'Sent the form', 'Clicked the button', 'Watched to the end', 'Watched at least 75%', 'Played the video', 'Opened the page' and 'Active in the last day'. Prospects with nothing show 'No activity recorded yet'. 'Mark followed up' moves a prospect to the bottom and the button reads 'Followed up'; click it again to undo.

**Why use it:** Spend your follow-up time on the people who showed interest.

**You need:** A generated campaign with some activity.

**Watch out:** Shows facts, not intentions. It lists the top 15 ('Showing 15 of N'). Marks stay with your campaign.

### QR code in the Share window

In a prospect's Share window the Link tab has Copy link and Open, a Share button (only in browsers with a share sheet, mostly phones and Safari) and a 'QR code' of their personal link with 'Download PNG' and 'Download SVG' to print or put on a card.

**Why use it:** Hand a prospect their personal video on paper or on screen.

**You need:** A generated campaign.

**Watch out:** A QR code needs a secure (https) link ('A QR code needs a secure (https) link.'). The QR holds only their personal link. Copy link, Copy GIF or Share marks the prospect as Sent.

### Download share pack (.zip)

After generating, 'Download share pack (.zip)' makes one file named <campaign>-share-pack.zip with links.csv (first name, last name, email, company, link, thumbnail and QR file), emails.txt (every prospect's email ready to paste) and a QR code per prospect as SVG and PNG. The message afterwards says 'Share pack downloaded: links, emails and a QR code for each prospect.'

**Why use it:** Give an assistant or a mail tool everything for the whole list in one file.

**You need:** A generated campaign.

**Watch out:** Made on your device. Prospects without a secure link get no QR code and the message says how many were skipped. It does not send anything.

### Get notified (browser notifications)

On Generate & share the 'Get notified' card, 'A notification on this device when someone watches or clicks, even with this site closed.', has 'Enable on this device' and 'Disable on this device'. It uses the same push setup as the rest of SmartVideo.

**Why use it:** Hear about a watch or click even when the tab is closed.

**You need:** Sign in and a browser that supports notifications.

**Watch out:** Without sign-in the card says 'Sign in to turn on notifications.' Browser check shows whether this browser supports push. Alerts by email or Slack are set in the Alerts card.

### Needs attention and retries

If some prospects did not finish a generation (a website that could not be captured while the background is Website, or a lip-sync that failed) a 'Needs attention' card lists each as 'Name: reason' (first 30). 'Try the failed ones again' runs Generate again: greetings, website pictures and lip-sync clips that already finished are reused, and only what failed or changed is made again. Uploading your recording also retries: 'The upload did not go through. Trying again (1 of 3)…'.

**Why use it:** Fix a few failures without paying for everything again.

**You need:** A generation with at least one failure.

**Watch out:** You are still asked to confirm before any paid step runs. A sign-in problem or other refusal is not retried. Fix the cause first (for example a better website).

### Draft backup and Restore it

Your draft is also copied to this browser's IndexedDB. If the normal copy is empty (cleared or storage full), the Videos step offers 'We found a draft … backed up in this browser (date). It is kept on this device only, not in your account.' with 'Restore it' and 'Not now'.

**Why use it:** Get your work back after the browser cleared its storage.

**You need:** A draft that was saved before.

**Watch out:** Local to this browser, not synced to your account. An unfinished upload (a temporary blob: link) is not kept. If the draft already has work, 'Restore it' says 'Your draft already has work in it, so the backup was not restored.' 'Not now' deletes the backup.

### Browser check

The Browser check tool in the editor's top bar has three parts. 'Before you record' lists Secure page, Camera and microphone support, Video format, Camera and microphone found, Camera permission, Microphone permission, Space for the recording, Battery and Connection, each marked Ready, Check or Fix first with one sentence on what to do. 'Sound check of your recording' has 'Check the sound' (then 'Check again') and gives 'N out of 100' with Good, Could be better or Needs work, notes, and 'Voice about N dB, background about N dB, N% distorted'. 'What this browser can do' lists each feature (recording, media, on-device AI, sharing, notifications, storage, device) as Ready, Needs permission, Not available or Unknown.

**Why use it:** Find out before you record that the camera, microphone, space and browser are fine, and whether the sound is good enough.

**You need:** A recording with sound for the sound check.

**Watch out:** Nothing is requested, opened or uploaded by these checks. Check the sound says 'There is no sound in this recording to check.' for silent videos. It is a guide only: it does not predict replies.

### Transcript search and speech model

In the Captions tool, once captions exist, 'Search the transcript' hides lines that do not match and shows 'N matches' or 'No matches'; Enter plays the first match in the preview. A box with the same name sits above the transcript on each prospect's page. 'Speech model on this device' (under Make captions and under the captions list) lets you choose Accurate (about 80 MB), Fast (about 40 MB) or Best accuracy (about 250 MB; about 590 MB on GPU), shows whether it is on this device and has Remove to free the space.

**Why use it:** Find a spot in a long video, and control how much storage the caption model uses.

**You need:** Captions made from your recording.

**Watch out:** Search runs on your device. After Remove you are asked before the model downloads again. The chosen model is remembered in this browser if it allows it ('This browser would not keep the choice for next time.').

### Saved presets for text and graphics

In the editor's Text & graphics tab, 'Saved presets' keeps a set of text, name straps, logos, pictures and stickers. 'Save these as a preset' stores what is on this video (positions, colours, words and how long each shows), 'Add “name” (N)' places fresh copies on a new video starting where you are, and Delete removes a preset.

**Why use it:** Reuse your intro kit on every new video.

**You need:** Text and graphics on a video.

**Watch out:** Up to 20 presets of 12 items each, kept in this browser only. Only https pictures or this site's own pictures are kept, never temporary ones.

### Device presets and Portrait 4:5

On the editor's Export tab, 'Suggested for this device' recommends Light, Balanced or Best quality from what the browser says about itself (memory, processors, data saver). Light means smaller files and 4 frames for Suggest best moments, Balanced the usual settings and 8 frames, Best quality larger files and 12 frames. Choosing one also sets File size (Small file, Standard, High quality). On the Look tab, Shape now also offers Portrait 4:5.

**Why use it:** Match export size and speed to the computer you are on.

**You need:** A recording.

**Watch out:** Nothing is measured by running a test and nothing is sent. Small file and High quality re-encode with FFmpeg in your browser. Your choice is remembered in this browser.

### Suggest best moments and Logo Search

In the Thumbnail designer, next to 'Select preview', 'Suggest best moments' samples frames of your video in your browser, ranks them by sharpness, lighting and contrast and shows them as moments to click (Cancel stops it). Under 'Logo Search', type a company site such as acme.com and click 'Find logo' to use that one logo on every prospect's thumbnail; 'Remove the logo' clears it.

**Why use it:** Pick a sharp, well-lit still, and put a logo on without uploading.

**You need:** A recorded video; a website for Find logo.

**Watch out:** It does not detect faces or predict opens. The number of frames follows your device preset. If the video cannot be analysed it says 'This video cannot be analysed here. Pick a moment with the scrubber.' and 'No logo found on that website. Upload one instead.' can appear.

### Profile card looks

With the Profile card background, 'Card look' offers Classic, Midnight, Soft and Brand colour. The card shows each contact's name, job title, company, logo or initials and LinkedIn address behind your camera bubble.

**Why use it:** Match the card behind you to your brand.

**You need:** Contacts with names; optional job title, company and LinkedIn URL.

**Watch out:** Changing the look clears the generated campaign: generate again to make new cards.

### What viewers see on a prospect's page

A prospect's page shows your brand row (logo or initial and company or name from Your details), the header and message, the video, the booking button and, while you are available, Talk live. With Calendar embed on, 'Pick a time that suits you' shows your booking page. Chapters and the transcript sit beside the video, with 'Search the transcript'. The footer says 'Video message by <you>'. A 'What this page records' note says in plain words what is tracked: that the page was opened, whether the video was played and how far, and which buttons were clicked, and that it can tell the link was made for them.

**Why use it:** Know exactly what your prospects see, including the privacy note.

**You need:** A generated campaign.

**Watch out:** When the viewer's browser or the link asks for no tracking the note says 'Tracking is off for this visit' and nothing is recorded. Pages embedded in a landing page design show only the player.

### Floating controls and script while recording

While recording, 'Float controls' (only in browsers that support it, such as Chrome and Edge) opens a small always-on-top window with the time, your sound level, Pause or Resume and Stop, so you can record another window; the button then reads 'Close floating controls'. In the Script panel, 'Float over other windows' does the same for the teleprompter ('Close floating script').

**Why use it:** Run a screen recording from another window without losing the controls or your script.

**You need:** Chrome or Edge (Document Picture-in-Picture).

**Watch out:** Only one floating window can be open per tab, so opening one closes the other. The buttons are hidden where the browser can't do it.

## How to use it

1. On Videos, click Create Dynamic Video.
2. Record: record or upload your video.
3. AI intro: clone your voice or choose a stock voice, and write the greeting with the variable chips.
4. Page: write the header and message, your details and the booking button.
5. Prospects: add a CSV (LinkedIn URL column optional), Lead Finder leads, or one at a time.
6. Generate & share: generate, then send each prospect their link by email, Gmail or LinkedIn.
7. Back on Videos, open any dynamic video again and see who watched and clicked.

## Inputs

- **Greeting**: The line spoken at the start, e.g. Hi {{firstname}}!
- **Booking link** (optional): Your Cal.com, Calendly or other booking page.
- **Voice sample** (optional): Your own speech used to clone your voice.

## What you get

- A published video page per campaign
- A voiced greeting per contact
- A personal link per contact, and a CSV of links
- Views, plays and clicks per contact

## Example workflows

### Find prospects in Lead Finder, export them as CSV, record one video in Video Outreach, import the CSV, generate the campaign and send each personal link.

## Use cases

### Cold outreach

### Follow-ups after a demo

### Event follow-up

## Limits to know about

- **Paid voice requests**: Each named contact's greeting costs one speech request. Workaround: Repeated names are voiced once; a greeting without {{firstname}} needs no per-contact requests.
- **Browser-only draft**: Switching browsers loses the unfinished draft. Workaround: Generate the campaign; published campaigns show in Campaigns on any device when signed in.

## Troubleshooting

- **No sound in the recording**
- **Missing MuAPI key**
- **Booking link without https://**

## FAQ

**Can I clone someone else's voice?**

No. You must tick 'This is my own voice'; only clone your own.

**What does a contact without a name hear?**

The fallback greeting, for example 'Hi there!'.

**Do the editor tools cost anything?**

No. Silence removal, colour, background blur, captions (Whisper), picture background removal (BG0), stickers, B-roll and FFmpeg all run in your browser. Only the AI voice and lip-sync use your MuAPI key.

**Can I change my edits after applying them?**

Yes. Edits are always made from your original recording, so you can change, move or remove any text, caption or graphic and click Apply edits again: the new video replaces the old one (nothing is burned in twice). The background change is done first, before text and graphics, so they stay sharp, and it is reused when you only change other things.

**Why does my second tab say the campaign is open in another tab?**

Only one tab edits a campaign at a time, so two tabs can't overwrite each other. Click Edit here instead to edit in this tab; the other tab becomes read-only. Closing the editing tab gives editing back to the other one.

**How does Talk live work, and what does the prospect need?**

Turn on “Let prospects call me live” in the Page step and generate, then switch on Available for live calls at the top of Video Outreach and keep that tab open. Prospects on your pages see Talk live and their browser asks for their camera and mic. The call goes directly between the two browsers. On some strict company networks it can't connect; then their page shows your booking button instead. Calls aren't recorded.

**Do I need to refresh to see who is watching?**

No. The bell and the Alerts card on Generate & share update the moment a prospect watches or clicks.

**The recorder says my camera or microphone is blocked. What do I do?**

Click the camera or lock icon at the left of your browser's address bar, set Camera and Microphone to Allow, then try again. The message clears by itself once access is allowed. If it says no camera was found, plug one in or choose Screen or Audio only; if it's busy in another app, close Zoom, Teams or FaceTime.

**My recording sounds bad (echo, noise or too quiet). What can I change?**

In the recorder click Settings. Keep Noise suppression and Echo cancellation on unless you wear headphones; turn Automatic volume off if your volume rises and falls. Pick the right microphone and watch the level meter while you talk: it should move into the middle, without 'Too loud'. Click Test my microphone to hear 4 seconds back before you record.

**Can I record the sound playing on my computer?**

Yes, in Screen or Screen + Camera: turn on Settings → Include computer sound, then in Chrome's share window tick 'Share tab audio' (for a tab) or 'Share system audio' (for the whole screen, Windows and ChromeOS). It is mixed with your microphone.

## Tips

- Leave a two-second pause at the start of your recording.
- Keep the greeting short.
- The screen stays awake while you record or read the teleprompter, so long takes don't dim.
- The browser's Back and Forward buttons move between Video Outreach steps.
- Use your real voice sample in a quiet room.
- Test the booking link before sharing.

## Related studios

- **Lead Finder**: Finds the contacts to send to Move there when: Before recording, to build your list.
- **Personalizer**: Build a page on a canvas and personalize it per contact with tokens.
- **Avatar Studio**: Create talking avatars and lip sync videos.
- **Recorder**: Record webcam and screen together, add captions and scenes, export a finished video.
- **Video Pages**: Turn any video into a branded landing page with a CTA, lead form and analytics.
