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

Video Outreach (#/outreach, under Marketing & Outreach in the side menu) runs a whole outreach campaign in six steps, without opening any editor.

Record opens the recorder (Screen, Camera, Both or Audio) or takes an uploaded video. AI intro (the Voice step) clones your own voice from the recording or a separate sample, after you tick 'This is my own voice'. It can also use a stock voice. You write the greeting (for example 'Hi {{firstname}}!'), choose a fallback (there or friend) and click Generate greeting. Page sets the landing page header, message, company fallback and a booking button with an https link, with a live preview.

Prospects takes a CSV (with a column-matching table and a downloadable template) or contacts added one at a time. Generate & share voices the greeting for each contact on your MuAPI key and publishes the campaign as one video page. It lists every contact's personal link with Copy link, Download .csv of links and Open landing page. Videos lists your outreach campaigns with videos, watched and button clicks, and per-contact views, plays and clicks.

Each personal link opens the public video page (/watch/<id>) with that contact's greeting. The header and message are filled with their details, and your booking button is shown.

The landing page works like Sendspark: the page belongs to the dynamic video. On the Page step, click 'Choose landing page' to pick one of your 33 landing pages (with live pictures of each) or the plain video page. Then click 'Edit page' to change its words, pictures and sections in the visual editor, with your recording playing in it. Finish with 'Save page'. Each prospect's link opens that page with their own personal video in it. Write {{firstname}} or {{company}} in the page's text to personalize it.

After Generate, any change updates the campaign's page at once. This covers Edit page and choosing another page. Every prospect's link shows the change without generating again. Nothing is saved in Video Pages, and campaign pages are not listed there. The calendar option only applies to the plain video page.

Video Outreach needs SmartVideo full access. Anyone can open it and look around, and a banner says it is a preview. Recording, uploading, generating greetings and campaigns, AI writing and making your first video open the upgrade screen with the plans. Buying there carries on with what you clicked.

The first time you open Video Outreach, a SmartVideo welcome asks what you want to do first. It has five questions, then a last Find My Brand step. The questions ask what you want to do first (Record personal videos or Dynamic videos), who else on your team might use SmartVideo, and how many videos you expect to send per month. They also ask where you work (company, website, job title) and how you heard about SmartVideo. The last step reads your website to build a Brand Kit you can save or skip.

Back and Skip move between questions, but where you work cannot be skipped. Leaving half-way picks up at the same question. Your answers are saved to your account, so the welcome never shows again. Your company, job title and website fill in here.

Then 'Your first video' makes a personalized video for you as the first prospect. Check your first name, company and website, and click 'Make my video'. It takes about 2 minutes and uses one short speech request on your MuAPI key. You watch it being made (your website, your name in the voice, the video, your landing page). Then you can watch it or open it on your landing page. 'Make one for my prospects' opens Create Dynamic Videos, and 'Do this later' skips it.

Create Dynamic Video (on the Dynamic Videos page) asks for a campaign name and a kind. Multiple variables means the greeting says several details, like name and company. AI greeting means 'Hi Name' in your voice. Same audio means everyone hears your recording as it is, with no AI voice, and the AI intro step is skipped. Get started then shows how to record for that kind. It covers the language, fallback words for variables or a pause for the greeting, and a length of 10 seconds to 2 minutes. The options are Record (Camera, Screen, Camera and screen, or Upload a video), 'Test with our sample video' (the SmartVideo sample presenter) and 'Go Back' to change the name or kind.

The Record step is a video editor. On the left are Camera, Screen and Both, then Upload or select a video you made. Next is Template, where Apply template picks the landing page and Edit page changes it. Then comes Customize, with Header and Message (with Free suggestions) and the Call-to-action, Calendar embed, Talk live and Transcript switches. The video is on the right. Tools run along the top.

The Thumbnail designer has Sendspark's three tabs. The Thumbnail tab has a text overlay of about 5 words with First name, Company and Job title, and fallbacks such as 'there'. It also has the logo overlay: each prospect's logo, one logo found by website or uploaded, or none. The Edit Preview tab has Animated GIF or Still image, Select preview, and what is behind your camera bubble. The Edit Styles tab has text and banner colors, play button and duration badge.

GIFs are 600 by 338, 3 seconds, loop forever and stay under about 1.5 MB. Each GIF also gets an Outlook still (its first frame), because Outlook on Windows does not animate GIFs. Each prospect's row has Download GIF, and the mail-merge .csv has GIF URL and Outlook still URL columns.

The thumbnail is the picture in your emails. You choose Animated GIF or Still image, the moment from your video, and what is behind your camera bubble. That can be as in the video, just your video, or an image you upload. You also set the words with First name, Company and Job title chips, the play button and each prospect's logo. A live preview works for any prospect. You can Download this picture, and Make or Remake thumbnails once the campaign is generated. The Email card's Design thumbnail opens the designer too.

The other tools along the top are CC (captions and transcript), the language, the script and teleprompter, and trim and cut. There are also buttons to copy a prospect link and preview the page. The last ones are Browser check, Share video (on to the next step) and Close.

The studio opens on Videos, your library of dynamic videos (like Sendspark). 'Create Dynamic Video' starts one, and your voice, details and booking button carry over. Each generated video is a card with its thumbnail, prospects, watched and clicks. Open brings it back with its links, and 'New prospects, same video' reuses the recording for a new list.

The steps are Record, AI intro (voice and greeting), Page, Prospects and Generate & share. Variable chips (First name, Company, Job title, Last name) insert {{firstname}} and the others into the greeting, header and message. While generating, each prospect shows Waiting, Generating or Ready. Each prospect's row has Copy link, Copy email, Gmail (opens a ready Gmail draft) and LinkedIn. LinkedIn copies a short message with their link and opens their profile from the LinkedIn URL column, or LinkedIn messages. The row also has Copy GIF, Embed, MP4 and Email.

Page design (Page step) picks the plain video page or one of your Video Pages designs. One Generate click then voices every intro and publishes the campaign. It also publishes the prospect pages on that design and makes every prospect's thumbnail.

Website backgrounds and errors work as follows. On the Prospects step, 'Check websites' captures every prospect's website now (free) and shows each prospect's status. The status is Website ready, 'URL returned an error. Please use a different URL.', or No website. Error handling (on Prospects and in the Background card) chooses what happens to those prospects. 'Generate video using fallback data' means their video shows your Fallback URL. 'Don't generate: show an error so I can update it' means Generate stops before anything is voiced or paid for and names them, so you can fix their website or remove them. In the prospect table, an orange Fallback tag marks prospects whose video uses the fallback website. LinkedIn profiles are never connected to or captured. Use the Profile card background instead.

Social pages can be used as backgrounds. The Website column is shown as 'Website or social page'. CSV columns named Social, Social URL, YouTube, TikTok, Facebook or Instagram match it. It also takes a prospect's social profile link. Their own profile page is captured (free, by SmartVideo's own browser) instead of the network's home page. YouTube channels (youtube.com/@name or /channel/...) and TikTok profiles (tiktok.com/@name) work.

