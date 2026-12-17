---
title: Subscriptions (RSS)
description: Follow channels and feeds so new uploads are queued for download automatically.
order: 4
---

# Subscriptions (RSS)

A subscription watches a channel or feed and adds each new upload to your download queue, so you do not have to paste links by hand. Open **Subscriptions** from the sidebar.

## Add a subscription

1. Press **Add subscription**.
2. Paste a link into **Feed URL**. For YouTube, paste the channel link (see "YouTube channels" below). For anything else, paste the feed address. SmartVidDownloader tries to detect it ("Detected YouTube feed → …").
3. Optional settings:
   - **Keyword filter**: only items whose title contains one of your comma-separated words are kept.
   - **Auto tags**: labels added to everything that comes from this feed.
   - **Custom directory** and **Custom filename template**: where and how files are named, inside your own download folder.
   - **Auto download**: queue new items automatically. Switch it off to only list them.
   - **Download only the latest video**: ignore the backlog and take just the newest upload.
4. Press **Add**.

The list shows each subscription with its status (*Up to date*, *Checking*, *Failed* or *Idle*), the latest video and when it was last checked. Press **Refresh** to check now, **Edit** to change it, **Enable / Disable** to pause it or **Remove** to delete it.

## Latest uploads

Open a subscription to see its recent items and what happened to each one (*Queued, Not queued, Downloading, Completed, Failed*). On any item you can open it in the browser, **Add to download queue** by hand, or **Copy URL**.

## YouTube channels

Paste the channel's link as **Feed URL**. These all work:

- `https://www.youtube.com/@name` (the channel name; the app looks up the channel for you)
- `https://www.youtube.com/channel/UC…` (the channel ID starts with **UC**)
- `https://www.youtube.com/feeds/videos.xml?channel_id=UC…` (the feed address itself)

The feed shown under "Detected YouTube feed" for an `@name` link is replaced by the channel's own feed when you press **Add**. If the lookup fails (for example, YouTube is not answering), the subscription is created but stays empty ("No recent feed items found"); use the `channel/UC…` form then. To find the channel ID, open the channel, press the description at the top, choose **Share channel** and then **Copy channel ID**.

YouTube often asks servers to prove they are not a bot. Because SmartVidDownloader runs on our servers and cannot use your YouTube login (see [Cookies](../cookies/)), a YouTube video can fail to download even when its subscription lists it correctly. Subscriptions to other sites, and direct file links, are not affected. If a YouTube download fails, the message under **Show details** says "Sign in to confirm you're not a bot".

## Channels without a feed (RSSHub)

Many sites, such as X, Bilibili or Instagram accounts, do not publish a feed. [RSSHub](https://docs.rsshub.app/) is a free, open-source project that generates feeds for thousands of sites. Find your site in its documentation, build the feed address, paste it as the **Feed URL**, and SmartVidDownloader will follow it like any other feed.

Some RSSHub routes need a login or are blocked for cloud servers, so a feed that works in your reader can still fail here. If a subscription shows *Failed*, open it to read the message.

## Good to know

- Subscriptions download with the same limits as normal downloads (see the [FAQ](../faq/)), and the queue runs a few downloads at a time.
- Downloads are removed from the server after a few days, so save what you need.
- Duplicate feeds are refused: "This subscription already exists."
