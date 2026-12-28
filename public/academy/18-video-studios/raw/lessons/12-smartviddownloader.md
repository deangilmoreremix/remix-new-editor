# Save Source Videos, Transcribe Them and Turn Them into Notes

> Download videos or audio you have the right to use, get a transcript with speaker labels, and export subtitles, notes or an article.

**Track:** Video Studios  
**Time:** ~40 minutes  
**Prerequisites:** None

## The Problem

You repurpose interviews, podcasts and your own uploads, but they live at links. You retype subtitles, copy text by hand and lose time hunting for the right moment. You need the file, a searchable transcript and subtitles in one place.

## The Concept

- It runs on the SmartVidDownloader server, so files live there and 'Open File' lets you save them from a browser tab.
- Everyone allowed in shares one app (history, settings, cookies), and 'Also delete files' removes files for everyone.
- The flow is Add URL, Fetch, Download Video or Audio, Start Download; if the format is unavailable it uses the best available.
- One-Click Download allows several links; playlists need a preview; Subscribe queues new uploads from a channel.
- Transcripts add speaker labels; 'Adjust speakers' changes labels only, and export gives .txt, .md, .srt or Video + Subs.
- AI skills run on built-in OpenAI, so only use content you have the right to use.

## Do It

### Step 1: Fetch a link you may use

Open SmartVidDownloader from the side menu, click 'Add URL', paste a link to a video you own or are licensed to use and click 'Fetch'. Wait for the video info to load.

* *Example:* A link to your own upload
* *You should see:* The Download dialog lists the available formats.

### Step 2: Choose format and time range

Pick Download Video, open Advanced Options and set a Time range if you only need part of it. Click 'Start Download'.

* *Example:* 00:00 to 05:00
* *You should see:* The item appears in the queue with progress.

### Step 3: Watch the queue and save the file

Follow progress in the queue, using 'Retry Download' or 'Troubleshoot' if it fails. When done click 'Open File' and save from the browser tab, since files live on the server.

* *Example:* Open File, then save
* *You should see:* A playable file is on your computer.

### Step 4: Transcribe the download

Open the finished item and click 'Transcribe'. Wait through the steps: Preparing audio, Detecting speech and Identifying speakers. Then read the text next to the video.

* *Example:* Transcribe the interview you just saved
* *You should see:* A searchable transcript appears with speaker labels.

### Step 5: Fix speaker labels and wrong words

If voices are mixed up, click 'Adjust speakers', pick the real number and press 'Update speakers'. Then hover a line and click 'Edit' to correct wrong words.

* *Example:* Adjust speakers: 2 speakers
* *You should see:* The Speakers list shows the right people and the fixed words read correctly.

### Step 6: Export subtitles

Click 'Export', choose the Subtitles style in .srt or Video + Subs with Hard captions, and check the Export Preview before saving.

* *Example:* Subtitles, .srt
* *You should see:* A subtitle file or captioned video downloads.

### Step 7: Turn it into an article

In the transcript sidebar run 'Overview', then 'Rewrite as an article', and use 'Export as Markdown'. Transcript text goes to OpenAI when you run an AI skill.

* *Example:* Rewrite as an article
* *You should see:* A Markdown article exported from the transcript.

## Launch It

- Offer transcript and notes for podcasters: cleaned transcript, SRT subtitles and a summary per episode.
- Deliver captioned versions of a client's long videos, soft for platforms and hard for social.
- Build research packs: licensed source footage, searchable transcripts and FAQ or mind map summaries.
- Work only with content you own or are licensed to use.

## Exercises

- Easy: download one short video you may use and save it with 'Open File'. Success: a playable file on your computer.
- Medium: transcribe it, fix two words and one speaker label, and export an .srt. Success: the subtitles play correctly with the video.
- Hard: turn a 10 minute talk into an .srt, a Markdown article and an FAQ. Success: three files with the article checked against the transcript.

---

## Reference

## What it is

