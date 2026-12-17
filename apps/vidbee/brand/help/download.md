---
title: Download videos and audio
description: Paste a link, pick a format and save the file from SmartVidDownloader.
order: 1
---

# Download videos and audio

## Download one link

1. On **Home**, press **Add URL** (or paste with Ctrl/Cmd + V).
2. Paste the link and press **Fetch**. SmartVidDownloader reads the title, thumbnail and the formats that are available.
3. Choose **Download Video** or **Download Audio**, pick a format, and press **Start Download**.

The item moves through *Pending → Downloading → Processing → Completed* in the queue. Use **Pause** and **Resume** on a running item, or **Cancel** to stop it.

If the format you picked is not offered by the site, SmartVidDownloader falls back to the best one available and tells you which it used.

## Several links at once

Paste one link per line to queue them together. **One-Click Download** skips the format choice and uses your default quality and container from **Settings** (see [Formats and containers](../formats/)).

You can also drop a link, or an audio or video file, on the page. A dropped link starts a download; a dropped media file starts a transcript.

## Playlists

Paste a playlist link and **Fetch** shows the list so you can choose which videos to keep before anything is queued.

## Only part of a video

Open **Advanced Options** before you start and set a **Time range** (for example `00:00` to `05:00`). Leave **End** empty to go to the end of the video. Turn on **Download subtitles if available** to save the site's own subtitles as separate files.

## Get the file

Files live on SmartVid's servers, not on your computer. When an item is **Completed**, press **Open File** and save it from the browser tab that opens.

Files are removed automatically after a few days, so save what you need (see the [FAQ](../faq/)).

## When a download fails

| You see | Try this |
| --- | --- |
| The link needs a sign-in | See [Sites that need a sign-in](../cookies/) |
| Video too long or file too large | Use **Time range**, or a lower quality. See the limits in the [FAQ](../faq/) |
| A site refuses the server | Some sites block cloud servers. Try again later or use another link |
| Direct file links (`.mp4`) | Not accepted. Open the page that contains the video and use that link |

Press **Retry Download** after fixing the cause. **Show details** and **View logs** show the technical message to send to support.
