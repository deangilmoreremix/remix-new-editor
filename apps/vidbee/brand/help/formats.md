---
title: Formats and containers
description: Quality presets, MP4, MKV and WebM, and audio formats explained.
order: 5
---

# Formats and containers

A video file has two parts: the **codec** (how the picture and sound are compressed) and the **container** (the file type that holds them, such as MP4). SmartVidDownloader lets you choose both through simple presets.

## Quality presets

Used by **One-Click Download**, subscriptions and the default choice in the download dialog (change them in **Settings**).

| Preset | Resolution |
| --- | --- |
| Best | up to 4K |
| Good | up to 1080p |
| Normal | up to 720p |
| Bad | up to 480p |
| Worst | up to 360p |
| Auto | SmartVidDownloader picks the best quality for the link |

Audio presets work the same way: **Best** (up to 320 kbps), **Good** (256), **Normal** (192), **Low** (128) and **Lowest available**.

A higher preset only helps when the site has that quality. If your pick is not available, SmartVidDownloader falls back to the best one that is and shows what it used.

## Containers

| Container | Use it when |
| --- | --- |
| **Auto (MP4/MKV)** | You want a file that plays almost everywhere. Prefers MP4, falls back to MKV when the codecs do not fit in MP4. |
| **MP4** | Phones, editors and social uploads. |
| **MKV** | The site's codecs do not fit MP4, or you want every audio and subtitle track. |
| **WebM** | Web pages and open-source players. |
| **Original** | Keep whatever the download tool produced, with no conversion. |

## Audio only

Choose **Download Audio** to save just the sound. Pick a format from the list the link offers. If you need a different type afterwards (for example WAV), use the **Extract audio** tool in [Video and audio tools](../tools/).

## Bigger files

Higher resolutions are much larger. The per-file and per-account size limits in the [FAQ](../faq/) still apply, so for long videos pick a lower preset or use a **Time range**.