SmartVidDownloader (side menu, Utilities group; addresses #/media-hub and #/smartviddownloader) opens a full download and transcript app inside the page. It is built on the open-source VidBee app, but its screens say SmartVidDownloader.

Paste one or more links to download video, audio or subtitles. It works with YouTube, TikTok, Instagram, X, Vimeo, Twitch, SoundCloud and many other sites, and it uses yt-dlp. You pick the format and quality. You can download whole playlists. You can also follow channels or RSS feeds, so new uploads are downloaded for you.

Every download can be turned into a transcript with speaker labels. You can search, edit and translate the transcript. You can export it as text, Markdown, SRT subtitles or a video with captions.

The built-in AI is OpenAI, provided by SmartVid, so there is nothing to set up. You can run AI skills on a transcript, such as overview, bullet points, FAQ, mind map, translate and article. You can also chat with an agent that can download, convert, clip and transcribe for you.

The app's sidebar has Home (downloads and history), Chat, Subscribe (subscriptions), Tools, Preferences (Settings) and About.

Important: SmartVidDownloader runs on the SmartVidDownloader server, not on your computer. Downloads, transcripts and speech models are stored on that server. Open File opens a file in a new browser tab, and exports arrive as browser downloads. Everyone who is allowed in shares one SmartVidDownloader, with the same download history, subscriptions and settings. You must be signed in, and your account must be on the allowlist.

**Best for:** Creators and teams who need to save source videos or audio from the web, keep up with channels, and get searchable transcripts, subtitles or AI summaries of what they downloaded.

## When to use it

- You have a video link and want the video or just the audio as a file.
- You want a whole playlist or channel, or only part of it.
- You want new uploads from a channel or RSS feed downloaded automatically.
- You want a transcript with who said what, or SRT subtitles for a video.
- You want an AI summary, FAQ, mind map or translation of a video's transcript.
- You want to burn captions into a downloaded video.

## Key features

- Download by link: one or many URLs, video or audio
- Format and quality choice, frame rate, time range, subtitles and save folder
- One-Click Download with preset quality (Best ≤4K to Worst ≤360p) and container
- Download Playlist with preview and a selected range
- Download queue with pause, resume, retry, logs and Troubleshoot
- Download history with filters, Select, Remove Selected and Open File
- Cookies file for videos that need a signed-in account
- Subscriptions to channels and RSS feeds with auto download and keyword filters
- Transcripts made by speech models on the server, also for uploaded audio or video files
- Speaker labels with Adjust speakers
- Search, edit and translate a transcript; bilingual view; built-in player
- Export as .txt, .md or .srt, or a video with soft or burned-in subtitles
- AI skills: Overview, Bullet Points, Generate FAQ, Create a mindmap, Translate, Rewrite as an article and more; custom skills
- Built-in AI powered by OpenAI, with no API key or setup
- Chat with an agent that can download, convert, clip and transcribe, with your approval
- Settings for theme, language, downloads, metadata, transcription models, proxy and MCP
- Supported Sites list
- Transcript sidebar tabs: Transcript, skill tabs, All skills menu, New chat and a History panel with Rename and Delete.
- Speakers and Info tabs show who spoke and the details of the video, file and transcript.
- Built-in player playlist with drag to reorder, Move up, Move down and Remove.
- Troubleshoot button on a download row starts an AI diagnosis of that task.

## Modes

- **Video download**: Saves the video in the chosen format and quality. Use it for: Source footage for editing.
- **Audio download**: Saves only the sound, in the chosen audio format. Use it for: Podcasts, music or voice tracks.
- **Playlist download**: Downloads all or a selected range of a playlist or channel. Use it for: A whole series at once.
- **Subscription**: Checks a channel or feed and queues new uploads, automatically if Auto download is on. Use it for: Keeping up with a channel.
- **Transcript**: Turns speech into text with speaker labels on the server. Use it for: Searching, subtitles and AI.
- **AI skill**: Runs a saved prompt (summary, FAQ, mind map, translation…) on a transcript. Use it for: Notes and repurposed content.
- **Agent chat**: An AI agent that can create downloads, conversions, clips and transcripts for you, asking permission when needed. Use it for: Doing several steps by asking in plain words.

## Every feature, one by one

### Opening SmartVidDownloader

Click SmartVidDownloader in the side menu. The page shows 'Starting SmartVidDownloader…' while it checks your sign-in and opens a session, then the app appears inside the page. If you are not signed in it shows 'Sign in to use SmartVidDownloader.' If your account is not on the allowlist it shows 'SmartVidDownloader is not enabled for your account. Ask an admin to give you access.'. Other failures show 'SmartVidDownloader unavailable (<code>)'.

**Why use it:** Everything else in SmartVidDownloader happens inside this embedded app.

**You need:** A signed-in account that an admin has added to the allowlist.

**Watch out:** The session lasts 8 hours. After that, or if you open the app's address directly, it shows 'Open SmartVidDownloader from the app to start a session.': open SmartVidDownloader from the side menu again. 'SmartVidDownloader service is not running.' means the download service on the server is down; ask an admin.

### Download by link

On Home click 'Add URL' (or press Ctrl + V) and paste a link into 'Paste URLs here, one per line'. Click 'Fetch' to read the video's details ('Fetching video info...'), choose 'Download Video' or 'Download Audio', then 'Start Download'. You can also drop a link onto the page ('Drop to download').

**Why use it:** Save a video or its audio from the web as a file you can use.

**You need:** A video link from a supported site.

**Watch out:** Several links at once need One-Click Download turned on ('Turn on One-Click Download to add multiple links at once'). Some videos need a signed-in session; see Cookies. Files are saved on the server.

### Formats and quality

After Fetch, the Download dialog ('Choose a format and save location') lists the available formats: 'Select Video Format' or 'Select Audio Format', with quality, size, codec and 'Frame Rate'. 'Advanced Options' adds a Time range (Start and End, for example 00:00 to 10:00; empty means the whole video), 'Download subtitles if available' and the save folder ('Use automatic folder' or a custom one).

**Why use it:** Get the exact resolution, file type or part of the video you need.

**You need:** A fetched link.

**Watch out:** Only formats the site offers are listed. If the chosen one cannot be delivered, the app falls back to the best available ('Selected format unavailable').

### One-Click Download

Turn on One-Click Download (in the Download dialog or Settings) to download straight away with your defaults, without the format step ('Download Now'). In Settings pick the 'Default download type', 'Preferred quality' (Auto, Best (≤4K), Good (≤1080p), Normal (≤720p), Bad (≤480p), Worst (≤360p)) and 'Container' (Auto (MP4/MKV), MP4, MKV, WebM, Original (yt-dlp default)).

**Why use it:** Faster when you download often, and needed to paste several links at once.

**You need:** One or more links.

**Watch out:** Quality is an upper limit; you get the best the site offers up to it.

### Download Playlist

In the Download dialog, open 'More ways to add' and choose the playlist option. Paste a playlist or channel link and preview its videos ('Found N videos in playlist'). Tick the ones you want, or set a Range (Start and End). Then click 'Download Selected'. The playlist then shows as one group in the queue ('N / M completed').

**Why use it:** Download all or part of a playlist or channel in one go.

**You need:** A playlist or channel link.

**Watch out:** You must preview first ('Preview the playlist before downloading.'). Large playlists take time and server space.

### Download queue

Home lists every download with its progress, speed and status, with filters such as All, Active and Completed. Each item can Pause, Resume, Cancel or 'Retry Download'. 'Show details' gives the file details and 'View logs' the live and saved logs, including the yt-dlp command. 'Troubleshoot' opens the agent to explain a failed download.

**Why use it:** Watch and control what is downloading, and find out why something failed.

**You need:** At least one download.

**Watch out:** How many run at once is set by 'Maximum number of active downloads' in Settings.

### Download history

Finished, failed and cancelled downloads stay in the list. Click 'Select' to pick items, then 'Remove Selected'; the confirmation says files stay on disk unless you tick 'Also delete files'. Right-click or 'More actions' gives 'Open File' (opens in a new browser tab), 'Copy URL', 'Add to playlist' (the built-in player's playlist) and transcript actions. Filter by 'Creation source' (manual, subscription or AI-created).

**Why use it:** Find, reopen and tidy what you downloaded.

**You need:** Past downloads.

**Watch out:** The history is shared by everyone who uses SmartVidDownloader. 'Also delete files' and 'Delete File' remove the file from the server permanently, for everyone.

### Cookies for sign-in-only videos

Some videos (private, age-restricted or members-only) need a signed-in session. The app then says 'This download needs a signed-in session. Set up cookies, then retry.' Open Settings → Cookies ('Set up cookies'), export a cookies.txt file from your browser (for example with the Get cookies.txt LOCALLY extension) and click 'Choose cookies file'. The app checks it and shows its status.

**Why use it:** Raises the success rate for videos that need an account.

**You need:** A Netscape cookies.txt export from a browser where you are signed in.

**Watch out:** Because SmartVidDownloader runs on a server, it cannot read cookies from the browser on your computer; use a cookies file. The file is shared with everyone using the app, and cookies expire, so redo it when downloads start failing. Only use accounts you are allowed to use.

### Subscriptions

Click 'Subscribe' in the app's sidebar, then 'Add subscription'. Paste a channel or feed link into 'Feed URL', and the app detects the feed ('Detected … feed').

The optional settings are 'Keyword filter (comma separated)', 'Auto tags', 'Custom directory', 'Custom filename template', 'Auto download' and 'Download only the latest video'. Download type, preferred quality and container can be set per subscription.

Each subscription shows its latest uploads with 'Add to download queue'. It also shows its status and 'Last checked'. 'Refresh' checks now.

**Why use it:** New videos from channels you follow are downloaded without you pasting links.

**You need:** A channel, website or RSS feed link.

**Watch out:** For sites without a feed, the app suggests making one with RSSHub. Subscriptions are shared by everyone using the app and fill the server's storage.

### Transcripts

Open a download and click 'Transcribe', or turn on 'Transcribe after download' in Settings so every finished download gets one. To transcribe your own file click 'Add audio or video' or drop a file ('Drop to transcribe'). While it runs you see steps such as 'Preparing audio', 'Detecting speech' and 'Identifying speakers'. If the video has captions you can switch between 'Video captions' and 'AI transcript'. 'Change model' re-transcribes with a better model.

**Why use it:** Get searchable text of everything said in a video.

**You need:** A download or an audio or video file with speech.

**Watch out:** Transcription runs on the SmartVidDownloader server, which first downloads the speech model ('Preparing transcript models…'). Files with no audio cannot be transcribed ('This file has no audio track…'). 'Maximum number of active transcripts' limits how many run at once.

### Speaker labels

Transcripts mark who is speaking. The 'Speakers (N)' list shows each speaker's share of talking time; click one to jump to them. If voices are mixed up use 'Adjust speakers', choose Auto (detect), 1 speaker or a number of speakers, and click 'Update speakers'; the words stay the same and only the labels change. You can also rename or change the speaker of a line while editing.

**Why use it:** See who said what in interviews, podcasts and meetings.

**You need:** A finished transcript.

**Watch out:** Labels are automatic and can be wrong when voices are similar or overlap.

### Read, search and edit a transcript

The transcript page plays the video next to the text and highlights the line being spoken. Use 'Search transcript' to find words and jump to them. Hover a line to 'Edit', 'Insert before', 'Insert after' or 'Delete' it, or 'Add line'. 'Bilingual transcript' shows a second subtitle track, and 'Translate in a new chat…' asks the AI to translate. 'Copy transcript' copies all the text. The player has play speed, back and forward 15 seconds, subtitles on or off and full screen.

**Why use it:** Fix mistakes and find the moments you need.

**You need:** A transcript.

**Watch out:** Deleting captions is permanent ('This permanently removes N captions from the transcript.'). Translation uses the built-in AI.

### Export

On a transcript, click 'Export'. Pick a Style: Transcript, Subtitles, Segments, Whisper or Video + Subs. Pick a Format: .txt, .md or .srt. Then choose Options such as Grouping (None, Words, Sentences) and 'Show Timestamp'.

The Export Preview shows the result. You can copy it or save it. Video + Subs makes a video with captions. Soft adds a subtitle track that viewers can turn off. Hard burns the captions into the picture, which re-encodes the video.

**Why use it:** Get subtitles for editing or posting, a text file, or a captioned video.

**You need:** A transcript; the source video for Video + Subs.

**Watch out:** Video + Subs needs the original video ('The source video is missing…') and is not available for audio-only files. Saved files arrive as a browser download.

### AI skills

In the transcript sidebar, run a skill on the transcript. The skills are Overview, Bullet Points, Improve Grammar & Punctuation, Generate FAQ, Extract Statistics, Paraphrase Content, Create a mindmap, Translate, Rewrite as an article, Video FAQ and Troubleshoot a task. 'All skills' lists them.

Results can be copied, run again, or saved with 'Export as PDF' or 'Export as Markdown'.

In Settings → Skills, you can search skills and use 'Add skill', 'Upload a skill', 'Import skill from GitHub' and 'Create custom copy'. You can also choose 'Show in transcript sidebar' or 'Auto-run'.

**Why use it:** Turn a long video into notes, FAQs, a mind map, an article or another language.

**You need:** A finished transcript.

**Watch out:** Skills run on SmartVid's OpenAI access. Uploaded skills must be a SKILL.md or ZIP up to 10 MB.

### Built-in AI (OpenAI)

AI skills, Chat and the agent run on OpenAI through SmartVid's own account (GPT-6.1 Sol by default). There is no Providers page and nothing to set up: the model shows at the bottom of Chat.

**Why use it:** Use AI on your downloads and transcripts without signing up for an AI service or pasting a key.

**You need:** None.

**Watch out:** Transcript text and chat messages are sent to OpenAI when you run an AI action. If the AI service fails, the card says so and offers Try again.

### Chat and agent

Click 'Chat' in the app's sidebar and type in 'Ask anything…'. You can also start from a suggestion: Download a video, Extract audio, Compress a video, Convert a format, Transcribe a download or Create a subscription. On a transcript, ask follow-ups in 'Ask a follow-up about this video…'.

The agent can create downloads and conversions, read and search transcripts, capture frames, make clips and write articles. When it needs permission, it asks with Allow, Allow and remember or Deny. 'Attach images' adds up to 10 PNG, JPEG or WebP images. 'Stop agent' stops a run. Past chats are under History.

**Why use it:** Describe what you want in plain words instead of finding each setting.

**You need:** None; the built-in AI supports the agent's tools.

**Watch out:** 'Agent permissions' in Settings sets Full access, Manual approval or Automatic review; Manual approval is the safest on a shared server.

### Settings

Open Preferences, which is the gear in the app's sidebar. It has these sections.

General has Theme (Light, Dark or System; also a switch in the title bar), Language, 'Maximum number of active downloads', 'Download notifications' and One-Click Download defaults. Metadata has 'Embed chapters', 'Embed metadata', 'Embed subtitles', 'Embed thumbnail', 'Filename style' and subtitle languages. Cookies is its own section. Skills is described under AI skills.

Transcription has speech models and 'Transcribe after download'. Advanced has Proxy, 'Use configuration file' (for yt-dlp) and 'Enable MCP access' for outside AI agents.

**Why use it:** Set how files are named and tagged, and how downloads and transcripts behave.

**You need:** None.

**Watch out:** Settings are shared by everyone using SmartVidDownloader; a change affects all users. The Account tab and VidBee Cloud options come from the original desktop app; cloud sign-in is not part of SmartVidDownloader.

### Supported Sites

Open Supported Sites (linked from the Download dialog) to see the main platforms: YouTube, YouTube Music, TikTok, Instagram, Facebook, X (Twitter), Vimeo, Twitch, Kick, Reddit, Dailymotion, LinkedIn, Pinterest, Tumblr, SoundCloud, Bandcamp, Mixcloud and Niconico. 'Open full supported sites list' shows yt-dlp's complete list.

**Why use it:** Check whether a site is likely to work before you paste a link.

**You need:** None.

**Watch out:** Sites change often; a listed site can still fail for a given video, and some need cookies.

### Transcript sidebar tabs and chat history

Beside the video, the transcript sidebar has a tab strip. 'Transcript' comes first. Then come one tab for each AI skill you have set to show there, and any chat tabs you opened. 'All skills' lists every skill, and picking one opens or runs it.

The 'History' button opens a panel titled History ('Agent conversations from every video'), grouped by Today and Yesterday. Each conversation has Rename ('Choose a short title for this chat tab.') and Delete ('Delete this conversation?'). The video and transcript stay. 'New chat' starts a fresh one.

Tabs show if they are running, completed or failed. 'Close tab' hides a chat tab without deleting it.

**Why use it:** Keep your summaries and questions about a video organized and come back to them later.

**You need:** A transcript.

**Watch out:** Skill results need the built-in AI. Deleting a conversation removes only the chat, not the video or transcript.

### Speakers and Info tabs

Under the transcript there are two tabs. 'Speakers (N)' shows talking-time shares and a clickable timeline of who speaks when. 'Info' groups details into three sections.

Media has platform, channel, duration, views, tags, source URL with 'Open source URL', and description. File has quality, format, codecs, size, frame rate, file name, size and folder. Transcript has source, model, language, speakers, segments and when it was 'Transcribed'. Info also shows the cookie source used for the download when known.

**Why use it:** Check where a video came from and how its transcript was made.

**You need:** A transcript or a download with details.

**Watch out:** Only the details that exist for that item are listed; 'No details available yet.' appears when there are none. The Speakers tab is hidden when no speakers were found.

### Built-in player playlist

The video player at the bottom of the transcript page has a playlist button ('Open playlist') that shows 'Playlist' with the item count. Items are added from a download's right-click menu ('Add to playlist') or by playing a download. Drag items to reorder, or use the item menu ('Playlist item actions') for 'Move up', 'Move down' and 'Remove from playlist'. An empty list says 'Your playlist is empty'.

**Why use it:** Play several downloads or videos one after another.

**You need:** Downloads to add.

**Watch out:** Playlist items must be downloads in the library; the playlist is for playback only.

### Troubleshoot a download

A download's row has a 'Troubleshoot' button. It opens a chat where the agent inspects that task's status, error details and logs, explains the likely cause and recommends next steps before taking any action. A completed download that ended on a lower quality than the one you picked also shows a notice titled 'Selected format unavailable' explaining that the best available format was used.

**Why use it:** Get a plain-language explanation when a download fails or is not what you expected.

**You need:** A download in the list.

**Watch out:** Uses the built-in AI. If it cannot start you see 'Could not start troubleshooting. Please try again.'

## How to use it

1. Sign in and open SmartVidDownloader from the side menu.
2. Click 'Add URL' and paste one link (or turn on One-Click Download for several).
3. Click 'Fetch', pick video or audio and a format, then 'Start Download'.
4. Follow progress in the queue; use Retry Download or Troubleshoot if it fails.
5. Open the finished item and click 'Transcribe'.
6. Search or edit the transcript, then 'Export' what you need.
7. Optionally run an AI skill on a transcript or ask in Chat.

## Inputs

- **Link**: A video, playlist or channel address from a supported site.
- **Feed URL**: A channel, website or RSS feed link for a subscription.
- **Audio or video file** (optional): Your own file to transcribe ('Add audio or video' or drop it).
- **Cookies file** (optional): A Netscape cookies.txt export from a browser where you are signed in.

## What you get

- Video and audio files (stored on the server; open in a browser tab)
- Subtitle files
- Transcripts with speaker labels
- Exported .txt, .md and .srt files
- Videos with soft or burned-in subtitles
- AI skill results, exportable as PDF or Markdown
- Chat conversations and files the agent creates

## Example workflows

### Subtitles for a downloaded interview

1. Add URL and download the video.
2. Click 'Transcribe' and wait.
3. Fix speaker labels with 'Adjust speakers'.
4. Export as Subtitles in .srt, or as Video + Subs with Hard captions.

### Follow a channel

1. Click 'Subscribe', then 'Add subscription'.
2. Paste the channel link, tick 'Auto download' and 'Download only the latest video'.
3. Save; new uploads are queued automatically.

### Turn a talk into an article

1. Download and transcribe the talk.
2. Open the transcript sidebar (AI is already set up).
3. Run 'Rewrite as an article' and 'Export as Markdown'.

## Use cases

### Source footage for editing

Download clips to edit in the Timeline Editor.

1. Download the video.
2. Open File and save it.
3. Upload it to the Timeline Editor.

**Result:** A video file ready to edit.

### Podcast notes

Get a transcript and summary of an episode.

1. Download the audio.
2. Transcribe it.
3. Run Overview or Bullet Points.

**Result:** Searchable transcript and notes.

### Translate a video

Read a foreign-language video in your language.

1. Transcribe the video.
2. Use 'Translate in a new chat…'.
3. Turn on 'Bilingual transcript'.

**Result:** Original and translated subtitles side by side.

## Limits to know about

- **Shared instance**: Other users see your downloads and can change settings or AI keys. Workaround: Agree with your team on settings and keys; do not add personal keys or cookies you do not want shared.
- **Server storage**: Files are not on your computer until you save them. Workaround: Use 'Open File' and save it from the browser tab, or export.
- **Permanent delete**: 'Also delete files' and 'Delete File' remove files for everyone, with no recycle bin. Workaround: Use Remove without 'Also delete files' to only hide an item from the list.
- **No VidBee Cloud**: Cloud sign-in, credits and paid cloud transcription in the embedded app do not apply. Workaround: Transcription runs on the server and AI uses SmartVid's built-in OpenAI access.
- **Cookies file only**: 'Use Chrome'/'Read from browser' options cannot reach your own browser. Workaround: Export a cookies.txt and choose it in Settings → Cookies.

## Troubleshooting

- **Fetch says 'Failed to fetch video information'** Why: The link is wrong, the site is not supported, or the video needs a signed-in session. Fix: Check the link, see Supported Sites, or add a cookies file.
- **I picked a quality but got a lower one** Why: The site did not deliver that format, so the app used the best available. Fix: Try another format, or refresh your cookies file.
- **I cannot find the downloaded file on my computer** Why: Files are saved on the SmartVidDownloader server. Fix: Click 'Open File' and save it from the browser tab.
- **Export 'Video + Subs' is not available** Why: The source video is missing or the file is audio only. Fix: Download the video again, or export a text or .srt file.

## FAQ

**Why does the app inside the page say VidBee?**

SmartVidDownloader is built on the open-source VidBee app, and its own screens still show that name. It is the same tool.

**Where are my downloads saved?**

On the SmartVidDownloader server. Click 'Open File' to open one in a new browser tab and save it from there.

**Can other people see my downloads?**

Yes. Everyone allowed into SmartVidDownloader shares one app, with the same history, subscriptions, settings and AI keys.

**Why can't I open SmartVidDownloader?**

You must be signed in and an admin must add your account to the allowlist.

**Does transcription cost anything?**

Transcription uses speech models on the server. AI skills and Chat run on SmartVid's OpenAI account; you don't need your own key.

**Can I download several videos at once?**

Yes: turn on One-Click Download and paste one link per line, or use Download Playlist.

## Tips

- Fetch first to see which formats a video really has.
- Use a Time range to save only the part you need.
- Turn on 'Download only the latest video' when subscribing to big channels.
- Use Manual approval for the agent on a shared server.
- Save important files from the browser; the server is shared.
- Only download content you have the right to use.
- Remove items without deleting files unless everyone agrees the file is no longer needed.
- Keep cookies files limited to accounts your team may share.
- Check speaker labels before exporting subtitles.

## Related studios

- **Video Tools**: Upscales, translates and transforms videos with AI. Move there when: When a downloaded video needs AI changes.
- **Timeline Editor**: Edits the clips you download here into a finished video. Move there when: After downloading source footage.
- **Library**: Keeps media for use across the app. Move there when: When you want a downloaded file in your library.
- **Video Studio**: Generates new video with AI. Move there when: When there is nothing to download and you need new footage.
- **Edit Studio**: Edits still images. Move there when: To edit a frame or thumbnail.
- **Recorder**: Records your screen or camera. Move there when: When you need your own recording.