Facebook, Instagram and X show visitors a login page or block them. Those prospects get 'Page is content restricted. Please try a different page.', and the Error handling choice applies (fallback website, or stop and fix). LinkedIn links are not captured ('LinkedIn pages can't be captured. Use the Profile card background instead.'). A social page gives no logo for thumbnails.

Capture with my browser (Prospects step, Website background) is for pages that need you signed in (Facebook, Instagram, X). Click 'Capture with my browser', which opens a tab named 'SmartVideo capture tab'. Go back, click 'Start capturing', choose that tab in Chrome's share window and click Share. Each prospect's page loads in that tab, in your own signed-in browser, and a picture is kept. This takes about 6 seconds a page. Keep the tab open. Stop capturing keeps what was captured.

SmartVideo never sees your password. The top bar of each page, where your own name and photo show, is cut off. This works in Chrome and Edge on a computer only, and LinkedIn is never captured. Each prospect shows a small picture of their background, so a wrong one is easy to spot. Upload screenshot (on each prospect) uses your own picture of their page instead of a capture, also for prospects without a link. 'Use their link instead' removes it.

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
- Thumbnail looks: in the thumbnail designer, Look picks the classic picture or one of 30 free templates (website spotlight, personal greeting, before and after, real estate, restaurant, QR card and more) drawn in your browser from your caption, each prospect's website picture and logo, and a frame of your video; nothing is invented when a prospect lacks a logo or website
- Compare two looks: choose a second look and each prospect gets one of the two by a fixed rule; the Generated videos step then shows how many of each opened their page, with the sample size and no predicted results
- Bulk thumbnails: one failed prospect no longer stops the rest; Retry failed, Make the missing, Stop, and Download all thumbnails (.zip) with each GIF and its Outlook still
- Camera effects in the recorder: background blur with an amount slider, virtual backgrounds (Office, Studio, Gradient, your own image or your own looping video), touch-up and mirror, recorded into the video. Fine controls: background brightness, zoom and slide, a shadow behind you, edge softness, steadier edges (less flicker) and a Compare switch with the original on the left. All of it runs in your browser and uses no credits
- Screen + Camera: choose the camera window's shape (Circle, Rounded or Square), put it in a corner or the centre from the Position list, drag it in the preview and resize it with the corner handle or the size slider. Settings has a Frame rate choice (15, 24, 30 or 60 fps) next to the resolution choice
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
- Browser check: Before you record, Sound check of your recording, Eye contact in your recording and What this browser can do.
- Transcript search (studio and prospect page), Speech model on this device (choose or Remove), Saved presets, Device presets, Portrait 4:5, Suggest best moments, Profile card looks.
- Recorder: Even out my voice, Camera quality, Float controls and Float over other windows; take length written into WebM files.
- Research card on the Prospects step: read each prospect's website (one, selected or all), see every detail with the page it came from, and approve what is used
- Brand details on the research card: colors, fonts seen, slogan, headline, description, social pages, a suggested tone and testimonials (a quote is unusable until you record permission). Refresh selected re-reads the site and lists what changed.

A chosen color and picture apply to that prospect's thumbnail only, and approved facts show as notes in the recorder setup panel. A customer quote can go in your text once you tick permission and choose it (Use in my text). Withdrawing permission removes it. Each logo says what its file type can do.

Fonts every computer has (Arial, Georgia and similar) can be used on the thumbnail text. A custom font is shown by name but not used. Product picture and Service picture buttons put a picture the scan labeled that way behind the thumbnail bubble.

A note under each prospect says which background they will get, including a failed capture.
- Pictures card (under the research card). For each prospect, choose an opening frame, closing frame, product, service or location picture, and their logo, from what the scan found.

They become clips in the video (a whole-screen scene or a corner picture for the seconds you set) and a logo overlay, filled per prospect from their own link. A prospect with no picture simply gets no clip.

The card also has page settings (brand color and logo, galleries, a background, an introduction, proposal and offer in your own words) and saved setups you can reuse. Other tools are Prepare pictures for the selected prospects and Preview all messages with what was left out.

There are also an introduction email and saved brand profiles. Find website helps for a prospect with none, and a branch picker serves multi-location businesses.
- Contact details found on a prospect's site can fill empty fields (never overwriting), with undo
- Pitch ideas with their evidence, marked "not checked" where the scan cannot tell
- Scripts, subject lines, closings and call-to-action ideas built only from approved details
- A product, service, offer or location page (or image) from their site as the video background. Or a brand card (their logo and colors, drawn in your browser and uploaded with your other files), and their logo on the thumbnail once you choose it. In the Brand Kit window, Look deeper runs the same scan and fills only empty fields. It also lists the other logos it found.
- City and industry on the landing-page link; group prospects by approved industry, city or service; talking points beside the follow-up list
- Keep my face in the frame (Look tool) and Eye contact in your recording (Browser check): both run a face model in your browser, nothing is uploaded.
- Presenter check (Browser check tool): looks at your recording in your browser and reports your face (how long it was in view, head tilt and direction, smile, blinks, more than one person), your hands (a timeline of when they are in view or cut off, how much they move, with Relaxed, Normal and Strict limits, and moments you pointed with an Add an arrow here button) and your posture (shoulder level and position). It also ranks the best thumbnail moments and offers Follow my face.
- Follow my face: the crop glides to keep you in a tall or square picture as you move, optionally keeping your hands in and zooming in when you sit back. Thumbnails can be cropped around your face from a moment the check liked.
- Presenter help while recording (optional, off until you turn it on): live coaching hints when your face leaves the picture or the camera is badly placed, and hand-gesture controls with a hold bar. Open palm pauses or resumes, Thumbs up marks a good moment, Thumbs down marks a moment to cut, Closed fist stops, Victory starts a countdown, a finger pointing up moves the teleprompter on, and I love you is yours to set. A gesture only counts after you hold it for about a second (a bit over two for Stop). Marks appear in the Cut tool.
- Thumbnail fonts: a font every computer has, or one of 46 listed Google Fonts, can be used on the thumbnail text. A business's own custom font is shown by name only.
- A Video Page for one prospect: from the Research card, make a draft page from what was found about them and the pictures you chose, with their own video. Publish it in Video Pages, press Check, and their personal link replaces the campaign link for them.
- Video Pages button in the step bar: opens the full Video Pages window (all designs, the visual editor, My pages) with this campaign's own recording on the page and the campaign's contacts listed first under Personalize for. Closing the window returns you to the campaign as you left it. It no longer opens with your newest creation from the history.
- Research saved to your account: business profiles and each prospect’s approvals are kept in your account as well as this browser, with a status line on the Research card. If another device saved a prospect first, that version is kept and you are told.
- Long lists and a campaign review: a quick read can take up to 50 new websites in one run (a longer list runs in several rounds, because the browser keeps up to 500 research profiles) (deep and complete-profile reads stay at 30), and Campaign review shows who is ready, who is missing something and who failed, with a CSV of the exceptions to work through.
- Speech coach: after captions are made, open Speech coach to see your pace, how much of the recording is speech, and every "um", repeated word and long pause marked on a timeline. Tick the ones to cut, press Cut, and they go into the same cut list as Cut and tidy, with Undo.
- Browser storage readout: the speech-model panel shows how much of your browser's storage the site is using, so you know before downloading a model.
- Sound check goes further: it also says how steady your voice is and marks any stretch that is much quieter than the rest, and you can download your original recording or just the sound as a .wav, all made in your browser.
- Captions timing: if the words show a little early or late, press 0.5 s earlier or 0.5 s later (up to 5 seconds) and every caption line and the speech coach's word times move together.
- Finishing touches for sound (Edit, Audio): mild steady-noise reduction, a clearer-voice curve, an even-out for loud and quiet words, fade in and fade out, turning the sound off for chosen seconds, and Bass and Treble sliders (about 8 dB either way). They run in your browser with FFmpeg when you press Apply, and loudness (if you chose it) is set last.
- Step, split, reorder and freeze (Edit, Cut): the Previous frame and Next frame buttons under the preview (or the , and . keys) move one frame at a time, at the clip's own frame rate when the browser can tell it, else 30 fps, with a frame number and time shown. Split at playhead cuts the video in two at that moment (up to 12 parts); Earlier and Later change the order and Delete part removes one; Join all parts puts it back. Freeze frame at playhead holds that picture for 0.5 to 5 seconds, with silence meanwhile. FFmpeg builds the new video when you press Apply edits; the finished length, fades, muted seconds and captions follow the new order. The preview itself keeps the original order.
- Finishing touches for the picture (Edit, Look): sharpen, shadows and highlights, even out the exposure, reduce grain and a mild steady for shaky shots, and a Playback speed from half to double (sound and picture stay together; a fade out and the muted seconds count from the finished, faster or slower, video). These are ordinary filters, not AI, and skin smoothing is not offered.
- Campaign size (Prospects step): shows which tier the list is in (30, 100, 250 or 500) and a plain safety plan from the limits in the code and what your browser reports; a list over 500 is never cut, the extra contacts are held aside and offered as a CSV for the next batch
- Campaign review (Generate & share, once a campaign exists): every prospect with a mark for approved profile, script, thumbnail, video fields, page link and message; filter by ready, missing something (or one missing thing), failed, approved, needs an asset; approve one prospect or all that are ready; per-prospect overrides and needs-an-asset exceptions; download only the approved prospects as a CSV or a ZIP
- Free local voice (Voice step): greetings are spoken on your own computer with the Kokoro voice model (Apache-2.0), no credits and no upload; English only. Choose a voice and a speed, add ready-made lines (name, business, place, product, service, offer, call to action), say how a name should sound, and stop, retry or reuse a batch.
- Write with a model on this device (Script tool): an optional small language model that runs in your browser and drafts an outreach script, teleprompter script, video intro, headline, description, call to action, email intro, outreach message, thumbnail headline, landing-page headline, video summary or chapters from the prospect's approved research and your own words; it lists every number, price, name, place or claim it added that is not in your facts, and nothing is used until you press Use this draft
- Engagement report (Campaigns step): pick a campaign and a date range, filter by prospect or business, see plays, pauses, replays, unique viewers, thumbnail clicks and a rule-based score with its reasons, and export the rows on screen as CSV
- Thumbnail click tracking: the picture in each email links to the prospect's page with a short design tag; the page records one click per viewing session (nothing when the viewer opts out), and the report compares thumbnail designs
- Campaign comparison: campaigns side by side with rates that need a real denominator; a winner is named only when each side has at least 10 prospects
- Browser check: a banner and the Checks list say what this browser lacks (WebGPU, WebCodecs, SIMD, shared memory, OffscreenCanvas, recording formats, camera, storage) and what happens instead
- Calendar booking tracking: a time booked in the embedded Calendly calendar counts as a button click labelled "Booked a time" (the invitee's details are never read); other calendars cannot be detected
- Recovery: pieces of a recording are kept in this browser while you record, so after a refresh or crash the Videos page and Record step offer "Recover unfinished recording" (with its length and size) or Discard; a recording stops safely, keeping what was recorded, when the browser runs low on storage; a speech-model download that did not finish is shown under "Speech model on this device" with Start over; a failed or cancelled edit export keeps its settings and offers Retry (as WebM when the browser cannot make MP4)
- Email kit: nine branded email templates, copy HTML, .html download and a mail-merge file, with no sending from our servers
- Domain health check (SPF, DKIM, DMARC, MX, website certificate, RDAP registration) and contact data quality check
- Free AI (on this device) section for drafts, voiceover and captions in your browser

## Modes

- **My cloned voice**: The greeting is spoken in a clone of your own voice (MiniMax through MuAPI).
- **Stock voice**: The greeting uses one of the built-in MiniMax voices; no cloning or consent step.
- **Free local voice**: The greeting is spoken in the browser by the Kokoro 82M voice model after a one-time download of about 93 MB (asked first, and removable). No credits are used and the text stays on your computer. English only.

## Every feature, one by one

### Record

Click Record to open the recorder. It defaults to Both (screen with a round camera bubble), and you can switch to Screen, Camera or Audio. After you stop, the take plays large. Drag the Trim handles to cut the start or end. Then click Use this take (or Retake, or Download), and the video is uploaded to your storage.

You can also click Upload a video. The Your recording card shows the length and whether it has sound. Or click Full Recorder (captions, scenes, B-roll) to open the Recorder studio, export there, and click Use this video.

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

Click Upload a .csv, match your columns (First name, Last name, Email, Company, Website) and click Import. Or fill the Or add one fields and click Add contact. Download template gives a ready CSV.

The list on the right shows everyone, with Remove and Remove all. Under it are Add more contacts and Download .CSV (your contact list as a file). Below the list, the 'Check your list' card flags problems.

**Why use it:** Each contact gets their own personal link.

**You need:** At least a first name or an email per contact.

**Watch out:** Up to 500 contacts. Rows without a name or email are skipped, and repeated emails are added once.

### Generate campaign

This panel shows how many contacts there are and how many are greeted by name. It also shows the voice and the booking button. Generate campaign then voices each contact's greeting, publishes the video page and lists every personal link. Contacts without a first name get the fallback greeting. Stop cancels before anything is published. Regenerate and republish updates the same campaign.

Once generated, the same row also has Download .csv of links and Open landing page. It also has See engagement (jumps to the prospect table), Share campaign (opens the Share window for the first prospect) and Download share pack (.zip).

A note under the facts says what the pages record. They record that the page was opened, how far the video was watched and which buttons were clicked. Nothing is recorded for viewers whose browser sends Do Not Track or Global Privacy Control.

**Why use it:** Gets every contact a link that greets them by name.

**You need:** Steps 1 to 4 complete, sign in, and your MuAPI key.

**Watch out:** Each greeting is a paid speech request on your MuAPI key (repeated names are voiced once); you are asked to confirm first.

### Personal links

Each link opens the public video page with the contact's greeting. The header and message are filled with their details, and your booking button is shown. Use Copy link, or Download .csv of links to paste into your email tool.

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

After generating, the Email card sets the thumbnail and the email. For the thumbnail, you can choose Animated GIF (3 seconds from the point you pick with Select preview) or Still image (pick the frame). You can also set the play button (Show, Solid/Outline/Glass, color, opacity). Logo shows each prospect's company logo found on their website.

Make thumbnails creates one per prospect. Contacts who would get the same picture share one.

Each personal link then has several buttons. Copy GIF copies the clickable thumbnail for pasting into an email. Embed gives HTML for email tools. Copy email copies the whole email with the thumbnail. Email opens your mail app. The prospect table also shows a status (Generating, Generated, Sent or Watched, with the percentage watched).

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

In Record, the Script card holds what you'll say. Write with AI drafts it from who it's for and what you want to say, in the language you pick. The Email and Page tabs draft the email (Generate step) and the landing page text (Customize).

In the recorder, Teleprompter shows the script over the preview and highlights the current line. It scrolls while you record, with Speed and Font size settings, and Practice lets you try it first. It is never recorded. Tick Follow my voice to have it scroll to where you are as you speak, instead of at a set speed. Speech is recognized on your device with the Moonshine model, which is downloaded once and is about 50 MB.

**Why use it:** Keep eye contact and say it right the first time.

**You need:** A script, typed or written with AI.

**Watch out:** Write with AI is one small text request on your MuAPI key. The script has no {{tokens}}: the same recording goes to everyone and only the greeting at [pause] is personalized.

### Edit the video

Under your recording, Edit sets Start at and End at, cuts sections out (from and to seconds, Cut this part out, Undo), and Combine adds a clip before (an intro) or after (a demo). Apply edits makes the new video in your browser and replaces the recording.

**Why use it:** Remove mistakes and pauses, or join an intro to a demo.

**You need:** A recording.

**Watch out:** Needs Chrome or Edge. Applying edits makes a new video, so the voice sample is taken from it again.

### Captions and transcript

Make captions transcribes your recording in your browser (Whisper, downloaded once). Click any line to fix it. Search the transcript finds lines. Download .srt, .vtt and .txt save them. Add translation creates captions in another language, also in your browser. The transcript shows under the video on each contact's page.

**Why use it:** Viewers can read along, search and translate.

**You need:** A recording with speech.

**Watch out:** The speech model is about 80 MB and the translation model is larger; both download once.

### Draw, spotlight, restart

While recording Screen or Both, the preview shows your screen: draw with Pen, Arrow or Box in a color; marks fade after a few seconds and are recorded. In Both, Spotlight makes your camera big in the middle until you click it again. Delete throws the take away; Restart throws it away and starts again.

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

On the Record step, click the scissors icon. The editor has these tabs.

Cut: trim, cut sections, add a clip before or after, Remove silences (keeps the greeting pause at the start) and transitions. Look: shape (Same as recording, Landscape 16:9, Square 1:1, Portrait 4:5, Vertical 9:16), rotate, flip, zoom, brightness, contrast, saturation, warmth and vignette. Background: blur, a picture or a solid color behind you (MediaPipe, frame by frame). Audio: waveform, volume, Make it louder (FFmpeg loudness) and background music. Captions: burned-in captions in 5 styles, plus .srt and .vtt downloads.

Text & graphics: text, name and title, logo or picture (optionally with its background removed by BG0, in your browser), animated stickers, and Saved presets. B-roll: a clip, a picture, or each prospect's own website, full screen or in a corner. Chapters: made from your captions and shown under the video. Export: Device presets (Light, Balanced, Best quality) and File size (Small file, Standard, High quality).

The video area plays your edits live. Apply edits renders them from your original recording into a new video. New text, logos and stickers are placed where they cover nothing else, and a card warns you if something overlaps.

**Why use it:** Polish one recording before it becomes hundreds of personal videos, with free tools that run in your browser.

### Personal text and their website

Some items are not burned into the video. These are a text with {{firstname}} or {{company}}, and B-roll set to Their website. They are added to every prospect's video when you generate, so each prospect sees their own name, company and website.

**Why use it:** Personalize what is on screen, not just what is said.

### Lip-sync the greeting

On Generate & share, tick Lip-sync the greeting. The first seconds of your video are cut out once and each prospect's greeting is lip-synced onto them, so your mouth says their name. Leave a pause at the start at least as long as the longest greeting: you are warned before paying if your first words would be covered. Failed prospects still hear their greeting, with the reason shown.

**Why use it:** The greeting looks natural instead of your mouth not moving.

### Live alerts

A prospect may start watching, get to 75% or click your button. When that happens, the bell at the top updates at once and pulses. On Generate & share, the Alerts card shows it (for example “Mike Ross is watching your video · just now”) and adds it to Recent activity. If the live connection drops, the bell still refreshes every few minutes.

**Why use it:** Follow up while they are still on your page.

### Talk live

Turn on “Let prospects call me live” in the Page step (or the editor's Talk live switch), then generate. Click “Live calls off” at the top of Video Outreach to make it “Available for live calls”. While that tab is open, the prospect's page shows “Talk live with <your first name> now”.

When they click, you get “Mike Ross wants to talk live” with Accept and Decline. On Accept, you are in a video call (Mute, Camera off, Hang up). If you don't answer in 30 seconds, you decline, or the call can't connect, their page points them to your booking button.

Every call is listed under “Live calls” in Generate & share. The list shows who called, when, and whether it was answered (with how long it lasted), missed, declined or didn't connect.

**Why use it:** Turn a warm viewer into a conversation on the spot.

### Add from my contacts

In Prospects on an Android phone in Chrome, Add from my contacts opens the phone's contact picker. Only the people you pick are added; anyone without an email address is skipped and counted.

**Why use it:** Add people you already know without a CSV.

### Open in another tab

If Video Outreach is open in two tabs, only one edits the campaign. The other shows “This campaign is open in another tab”, follows its changes and is read-only. Click Edit here instead to edit there; closing the editing tab hands editing back.

**Why use it:** Two tabs can't overwrite each other's work.

### Recorder layout and recording

The recorder opens full screen. Pick Screen, Camera, Screen + Camera or Audio at the top. The bottom bar has your camera and microphone, a live level meter and the round record button.

Recording starts after a 3-2-1 countdown. Click to start at once, or press Esc to cancel. You can change it to Off or 5 seconds in Settings. While recording, Space pauses and resumes and Esc stops. In Screen and Screen + Camera, 'Choose what to share' shows your screen in the preview before you record.

After you stop, the take plays large with Trim handles. Retake records again, Download saves it, and Use this take keeps it (trimmed if you moved the handles). The take's length is written into the file, so a downloaded WebM take seeks and shows its length everywhere.

While recording, Pause/Resume, Restart, Delete and (Screen + Camera) Spotlight are on the bottom bar. In Chrome and Edge, Float controls opens a small always-on-top window.

**Why use it:** You see yourself clearly, know your mic works before you start, and only keep the part you want.

### Recorder audio settings

Click Settings in the recorder. Microphone picks the mic, with a level meter. 'No sound' means the mic isn't picking you up. 'Too loud' means your voice is distorting, so move back or lower the mic volume.

Noise suppression removes steady background noise. Echo cancellation stops speaker sound coming back into the mic. Automatic volume evens out loud and quiet speech. Turn it off if your volume pumps up and down.

In Screen and Screen + Camera, Include computer sound records the tab's or screen's sound mixed with your voice. Tick 'Share tab audio' or 'Share system audio' in Chrome's share window. Even out my voice (off by default) turns room hiss down between sentences, lifts a quiet voice and stops loud moments from distorting as you record. If the browser cannot do it, the take is recorded as usual.

Remove background noise (model) (off by default) runs a small noise-removal model on your device as you record, so it can also take out a fan, a street or keyboard clicks, not just steady hiss. Its strength slider mixes the cleaned sound with the original. The first time it downloads about 149 KB after asking you, and your browser keeps it. It adds about 20 ms of sound delay. If your browser cannot run it, the take is recorded as usual and says so. It can also be applied afterwards in Edit > Audio.

Test my microphone records 4 seconds and plays it back, so you can hear how you'll sound. With a camera, Camera quality offers 1080p HD, 720p and 480p, and Countdown offers Off, 3 seconds or 5 seconds. Settings are remembered.

**Why use it:** Clean, even sound without needing an audio editor.

### Remove background noise (Edit > Audio)

In Edit > Audio, 'Remove background noise (model)' has a Strength slider that is Off at 0. Raise it to clean the sound of the whole video with RNNoise, a small trained noise-removal model that runs in your browser, when you press Apply edits. It can take out a fan, a street, a keyboard or room noise as well as hiss, which the milder 'Reduce steady background noise' filter below it cannot. A voice can sound a little thinner at full strength, so try about 60 to 80 percent first.

'Listen: before and after' cleans the first 12 seconds of your sound and plays it next to the original, so you can judge before applying. The first time you listen or apply, it asks before downloading the model, which is about 149 KB, and your browser keeps it; your sound never leaves your device. If your browser cannot run the model, or it cannot be downloaded, Apply skips noise removal, finishes the rest of your edits and tells you.

**Why use it:** Remove a fan, street or keyboard noise from a recording you cannot redo, and hear the result first.

### Prospect table and Share window

After Generate, the 'Generated videos' card lists one row per prospect. Each row shows a thumbnail, name and email (with the line "Hears: ..." showing the exact greeting they get), company and website. An orange "Fallback" tag appears when their video uses your fallback website. The row also shows a status (Generating, Generated, Sent or Watched) and the percentage watched. Hover the percentage to see "Clicked your button" when they clicked. Filter buttons All, Generated, Sent and Watched show counts.

Each row has "Share", a "⋯" menu and "Delete". Delete asks to confirm and removes their row and link.

Share opens a window with three tabs. Link is their personal page, with Copy link, Open, Share where the browser has a share sheet, and a QR code with Download PNG and Download SVG. GIF (or Thumbnail, when the picture is not a GIF) has Copy GIF or Copy thumbnail, Download GIF or Download image, and Download Outlook still. Embed has Copy code snippet for email platforms that take HTML.

The ⋯ menu offers Copy link, Copy email, Gmail, Outlook, Email app (only when the prospect has an email), LinkedIn and Download MP4. LinkedIn opens their profile or LinkedIn messages and copies a short message with their link. Using Copy link, Copy email, Gmail, Outlook, Email app or LinkedIn marks the prospect as Sent.

**Why use it:** See who has seen their video and send each personal link the way you prefer.

**You need:** A generated campaign

**Watch out:** The app does not send the message itself. The Outlook still exists because Outlook on Windows shows only the first frame of a GIF. Delete only removes the prospect from this campaign view.

### Email and Slack alerts

The Alerts card on Generate & share says alerts always show in the bell. Tick "Send alerts by email or Slack" to also get them elsewhere. Choose "When they watch (starts, and 75%)" and/or "When they click your button". Then type "Email me at" (you@company.com) and/or a Slack incoming-webhook link (https://hooks.slack.com/services/…). In Slack, use Apps → Incoming Webhooks → add to a channel. Then press "Save alerts" (it reads "Saved" for a moment).

A "Recent activity" list under it shows the latest alerts for the campaign. Each watch or click raises one alert. An email or Slack message is sent once, even if sending has to be retried.

**Why use it:** Follow up the moment a prospect watches or clicks.

**You need:** An email address and/or a Slack webhook link

**Watch out:** "That email address doesn't look right." and "Paste a Slack incoming-webhook link" appear for bad entries. If your account does not have alerts switched on, it says "Email and Slack alerts aren't switched on for this account yet. The bell still shows who watched."

### Welcome questions and Your first video

The first time you open Video Outreach, a full-screen welcome asks one question per screen. It has a progress bar, Back and Skip. The first question is what to do first ("Record personal videos" or "Dynamic videos", plus "Not sure? Learn it in the SmartVideo Academy"). The second is who else on your team might use SmartVideo (Just myself, 2-5, 6-25, 25+ team members or My agency clients). The third is how many videos you expect to send per month (Just a few, 100+, 1,000+, 5,000+, 10,000+ or Not sure). The fourth is where you work (Company name, Website, Job title). The fifth is how you heard about SmartVideo (a list or "Something else…").

A last step, "Find My Brand", reads your website for logo, colors and images. Press "Save my Brand Kit and finish", "Review it in Find My Brand", or Skip. Answers are saved to your account, and leaving half-way resumes at the same question.

Then "Your first video" makes a personalized sample for you as the first prospect. Check your first name, company and website, and click "Make my video". Watch the steps: capture your website, add your name to the voice, render your video and build your landing page. Then watch it or open it on your landing page. "Make one for my prospects" opens Create Dynamic Videos, and "Do this later" skips it.

**Why use it:** Get set up with your own company details and see a finished personalized video before you record anything.

**You need:** Your answers (where you work cannot be skipped)

**Watch out:** Shown once; making the first video takes about 2 minutes and uses one short speech request on your MuAPI key.

### Create dynamic video: kinds and guidelines

"Create Dynamic Video" asks for a campaign name and a kind. Multiple variables means the greeting says several details such as name and company. AI greeting means "Hi Name" in your voice. Same audio means everyone hears your recording as it is, with no AI voice, and the AI intro step is skipped.

"Get started" then shows the guidelines for that kind ("Multiple Variables Video Guidelines", "AI Greeting Video Guidelines" or "Same Audio Video Guidelines"). They cover the language, fallback words or a pause for the greeting, and a length of 10 seconds to 2 minutes. From there you can Record (Camera, Screen, Camera and screen, or Upload a video). You can also press "Test with our sample video" (the SmartVideo sample presenter), or "Go Back" to change the name or kind.

**Why use it:** Pick the right kind of dynamic video and record it the way that kind needs.

**You need:** A campaign name and a kind

**Watch out:** Same audio skips the AI intro step and uses no AI voice.

### Check websites and Error handling

On the Prospects step, "Check websites (N)" captures every prospect's website now (free) and shows each prospect's status. The status is Website ready, "URL returned an error. Please use a different URL." or No website. The button then reads "Websites checked".

"Error handling" decides what happens to prospects without a working website. "Generate video using fallback data" means their video shows your Fallback URL. "Don't generate: show an error so I can update it" means Generate stops before anything is voiced or paid for, and names them. Prospects using the fallback get an orange "Fallback" tag in the table. Each prospect also shows a small picture of their background, so a wrong one is easy to spot.

**Why use it:** Catch bad or missing websites before you spend credit.

**You need:** A Website column or a website per prospect

**Watch out:** LinkedIn pages are never captured ("LinkedIn pages can't be captured. Use the Profile card background instead.").

### Social pages, Capture with my browser and Upload screenshot

The Website column is shown as "Website or social page". CSV columns named Social, Social URL, YouTube, TikTok, Facebook or Instagram match it. The column also accepts a prospect's social profile link, and their own profile page is captured instead of the network's home page. YouTube channels and TikTok profiles work. Facebook, Instagram and X show a login page or block visitors. Those prospects get "Page is content restricted. Please try a different page." and your Error handling choice applies.

For pages that need you signed in, click "Capture with my browser". It opens a tab named "SmartVideo capture tab". Go back, click "Start capturing", choose that tab in Chrome's share window and click Share. Each page loads in your own signed-in browser, and a picture is kept. This takes about 6 seconds a page, so keep the tab open. "Stop capturing" keeps what was captured.

"Upload screenshot" on a prospect uses your own picture of their page, also for prospects without a link. "Use their link instead" removes it.

**Why use it:** Show each prospect their own social profile or a page you captured yourself behind your camera bubble.

**You need:** Social links in the Website column, or screenshots

**Watch out:** Capture with my browser works in Chrome and Edge on a computer only. SmartVideo never sees your password; the top bar of each page (your own name and photo) is cut off. A social page gives no logo for thumbnails.

### Thumbnail designer

The Thumbnail designer opens from the Record step toolbar or the Email card's "Design thumbnail". It has three tabs.

Thumbnail has a text overlay of about 5 words with First name, Company and Job title chips, and fallback words such as "there". It also has the logo overlay: each prospect's logo, one logo found by website or uploaded, or none. Edit Preview has Animated GIF or Still image, "Select preview" for the moment in your video, and what is behind your camera bubble. Edit Styles has text and banner colors, play button and Timestamp badge (Show Timestamp, with its own color and opacity).

The designer shows a live preview for any prospect and a "Download this picture" button. Once the campaign is generated, it also offers "Make thumbnails" or "Remake".

**Why use it:** Make the picture in your email look personal for each prospect.

**You need:** Your video recorded first ("Add your video first.")

**Watch out:** GIFs are 600 by 338, 3 seconds, loop forever and stay under about 1.5 MB. Each GIF also gets an Outlook still. The mail-merge .csv has GIF URL and Outlook still URL columns.

### Videos home: search, sort and In progress

Videos is the first pill in the step bar. It opens 'Dynamic Videos' with a Create Dynamic Video button. Once you have saved videos, a 'Search your videos' box, a sort menu (Newest first, Name A to Z, Most watched) and Clear filters appear.

A video you have started but not generated shows as an 'In progress' card with a Continue button. Each generated video is a card with its thumbnail, date, prospects, watched and clicks, an Open button and 'New prospects, same video'. The one that is open is tagged 'Open now'. With nothing yet, you see the sample presenter video and 'Turn one video into thousands'.

**Why use it:** Find an earlier campaign fast, pick up unfinished work, or reuse one recording for a new list.

**You need:** None to look around; sign in to see watched and click counts.

**Watch out:** The library keeps your last 30 generated videos in this browser only. Watched and clicks come from your account.

### Totals and How far prospects watched

On the Videos step, tiles show Campaigns, Contacts, Watched and Button clicks across your campaigns. Under them, 'How far prospects watched' shows bars for 'Reached 25%', 'Reached 50%', 'Reached 75%' and 'Watched to the end'. Each bar shows how many prospects got that far. The card also shows the line 'Average N% of the video among N prospects who pressed play.' and a summary such as 'N opened their link · N form leads · N button clicks'.

**Why use it:** See where viewers drop off, not only who pressed play.

**You need:** Sign in and prospects who have opened their links.

**Watch out:** Appears once prospects open their links. Only what the pages really recorded is counted. Nothing is recorded for viewers whose browser sends Do Not Track or Global Privacy Control. If your account has no progress data, the card says 'How far each prospect watched is not available for this account yet.'

### Check your list

On the Prospects step, once there are contacts, the 'Check your list' card checks them on your device. It counts duplicates and contacts 'with an unusual email', 'with a website that does not look right', 'without a first name (fallback used)', 'without a company (fallback used)' and 'without an email'.

The first 20 warnings are listed as 'Row N, name: ...'. 'Everything looks good.' shows when nothing is wrong. 'Remove N duplicates' removes repeated contacts, and Undo puts them back.

**Why use it:** Fix a messy list before you spend credit on greetings.

**You need:** A contact list.

**Watch out:** Syntax and completeness only: a well-formed email is not proof that mail gets through. Undo is offered only until you add or remove another contact. Removing duplicates clears a generated campaign, so you generate again.

### Check the personal fields

Before the first Generate, the 'Check the personal fields' card lists every {{token}} you use in the greeting, header, message, email subject, email body and thumbnail text. It then checks every prospect. There are three possible messages. One is '{{token}} is empty for N prospects and has no fallback, so it will be left blank.' Another is '{{token}} uses its fallback for N prospects.' The third is 'Every prospect has a value for every field.'

'See each prospect' (first 50) shows the value each token gets, or '(empty)'. With no tokens, it says 'You are not using any {{tokens}}, so every prospect gets the same words.'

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

After prospects start opening links, the 'Who to follow up first' card on Generate & share ranks them by what the pages really recorded. It shows each score with its reasons: 'Sent the form', 'Clicked the button', 'Watched to the end', 'Watched at least 75%', 'Played the video', 'Opened the page' and 'Active in the last day'. Prospects with nothing show 'No activity recorded yet'.

'Mark followed up' moves a prospect to the bottom, and the button reads 'Followed up'. Click it again to undo.

**Why use it:** Spend your follow-up time on the people who showed interest.

**You need:** A generated campaign with some activity.

**Watch out:** Shows facts, not intentions. It lists the top 15 ('Showing 15 of N'). Marks stay with your campaign.

### QR code in the Share window

In a prospect's Share window, the Link tab has Copy link and Open. It also has a Share button, which appears only in browsers with a share sheet, mostly phones and Safari. A 'QR code' of their personal link comes with 'Download PNG' and 'Download SVG', to print or put on a card.

**Why use it:** Hand a prospect their personal video on paper or on screen.

**You need:** A generated campaign.

**Watch out:** A QR code needs a secure (https) link ('A QR code needs a secure (https) link.'). The QR holds only their personal link. Copy link, Copy GIF or Share marks the prospect as Sent.

### Download share pack (.zip)

After generating, 'Download share pack (.zip)' makes one file named <campaign>-share-pack.zip. It holds links.csv (first name, last name, email, company, link, thumbnail and QR file) and emails.txt (every prospect's email, ready to paste). It also holds a QR code per prospect as SVG and PNG. The message afterwards says 'Share pack downloaded: links, emails and a QR code for each prospect.'

**Why use it:** Give an assistant or a mail tool everything for the whole list in one file.

**You need:** A generated campaign.

**Watch out:** Made on your device. Prospects without a secure link get no QR code and the message says how many were skipped. It does not send anything.

### Get notified (browser notifications)

On Generate & share the 'Get notified' card, 'A notification on this device when someone watches or clicks, even with this site closed.', has 'Enable on this device' and 'Disable on this device'. It uses the same push setup as the rest of SmartVideo.

**Why use it:** Hear about a watch or click even when the tab is closed.

**You need:** Sign in and a browser that supports notifications.

**Watch out:** Without sign-in the card says 'Sign in to turn on notifications.' Browser check shows whether this browser supports push. Alerts by email or Slack are set in the Alerts card.

### Needs attention and retries

Some prospects may not finish a generation. This happens with a website that could not be captured while the background is Website, or a lip-sync that failed. A 'Needs attention' card then lists each as 'Name: reason' (first 30).

'Try the failed ones again' runs Generate again. Greetings, website pictures and lip-sync clips that already finished are reused, and only what failed or changed is made again. Uploading your recording also retries: 'The upload did not go through. Trying again (1 of 3)…'.

**Why use it:** Fix a few failures without paying for everything again.

**You need:** A generation with at least one failure.

**Watch out:** You are still asked to confirm before any paid step runs. A sign-in problem or other refusal is not retried. Fix the cause first (for example a better website).

### Draft backup and Restore it

Your draft is also copied to this browser's IndexedDB. If the normal copy is empty (cleared or storage full), the Videos step offers 'We found a draft … backed up in this browser (date). It is kept on this device only, not in your account.' with 'Restore it' and 'Not now'.

**Why use it:** Get your work back after the browser cleared its storage.

**You need:** A draft that was saved before.

**Watch out:** Local to this browser, not synced to your account. An unfinished upload (a temporary blob: link) is not kept. If the draft already has work, 'Restore it' says 'Your draft already has work in it, so the backup was not restored.' 'Not now' deletes the backup.

### Browser check

The Browser check tool in the editor's top bar has four parts. 'Before you record' lists Secure page, Camera and microphone support, Video format, Camera and microphone found, Camera permission, Microphone permission, Space for the recording, Battery and Connection, each marked Ready, Check or Fix first with one sentence on what to do. 'Sound check of your recording' has 'Check the sound' (then 'Check again') and gives 'N out of 100' with Good, Could be better or Needs work, notes, and 'Voice about N dB, background about N dB, N% distorted'. 'Eye contact in your recording' has 'Check eye contact' (then 'Check again'): it looks at 12 frames in your browser and says how often you looked toward the camera, as 'N% toward the camera' with Good, Could be better or Needs work, the stretches where you looked away, and a note that it is an estimate. It says 'Not sure' when your face is not clear in enough frames. 'What this browser can do' lists each feature (recording, media, on-device AI, sharing, notifications, storage, device) as Ready, Needs permission, Not available or Unknown.

**Why use it:** Find out before you record that the camera, microphone, space and browser are fine, and whether the sound is good enough.

**You need:** A recording with sound for the sound check, and a recording showing your face for the eye contact check.

**Watch out:** Nothing is requested, opened or uploaded by these checks. Check the sound says 'There is no sound in this recording to check.' for silent videos. It is a guide only: it does not predict replies. Eye contact is an estimate from a few frames, not a judgment: reading a script naturally looks away briefly. The first check downloads a face model of about 4 MB, which your browser then keeps; no frame leaves your device.

### Transcript search and speech model

In the Captions tool, once captions exist, 'Search the transcript' hides lines that do not match and shows 'N matches' or 'No matches'. Enter plays the first match in the preview. A box with the same name sits above the transcript on each prospect's page.

'Speech model on this device' (under Make captions and under the captions list) lets you choose a model. Accurate is about 80 MB and Fast is about 40 MB. Best accuracy is about 250 MB, or about 590 MB on GPU. It shows whether the model is on this device and has Remove to free the space.

**Why use it:** Find a spot in a long video, and control how much storage the caption model uses.

**You need:** Captions made from your recording.

**Watch out:** Search runs on your device. The first time you press Make captions (and again after Remove) a dialog in the studio asks before the speech model downloads, naming its size and where it comes from (huggingface.co, Whisper, Apache-2.0 licence); Download remembers your yes, and Not now, Escape or clicking outside downloads nothing and says so. The chosen model is remembered in this browser if it allows it ('This browser would not keep the choice for next time.').

### Saved presets for text and graphics

In the editor's Text & graphics tab, 'Saved presets' keeps a set of text, name straps, logos, pictures and stickers. 'Save these as a preset' stores what is on this video (positions, colors, words and how long each shows). 'Add “name” (N)' places fresh copies on a new video, starting where you are. Delete removes a preset.

**Why use it:** Reuse your intro kit on every new video.

**You need:** Text and graphics on a video.

**Watch out:** Up to 20 presets of 12 items each, kept in this browser only. Only https pictures or this site's own pictures are kept, never temporary ones.

### Device presets and Portrait 4:5

On the editor's Export tab, 'Suggested for this device' recommends Light, Balanced or Best quality from what the browser says about itself (memory, processors, data saver). Light means smaller files and 4 frames for Suggest best moments, Balanced the usual settings and 8 frames, Best quality larger files and 12 frames. Choosing one also sets File size (Small file, Standard, High quality). On the Look tab, Shape now also offers Portrait 4:5.

**Why use it:** Match export size and speed to the computer you are on.

**You need:** A recording.

**Watch out:** Nothing is measured by running a test and nothing is sent. Small file and High quality re-encode with FFmpeg in your browser. Your choice is remembered in this browser.

### Suggest best moments and Logo Search

In the Thumbnail designer, next to 'Select preview', 'Suggest best moments' samples frames of your video in your browser. It ranks them by sharpness, lighting and contrast and shows them as moments to click (Cancel stops it).

Under 'Logo Search', type a company site such as acme.com and click 'Find logo' to use that one logo on every prospect's thumbnail. 'Remove the logo' clears it.

**Why use it:** Pick a sharp, well-lit still, and put a logo on without uploading.

**You need:** A recorded video; a website for Find logo.

**Watch out:** It does not detect faces or predict opens. The number of frames follows your device preset. If the video cannot be analysed it says 'This video cannot be analysed here. Pick a moment with the scrubber.' and 'No logo found on that website. Upload one instead.' can appear.

### Profile card looks

With the Profile card background, 'Card look' offers Classic, Midnight, Soft and Brand color. The card shows each contact's name, job title, company, logo or initials and LinkedIn address behind your camera bubble.

**Why use it:** Match the card behind you to your brand.

**You need:** Contacts with names; optional job title, company and LinkedIn URL.

**Watch out:** Changing the look clears the generated campaign: generate again to make new cards.

### What viewers see on a prospect's page

A prospect's page shows your brand row (logo or initial and company or name from Your details), the header and message, the video, the booking button and, while you are available, Talk live. With Calendar embed on, 'Pick a time that suits you' shows your booking page. Chapters and the transcript sit beside the video, with 'Search the transcript'. The footer says 'Video message by <you>'.

A 'What this page records' note says in plain words what is tracked. It tracks whether the page was opened, whether the video was played and how far, and which buttons were clicked. It also says that it can tell the link was made for them.

**Why use it:** Know exactly what your prospects see, including the privacy note.

**You need:** A generated campaign.

**Watch out:** When the viewer's browser or the link asks for no tracking the note says 'Tracking is off for this visit' and nothing is recorded. Pages embedded in a landing page design show only the player.

### Floating controls and script while recording

While recording, 'Float controls' opens a small always-on-top window. It works only in browsers that support it, such as Chrome and Edge. The window shows the time, your sound level, Pause or Resume and Stop, so you can record another window. The button then reads 'Close floating controls'. In the Script panel, 'Float over other windows' does the same for the teleprompter ('Close floating script').

**Why use it:** Run a screen recording from another window without losing the controls or your script.

**You need:** Chrome or Edge (Document Picture-in-Picture).

**Watch out:** Only one floating window can be open per tab, so opening one closes the other. The buttons are hidden where the browser can't do it.

### Research card

On Prospects, choose prospects (or Research all) and press Start. Each detail shows the page it came from. Nothing is used in a script, message, thumbnail or page until you approve or type it. Offers need an end date or a same-day confirmation. You can stop, resume or retry only the failed ones. Nothing is sent or paid for automatically.

### Keep my face in the frame

On the editor's Look tool, after you choose a Shape other than 'Same as recording', 'Keep my face in the frame' finds your face in 12 frames of the recording, in your browser, and moves the crop so your face is in the middle of a tall, square or wide frame instead of the middle of the picture being cut through. It says how many frames your face was found in. 'Find my face again' repeats it, and 'Centre crop instead' goes back to the plain middle crop. The picture is shown whole, scaled up to fill the frame and moved, never past its own edge, so no empty bars appear. Zoom, flip and the other look settings still apply.

**Why use it:** A recording where you sit to one side does not lose your face when you post it as Portrait 4:5, Vertical 9:16 or Square.

**You need:** A recording that shows your face, and a Shape other than 'Same as recording'.

**Watch out:** One position for the whole video, not a moving track: if you walk across the frame it will not follow you. It does nothing when the face is found in too few frames (then the middle crop stays and it says so), when the picture is rotated, or for the 'Same as recording' shape. An intro or outro clip you added is not moved. The first use downloads a face model of about 4 MB, which your browser then keeps; no frame leaves your device.

### Presenter check and presenter help

In the Browser check tool, the card 'How you look on camera' has 'Check my framing, hands and posture' (then 'Check again'), which studies your recording in your browser. The first time, the studio asks before downloading the face model (about 4 MB), the hand and gesture model (about 8 MB) and the posture model (about 6 MB); 'Not now' downloads nothing and stores no consent, and your browser keeps the models afterwards. The result has Face and camera, Hands (a bar with green for hands in view and amber for a hand cut off by the edge; Relaxed, Normal and Strict set how much movement is flagged; each moment you pointed has an 'Add an arrow here' button that puts an arrow on the screen), Posture, and 'Best thumbnail moments' with a 'Use' button for each. 'Follow my face' (with 'Keep my hands in too' and 'Zoom in when I sit far back') makes the crop glide with you; it switches the shape to 9:16 if it was on Same as recording, and the Look tool shows 'Following you' with 'Stop following'. In the recorder, 'Presenter help (optional)' has two switches, 'Tell me when I drift out of the picture' and 'Control the recording with hand gestures', each asking before anything is downloaded; a hold bar fills while you hold a gesture, and the gesture-to-action list can be changed.

**Why use it:** Find out before you send whether your face, hands and posture look good on camera, keep yourself in the frame in a vertical video, pick the best thumbnail, and control a recording without touching the keyboard.

**You need:** A recording that shows you. For the recorder switches, a camera.

**Watch out:** Everything runs in your browser and nothing is uploaded. These are estimates from a sample of frames, not judgments, and the limits are not calibrated on many people. A face turned far from the camera, tilted a lot or half hidden is reported as unknown. The gesture and hand model's licence could not be verified, and the download question says so. It was tested in Chromium on one face; Safari and Firefox were not tested. Gestures are off by default and never act on a single frame: a gesture held before it was allowed must be put down and raised again. A custom business font is not drawn on thumbnails; listed Google Fonts are.

### A page for this prospect

On a researched prospect, Make a page draft builds an editable Video Page with their own video and only what was found about their business plus the pictures you chose. It is saved as a draft: you review and publish it in Video Pages. After you publish, Check if published brings their personal link back onto the prospect.

**Why use it:** Give an important prospect a page that is about their business.

**You need:** A published campaign and research for the prospect.

### Speech coach

Uses the word times from your captions. It lists fillers (um, uh), repeated words and pauses over 1.2 seconds, plus words like "like" or "basically" as 'maybe' that it never cuts for you. Play jumps the preview to a spot, Cut adds the ticked ones to your cut list, and Undo puts the list back. Nothing is uploaded.

**Why use it:** Tighten a recording before it goes to every prospect, without a paid service.

### Captions timing

Under the caption download buttons, 0.5 s earlier and 0.5 s later move every line and the speech coach's saved word times by the same amount. A line never starts before the video does and never gets shorter.

**Why use it:** Fix captions that appear slightly before or after the words are spoken.

### Finishing touches

In Edit, the Audio tab has noise reduction, a clearer voice, even out loud and quiet words, Bass and Treble sliders, fades, and Turn the sound off between two times (seconds on the finished video, after your cuts). The Look tab has sharpen, shadows, highlights, even out exposure, reduce grain, steady and Playback speed (half to double, sound and picture together). Nothing changes until you press Apply, and the first Apply downloads the FFmpeg tool once.

**Why use it:** Tidy a recording's sound and picture, or bleep a slip of the tongue, without leaving the studio or paying for anything.

### Frame stepping, split, reorder and freeze frame

In Edit, the Cut tab. Under the preview, Previous frame and Next frame (or the , and . keys) step one frame at a time, at the clip's own frame rate when it can be read, else 30 fps, and show the frame number and time. Split at playhead cuts the video in two there (up to 12 parts). Each part has Earlier, Later and Delete part; Join all parts undoes it. Freeze frame at playhead holds that picture for 0.5 to 5 seconds (silent). FFmpeg builds the new order when you press Apply edits, and the finished length, fades, muted seconds and captions follow it.

**Why use it:** Move a better take to the front, drop a slip, or hold a frame on an offer or a price, without leaving the studio or paying for anything.

### Thumbnail layouts (30 designs)

In the Thumbnail designer, the 'Layouts' tab lists 30 ready-made designs in groups (Presenter, Website, Proof, Local, Video and more) next to 'Classic design'. Pick one and the picture updates for the prospect shown under 'Preview for'. Type the words a design can show: an offer, a quote you may use, an event line, a call to action, a city, a star rating and up to four services. 'Make thumbnails' then draws each prospect their own picture with their name, company, logo, website picture, a picture of their business you chose on the research card, and a QR code of their own link. The 'Text colour' under Edit Styles applies to a design's plain text when it stays readable on that design. Under 'A pick applies to', choose 'Only the prospect shown' to give one prospect their own design; 'Use the campaign's layout for this prospect' undoes it.

**Why use it:** Give each prospect a thumbnail that looks made for them, in the style that fits your message, without paid image generation.

**You need:** A recorded video. Some designs also need a website picture, a picture of their business, or one of the words above.

**Watch out:** Everything is drawn in your browser from real pictures and the words you typed; nothing is made up. A design that is missing something is not drawn and that prospect gets the classic design: the tab says what is missing, for example 'needs an offer line'. A QR code is made only for secure (https) links. The designs are our own layouts, not copies of any other product.

### Edit on the picture (your own text, shapes and pictures)

In the Thumbnail designer's Layouts tab, 'Your own text, shapes and pictures' lets you add text, shapes and pictures on top of the thumbnail. Turn on 'Edit on the picture' to drag an item into place, drag a corner to resize it and drag the round handle to rotate it; arrow keys nudge it and Delete removes it. The list and the boxes below do the same with numbers (position, size, rotation, colour, text size, weight, alignment, opacity), plus Duplicate, Bring forward, Send back and Delete. Words can use {{firstname}} and {{company}} and are filled in for each prospect. A picture item shows that prospect's own logo, a picture of their business, their website or your presenter.

**Why use it:** Fine-tune any design by hand: add a badge, a second line, a logo in a different place, without a separate design tool.

**You need:** A recorded video. A picture item needs the prospect to have that picture.

**Watch out:** Up to 12 items. The items are the same for every prospect (their words and pictures change); you cannot give one prospect different items. The design's own text and shapes cannot be moved, only what you add on top. A picture item is left out for a prospect who has no such picture, and the list says so. It loads a small editing library only when you turn editing on.

### Campaign size and tiers

On the Prospects step, the Campaign size card shows which tier your list is in: up to 30, 100, 250 or 500 contacts (500 is the most one campaign holds). Under it is a short plan, each line naming where its number comes from: how many websites research reads per run (50 quick, 30 deep, 3 at a time), how many business profiles this browser keeps (up to 500), how many paid voice and lip-sync requests the greetings need (3 lip-syncs at a time), the largest animated thumbnail (1.5 MB), how big your saved draft is and would be, how much free space this site has and what your device reports. When your browser does not say, the card says unknown. If an import has more contacts than fit, the first ones fill the campaign and the rest are held aside (never dropped): Download the ones that did not fit gives them back as a CSV for the next campaign. Held-aside contacts are kept only until you leave the page. What was run: lists up to 300 contacts have been generated in a real browser with stand-in services; 500 is the limit in the code and has not been run end to end.

### Campaign review

After you generate, Campaign review lists every prospect. The marks are for: approved profile (research finished and something from it approved or typed in), script (every detail the greeting, header and message need is known), thumbnail (animated and still made), video fields (a link, the greeting voiced, their own website behind the camera, no failure), page link (only when the campaign uses pages) and message (an email address and a link). A tick is ready, a dash is missing, ! is failed, ~ is overridden. Use the filter to see ready, failed, approved or needs-an-asset prospects, or only those missing one thing. Approve approves one prospect; Approve all ready approves every prospect whose marks are all fine, and only those. Override skips one missing check for one prospect, with a note saying why (a failed check cannot be skipped; retry it). Needs asset flags a prospect that cannot go until a logo, picture or page exists. An approval is kept with the prospect's research, so it is saved in this browser and, when you are signed in, in your account with the same newer-copy-wins rule as the rest of the research (another device that saved first is kept, and you are told). If anything the approval was based on changes (the thumbnail, link, message, approved facts), the prospect shows Changed since approved and must be approved again; Approve all ready does not re-approve it. Download approved links (CSV) and Download approved pack (.zip: the same links as CSV and JSON, plus a README) include only approved prospects, and hold links and picture addresses only. Nothing is sent or published from this card.

### Free local voice

On the Voice step choose Free local voice. Pick a voice and a speed (0.6x to 1.5x). 'Add a line' puts a ready-made sentence into the greeting for the prospect's name, business, location, product, service, offer or call to action; a prospect who has no value for a line does not hear that line (nothing is made up). 'How to say words' takes one respelling per line, such as 'Nguyen = win', for the whole campaign, and a second box for just the prospect being previewed, which wins. 'Change one part of this greeting' speaks the greeting a sentence at a time so you can speak one sentence again and keep the others. Generate voices every prospect on your computer: repeated names are voiced once, greetings made before (same words, voice and speed) are reused, a failed prospect is tried again once, and Stop ends the run. Prospects that still failed hear the fallback greeting; Generate again retries only them.

**Why use it:** Voice every prospect without credits and without sending their names to a speech service.

**You need:** A computer with WebAssembly; about 93 MB for the one-time download.

**Watch out:** English only (other languages need your cloned or stock voice). No voice cloning. Old or low-memory devices can be slow, and the studio says so. Respellings are what you type; they are not guessed.

### Write with a model on this device

In the Script tool, under the script box, open 'Write with a model on this device'. Pick who it is for (their approved research facts are listed, and anything not approved is named as left out), type what you want to say, pick the kind of text and press Write. The first time you need to download the model (SmolLM2 360M Instruct, Apache-2.0 licence): the size is shown first (about 277 MB with WebGPU, about 392 MB without), then a progress bar and a Cancel button while it downloads. It is kept in this browser; 'Delete the model from this device' removes it. Writing runs on your computer, sends your facts and notes nowhere and uses no credits. The draft appears in a box with a note listing every number, price, name, place or claim that is not in your facts. If anything is listed you must tick that you checked it before 'Use this draft' turns on. Nothing is applied or sent until you press Use this draft. On a device without WebGPU, with little memory or without browser storage, the same panel writes from the built-in templates instead and says so (you can choose 'Try the model anyway'). Chapters and the summary are written from your captions, and a chapter time the model makes up is dropped.

### Engagement report

On the Campaigns step, choose a campaign and a range (7, 30 or 90 days, or all time), then Show report. Each prospect shows sessions, unique viewers, plays, pauses, replays, how far they got, thumbnail clicks, button clicks and form leads. The score is the follow-up score (form, button click, finishing, 75% watched, play, view, activity in the last day) and lists why. Type in the filter to narrow by prospect or business, then Export CSV saves exactly the rows shown. A thumbnail comparison and a campaign comparison sit below.

**Why use it:** To see who is engaging, whether pausing or replaying signals interest, and which thumbnail design gets people to press play.

**You need:** A generated campaign whose links have been opened.

**Watch out:** It reads what the page recorded. Unique viewers count a random id kept in the viewer's own browser, only when they allow analytics, so it is an estimate and never a person. Viewers who opt out (Do Not Track, Global Privacy Control, consent off) are not counted. Thumbnail clicks need emails or embeds made after this feature; older links carry no design tag. Form contents are never recorded. The database update for the report must be applied; until then the card says so.

### Recovery after an interruption

While you record, each few seconds of the take is also saved in this browser (IndexedDB, this device only). If the page is refreshed or the browser crashes, the Videos page and the Record step show 'Unfinished recording found' with its length and size: Recover unfinished recording puts it in as your campaign video, Discard deletes it. A finished take that you use or throw away leaves nothing behind. Before recording starts the studio checks how much storage the browser has left; if it is almost full the recording is not started, and if it runs out during a take the take stops and keeps what was recorded. A speech-model download that was cancelled or cut off is listed under 'Speech model on this device' with Start over; making captions again carries on with the files already stored. If rendering your edits fails or is cancelled, your edit settings stay and Retry export repeats it without re-recording; if the browser cannot make MP4, Retry as WebM renders a WebM video.

### Email kit

Tabs: 'Email templates', 'Domain health' and 'Contact data quality'. Templates are Personalized business intro, Sales outreach, Follow-up sequence (4 steps), Video outreach email, Promotional newsletter, Customer reactivation, Lead nurturing sequence (5 steps), Appointment booking and Marketing proposal follow-up. Under 'Brand and sample contact' set business name, logo URL, background colour, footer, sample first name and company, thumbnail URL and your name; the preview updates. Copy the HTML or use 'Download .html' or the mail-merge file.

**Why use it:** Send a personal-looking email around your video without building one by hand.

**You need:** Your brand details and a sample contact.

**Watch out:** Nothing here sends mail from our servers: paste the finished email or the mail-merge file into your own email tool. Multi-step sequences list the delay in days between steps for you to schedule yourself.

### Domain health check

Enter your sending domain on the 'Domain health' tab. It checks SPF, DKIM, DMARC and MX records, the website certificate and the domain registration (RDAP) and lists what to fix.

**Why use it:** Catch setup gaps before sending a campaign.

**You need:** A domain name; you must be signed in.

**Watch out:** It reports readiness from public settings. It cannot say whether mail will reach the inbox or the spam folder. DKIM can only be confirmed for the selectors it tries.

### Contact data quality

Paste email addresses (separated by spaces, commas or new lines) on the 'Contact data quality' tab to see invalid, duplicate or risky entries.

**Why use it:** Clean a list before you send.

**You need:** Pasted email addresses.

**Watch out:** It checks the format and patterns only; it does not confirm that a mailbox exists.

### Free AI (on this device)

The same on-device section as in the Personalizer: drafts, voiceover and captions in your browser, after you agree to a small model download; without it, built-in rules are used.

**Why use it:** Draft email copy and captions without a hosted AI.

**You need:** A device able to run the model, for model-based output.

**Watch out:** Drafts need review. Falls back to built-in rules if the model cannot run.

## How to use it

1. On Videos, click Create Dynamic Video.
2. Record: record or upload your video.
3. AI intro: clone your voice or choose a stock voice, and write the greeting with the variable chips.
4. Page: write the header and message, your details and the booking button.
5. Prospects: add a CSV (LinkedIn URL column optional), Lead Finder leads, or one at a time. The Campaign size card tells you which tier (30, 100, 250, 500) the list is in.
6. Generate & share: generate, then send each prospect their link by email, Gmail or LinkedIn. Then use Campaign review to approve each prospect (or all that are ready) before you send, and download the approved list.
7. Back on Videos, open any dynamic video again and see who watched and clicked.
8. Optional: open the Email kit, pick a template, set your brand under 'Brand and sample contact', then copy the HTML or download the .html or mail-merge file.
9. Optional: run 'Domain health' for your sending domain and clean your list on 'Contact data quality'.

## Inputs

- **Greeting**: The line spoken at the start, e.g. Hi {{firstname}}!
- **Booking link** (optional): Your Cal.com, Calendly or other booking page.
- **Voice sample** (optional): Your own speech used to clone your voice.

## What you get

- A published video page per campaign
- A voiced greeting per contact
- A personal link per contact, and a CSV of links
- Views, plays and clicks per contact
- Branded email HTML, .html download and mail-merge file
- Domain health and contact quality reports

## Example workflows

### Find prospects in Lead Finder, export them as CSV, record one video in Video Outreach, import the CSV, generate the campaign and send each personal link.

## Use cases

### Cold outreach

### Follow-ups after a demo

### Event follow-up

## Limits to know about

- **Paid voice requests**: Each named contact's greeting costs one speech request. Workaround: Repeated names are voiced once; a greeting without {{firstname}} needs no per-contact requests.
- **Browser-only draft**: Switching browsers loses the unfinished draft. Workaround: Generate the campaign; published campaigns show in Campaigns on any device when signed in.
- **Recovery needs browser storage**: The recovery copy uses extra browser storage while you record (about the size of the recording). Workaround: Free browser storage or delete downloaded models if recording will not start or stops early.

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

No. Silence removal, color, background blur, captions (Whisper), picture background removal (BG0), stickers, B-roll and FFmpeg all run in your browser. Only the AI voice and lip-sync use your MuAPI key.

**Can I change my edits after applying them?**

Yes. Edits are always made from your original recording, so you can change, move or remove any text, caption or graphic and click Apply edits again. The new video replaces the old one, and nothing is burned in twice. The background change is done first, before text and graphics, so they stay sharp. It is reused when you only change other things.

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

Yes, in Screen or Screen + Camera. Turn on Settings → Include computer sound. Then, in Chrome's share window, tick 'Share tab audio' (for a tab) or 'Share system audio' (for the whole screen, Windows and ChromeOS). It is mixed with your microphone.

**Does the research card write things that are not true, or send anything?**

No. It only uses details found on the prospect's own pages that you approve or type, and it never sends or generates anything for a fee by itself.

**Does the app publish a prospect’s page for me?**

No. It makes a draft. You review it and publish it in Video Pages, then press Check if published to bring their link back.

**Is my prospect research saved to my account?**

Yes when you are signed in: business profiles (shared by every campaign) and each prospect’s approvals are saved a few seconds after a change. Approvals come back on another device that opens the same campaign. Business profiles are restored only when the studio opens while you are signed in, and only the newest 120 across your whole account, so on a new device some prospects can show “Needs research again” until you read them again. If the same prospect was changed on two devices, the version saved first is kept and the Research card says so. Contact lists and drafts themselves are still saved in this browser.

**How many prospects can I research at once?**

A quick read takes up to 50 new websites in one run (a longer list runs in several rounds, because the browser keeps up to 500 research profiles), a few at a time; a long run has not been timed on a real list yet, you can stop it at any time, and anything that fails can be retried. Deep and Complete profile reads use paid worker time and stay at 30 per run. Campaign review lists the prospects that still need something and downloads them as a CSV.

**Can I use the free voice instead of paying for speech?**

Yes for English. Choose Free local voice on the Voice step. It runs on your computer after a one-time download of about 93 MB; Remove the voice model deletes it again. For other languages or your own cloned voice use the cloud voices.

**How do I make the voice say a name correctly?**

Under the local voice, type the name and how it sounds on one line, for example 'Nguyen = win'. Use the second box for one prospect only. Play the preview to check it; the studio does not guess pronunciations.

**Does 'Write with a model on this device' use credits or send my data anywhere?**

No. After the one-time download from huggingface.co the model runs in your browser. Your facts and notes are not sent anywhere and no paid service is called.

**Can the on-device model make things up?**

Yes, small models do. That is why every draft is checked against the facts you supplied and anything not in them (a number, price, name, place or claim) is listed, and why nothing is used until you accept it. The check is a safety net, not a guarantee: read each draft before you use it.

**How are unique visitors counted?**

By a random id the viewer's browser keeps, only when analytics is allowed. It is not a fingerprint and not personal data. Someone who clears it, uses another device or opts out is not matched, so treat the number as an estimate.

**Does pausing or replaying mean someone is interested?**

The report shows the counts and does not interpret them. The score only uses form, button click, finishing, 75% watched, plays, views and recent activity, with the reasons listed. There are no probabilities.

**Which thumbnail design is better?**

The thumbnail comparison shows clicks and what those sessions did next. It names a leader only when two designs each have at least 10 clicks; otherwise it says there is too little data.

**Does Video Outreach send the emails?**

No. The email kit gives you HTML and a mail-merge file to use in your own email tool; nothing is sent from our servers.

**Does the domain health check tell me if my emails will land in the inbox?**

No. It checks SPF, DKIM, DMARC, MX, the certificate and registration, so it shows readiness, not inbox placement.

**Do I need to sign in for the domain check?**

Yes. The panel asks you to sign in to run it.

## Tips

- Leave a two-second pause at the start of your recording.
- Keep the greeting short.
- The screen stays awake while you record or read the teleprompter, so long takes don't dim.
- The browser's Back and Forward buttons move between Video Outreach steps.
- Use your real voice sample in a quiet room.
- Test the booking link before sharing.

## Related studios

- **Lead Finder**: Finds the contacts to send to Move there when: Before recording, to build your list.
- **Personalizer**: Make a video for each business in four guided steps, with help on every control.
- **Avatar Studio**: Create talking avatars and lip sync videos.
- **Recorder**: Record webcam and screen together, add captions and scenes, export a finished video.
- **Video Pages**: Turn any video into a branded landing page with a CTA, lead form and analytics.
