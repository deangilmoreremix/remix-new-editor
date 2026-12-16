# Publish a Video to Social Accounts with an AI Thumbnail

> Use the Publish to Social window to add a video, create a thumbnail, write the copy and post to YouTube, TikTok, Instagram or Facebook.

**Track:** AI Agents & Automation  
**Time:** ~20 minutes  
**Prerequisites:** None

## The Problem

You finished a client's video and must upload it, make a thumbnail and write captions on each platform, and you expect this page to schedule posts for next week. You need to know what it really does so you do not promise a calendar that does not exist.

## The Concept

- Smart Video Scheduler (#/smart-video-scheduler) has Calendar, Publish and Analytics tabs; Calendar and Analytics are placeholders with no data.
- Publish to Social opens a window with Media, Thumbnail, Copy, Platform and Preview steps.
- Posts go out immediately; there is no date or time picker, so do not promise scheduled posts.
- You need a public video link, a connected account and your muapi API key; connect accounts on the Platform step.
- Thumbnail creates an AI thumbnail (required on Instagram), and Copy has an Enhance button.

## Do It

### Step 1: Open the scheduler and the Publish tab

Open #/smart-video-scheduler. The Calendar tab loads first and Analytics sits beside it; both are placeholders with no data, so do not plan around them.

* *You should see:* The Calendar tab says a calendar of your posts is not available yet.

### Step 2: Open the Publish to Social window

Click the Publish tab, then Publish to Social. The window walks you through Media, Thumbnail, Copy, Platform and Preview.

* *You should see:* The tab shows 'Publish a video' and the Publish to Social window opens.

### Step 3: Add the media link

On the Media step paste the public link to your finished video and confirm it plays. You also need a connected account and your muapi API key.

* *Example:* Public link to your MP4
* *You should see:* The Media step shows the link you pasted.

### Step 4: Create an AI thumbnail

On the Thumbnail step describe the image you want. Instagram requires a thumbnail, and on YouTube it is applied after the upload.

* *Example:* Bold title text, product on the left, bright background
* *You should see:* A thumbnail is generated that you would actually use.

### Step 5: Write and enhance the copy

On the Copy step write the title, description and caption, then click Enhance. Read the suggestion and edit it yourself before accepting.

* *You should see:* Your final caption includes your own edits.

### Step 6: Connect an account and publish

On the Platform step use Connect YouTube, TikTok, Instagram or Facebook and check the account shows as connected. Review Preview, then publish; there is no date or time picker, so it posts now.

* *You should see:* The post goes live immediately on the chosen account.

### Step 7: Verify the live post

Open the platform and confirm the post, caption and thumbnail are live. Note what you did so you can repeat it for the next client.

* *You should see:* The post is visible with its thumbnail on the platform.

## Launch It

- Use it as the last step of a content service: video, thumbnail and caption, published to the client's account with permission.
- Be honest about timing: posts publish when you click, so agree a time and publish at that time.
- Publish only to accounts you are authorized to use, with a checklist: link plays, thumbnail, caption reviewed, right account.

## Exercises

- Easy: Walk to the Preview step without publishing. Success: you name all five steps and which needs a connected account.
- Medium: Create a thumbnail and enhanced caption, then edit the caption yourself. Success: you have a thumbnail you would use and your own caption edits.
- Hard: Publish one real video to your own account. Success: the post is live with its thumbnail and you document the client handoff steps.

---

## Reference

## What it is

Smart Video Scheduler (#/smart-video-scheduler, also opened by #/brightbean) is where you schedule social posts and manage them. It has three tabs.

Calendar opens by default. It has four views: Month, Week, Day and Queue (a list by day). Use Today and the arrows to move around. Filter by platform, account or status, and search by title, caption or file name.

Times are shown in a time zone you can change (your own by default). Every time is also shown in UTC in the details.

Each item is one destination. A post to YouTube and Instagram is two items that succeed or fail separately. Click an item to see its preview, the other destinations of the same post, and the actions that apply.

Drag a scheduled post to another day (or hour, in Week and Day views) to reschedule it. The new time keeps the time of day and is saved on the server straight away.

Edit changes the title, caption or visibility. Reschedule picks an exact date and time. Publish now sends it on the next minute's run. Copy to draft makes an editable copy that is not sent until you schedule it. Cancel stops a pending post.

A post that is being published, or is already published, cannot be changed. A failed post shows the reason in plain words. You can retry it only when the platform clearly refused it for a temporary reason: throttled, unavailable or low MuAPI balance.

If a post stopped while publishing and nobody can tell whether it went out, it is marked Outcome unknown and is never re-sent automatically. Check the platform, then mark it published (optionally with its link) or not published, which turns it into a draft.

If scheduling permission was turned off, affected posts show Authorization required until you reconnect. A banner appears when an administrator has paused scheduled publishing.

Schedule has a 'Schedule a post' button that opens the same Publish to Social window the studios use. That window is attached to this calendar: it has a 'View scheduled posts' link next to the When options, and after you schedule a post it offers 'View in calendar'. Analytics shows counts of scheduled, published, failed and total posts, with a count per platform. It does not show views or engagement.

Scheduling needs you to be signed in with SmartVideo AI access, a Muapi key added in Settings, and a connected YouTube, TikTok, Instagram or Facebook account.

**Best for:** Planning posts ahead for YouTube, TikTok and Instagram and checking whether they went out.

## When to use it

- You want a post to go out later instead of now.
- You want to see, move or edit what is scheduled.
- You want to check what was published or failed, and why.
- You want to cancel or copy a post that has not started publishing.

## Key features

- Month, Week, Day and Queue views with Today and date navigation.
- Filters by platform, account and status, plus search by title, caption or file name.
- Drag a post to a new day or hour; the change is saved on the server.
- Edit, reschedule, publish now, copy to draft and cancel, depending on the post's status.
- Per-destination status: Draft, Scheduled, Publishing, Submitted, Published, Retry scheduled, Failed, Cancelled, Authorization required, Outcome unknown.
- Plain-language reasons for failures and a safe retry only when the platform clearly refused.
- Time zone picker; times are stored in UTC and shown in the zone you choose.
- Preview of the video and thumbnail in the details.
- Analytics tab: counts of scheduled, published and failed posts.

## Every feature, one by one

### Calendar tab

Opens by default with Month, Week, Day and Queue views. Each item is one destination of a post; click it for the preview, other destinations, per-destination result and the actions that apply. Drag a scheduled post to another day or hour to reschedule it.

**Why use it:** To see what is coming up, move posts around, and find out what happened to past posts.

**You need:** None.

**Watch out:** Shows only your own posts. Cancelled posts are hidden unless you pick the Cancelled status. A post that is publishing, submitted, published or of unknown outcome cannot be moved or edited.

### Schedule tab

Click 'Schedule a post' to open the Publish to Social window in schedule mode. Choose media, thumbnail, copy, an account and when to publish, then click Schedule.

**Why use it:** To queue a post for later.

**You need:** A media file or public https link, a connected account, and a Muapi key added in Settings.

**Watch out:** The time must be at least a minute away and within 90 days. You can have up to 100 pending posts. Your Muapi key is stored encrypted only until your posts have published, then removed.

### Analytics tab

Shows counts of scheduled, published, failed and total posts and a count per platform.

**Why use it:** A quick view of how many posts are queued and how many went out.

**You need:** None.

**Watch out:** These are your own scheduling counts. Views, likes and other platform performance are not shown.

### Cancel

Cancels a post that is still Scheduled. Once a post is Publishing it cannot be cancelled.

**Why use it:** To stop a post going out.

**You need:** Click Cancel on the post.

**Watch out:** Only available before publishing starts.

## How to use it

1. Open #/smart-video-scheduler.
2. Click '+ New post' (or 'Schedule a post' on the Schedule tab).
3. Add media, thumbnail and copy, and pick an account on the Platform step.
4. Choose a time under 'When' and click Schedule.
5. Open Calendar to follow the post, drag it to move it, or click it to edit, publish now, copy or cancel.

## What you get

- A scheduled post that publishes at the chosen time
- A status on the Calendar for each post

## Example workflows

### Schedule a video for tomorrow

1. Open #/smart-video-scheduler.
2. Click Schedule, then 'Schedule a post'.
3. Add your video URL, pick a thumbnail and write the title.
4. Pick your account, choose 'Tomorrow 9 AM', and click Schedule.
5. Open Calendar to confirm it is Scheduled.

## Use cases

### Queue posts ahead

Line up posts for the week without publishing them one by one.

1. Schedule each post with its own time.
2. Check them on the Calendar.

**Result:** Posts publish at their times and show Published, or Failed with a reason.

## Limits to know about

- **No editing or rescheduling**: You cannot change the time or copy of a scheduled post. Workaround: Cancel the post and schedule it again.
- **Interrupted posts are not retried**: A post marked Failed with 'Publishing was interrupted' may or may not have reached the platform. Workaround: Check the platform, then schedule it again only if it is missing.
- **No platform analytics**: You cannot see views or engagement here. Workaround: Use each platform's own analytics.

## Troubleshooting

- **A scheduled post did not go out** Why: The platform or Muapi rejected it, or publishing was interrupted. Fix: Open Calendar and read the reason under the post, then schedule it again.
- **Thumbnail not on my YouTube video** Why: YouTube thumbnails are applied after the video is live and can fail separately. Fix: The post still published; set the thumbnail in YouTube Studio.

## FAQ

**Can I schedule social posts here?**

Yes, for YouTube, TikTok and Instagram. Click 'Schedule a post', choose an account and a time, and click Schedule.

**How do I connect my social accounts?**

From the Platform step of the Publish to Social window, connect YouTube, TikTok or Instagram.

**Do I need a Muapi key?**

Yes. Add it in Settings. It is stored encrypted only until your scheduled posts have published, then removed.

**Can I edit or reschedule a post?**

Not yet. Cancel it and schedule it again.

**What is #/brightbean?**

Another address for the same Smart Video Scheduler page.

## Tips

- Schedule at least a few minutes ahead.
- Pick a thumbnail before scheduling; it is applied when the post goes out.
- Use Copy to draft to reuse a post for another day or platform.
- Check the Calendar after the time passes to confirm it published.
- From any Publish to Social window, use 'View scheduled posts' to jump to this calendar.
- Use a public https media URL that will still exist at the scheduled time.
- Check Failed posts on the platform before scheduling them again.

## Related studios

- **Video Studio**: Make the videos you want to schedule Move there when: When you need content to publish.
- **Image Studio**: Make images for posts Move there when: When you need a picture for an Instagram post.
- **Smart Video Viral**: Short-form social video Move there when: When you want social clips.
- **Library**: Find what you already made Move there when: When you want to reuse past content.
