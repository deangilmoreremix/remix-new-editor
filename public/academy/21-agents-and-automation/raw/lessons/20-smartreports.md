# Audit a Local Business and Export the Report

> Run a SmartReports audit for a business, check what it covered and download the report.

**Track:** AI Agents & Automation  
**Time:** ~25 minutes  
**Prerequisites:** None

## The Problem

You want to show a local business where it stands online without gathering the data by hand.

## The Concept

- The New audit collects public data from a business name; the Free site audit starts from a website address and needs no API keys.
- A module whose key is missing is marked unavailable. It is never filled with made-up data.
- Reports and saved keys are shared by everyone who can open SmartReports, so do not save anything there you want to keep private.
- Opening the service needs SmartVideo full access.

## Do It

### Step 1: Open SmartReports

Open SmartReports from the side menu, under Marketing & Outreach.

* *You should see:* The Audits page opens.

### Step 2: Run an audit

Choose New audit and enter the business name, plus the city and state if you know them. For a check with no keys, choose Free site audit and enter the website.

* *You should see:* The finished report appears.

### Step 3: Check the coverage

Read the Audit Coverage section before you trust a score: it is still calculated when most sources are unavailable.

* *You should see:* You know which sources were used.

### Step 4: Download the report

Download it as PDF, DOCX, PPTX or XLSX.

* *You should see:* The report file is saved on your device.

## Launch It

- Add the city and state to avoid auditing a business with the same name elsewhere.
- Review every section before you send a report to a client.

## Exercises

- Easy: run a Free site audit on a website you manage.
- Medium: run a New audit and list the unavailable sources.
- Hard: export a report and write three fixes you would propose.

---

## Reference

## What it is

SmartReports (#/smartreports, under Marketing & Outreach in the side menu) is a local business audit tool. You enter a business name, and optionally a city and state. It collects public data (Google Business Profile, reviews, competitors, PageSpeed, tech stack, social presence and business details) and shows one report. An AI model can write a consultant-style narrative on top. A module whose key is missing is marked unavailable. It never fills the gap with made-up data.

The studio frames the SmartReports service, which runs on its own address (a Beam pod shared with the go.smartvid.app site) and opens on the Audits page. Its own menu has Audits and Settings. It is shown in the SmartVideo look (dark, lime accent) rather than upstream's own light purple one. Reports can be downloaded as PDF, DOCX, PPTX or XLSX. The service keeps its reports and saved keys in its own database, which is shared by everyone who can open it, on both sites.

It is included with SmartVideo full access. Anyone can open the page; people who have not bought it see an Unlock button instead of the service. The service is open-source (AGPL-3.0) and the page links to its source code.

The free site audit (choose Free site audit in the sidebar) also produces Word, PowerPoint and Excel files, annotated screenshots, an ROI estimate and a Video report: a short MP4 of the audit that your own browser renders and downloads, with an optional voiceover made with your own OpenAI key. The main audit's written narrative also uses your own OpenAI key and is skipped without one.

**Best for:** Agencies and freelancers who want a quick, data-backed audit of a local business to use in a pitch or a review.

## When to use it

- You are pitching a local business and want facts about its profile, reviews and website.
- You want to compare a business with its local competitors.
- You need a report to hand to a client as PDF, Word, PowerPoint or Excel.

## Key features

- Free site audit: enter any business website and get a plain-English summary with a proposal outline and a scored report on search visibility, security, accessibility, broken links, email setup, conversion, content, video, brand, images and logo, customer voice, public footprint (map, nearby competitors, records, news), speed (Lighthouse) and how it looks on desktop and phone, with screenshots, and no API keys
- Free site audit exports: PDF (print), JSON, Word, PowerPoint and Excel, plus annotated screenshots with numbered problem pins and an ROI calculator
- Video report: a 30 to 60 second MP4 of the audit (score, first-screen screenshot, top three fixes, plan) rendered in your own browser, with an optional voiceover made with your own OpenAI key
- Market context for the free audit (YouTube channel, ZIP-level Census data, GeoNames, FRED and BLS), shown only for the lookups whose key the operator has set
- Market scan: pick a town, a kind of business and a radius to see local competitors on a map, the empty areas, businesses with no website, local demographics, how crowded the industry is, wages and unemployment, an opportunity score and a downloadable prospect list, with no API keys
- Deeper free audit checks: structured data (schema) validation, services and products found, platform and outdated-library detection, duplicate content, blog freshness, video opportunities and the Mozilla Observatory security grade
- Business identity (legal register, Wikidata, SEC filings), social activity for public Bluesky and Mastodon profiles, and research links to Google Ads Transparency, Google Trends and Meta Ad Library
- Search performance card: drop in a Queries or Pages CSV exported from the client's own Search Console to see page-two queries, under-clicked results and brand share, read in your browser only
- Audit from a business name (and optional city and state)
- Google Business Profile, reviews, competitors, PageSpeed, tech stack and social presence in one report
- Optional AI-written narrative
- Export as PDF, DOCX, PPTX or XLSX
- Audit history and a Settings page for data-source keys
- 'Source code (AGPL-3.0)' link in the top row

## Every feature, one by one

### Free site audit

Choose Free site audit in the sidebar, type a business website and run it. SmartReports reads the site's public pages and returns a 0 to 100 score, a ranked list of what to fix first (each with how to fix it), and checks for search visibility, security and the TLS certificate, accessibility, broken links, email domain setup (SPF, DMARC), conversion, content, video use, brand colours and local business details. It also opens the site in a real browser for desktop and phone screenshots, Lighthouse speed scores, colour contrast, and mobile layout problems; if the browser is unavailable that part is skipped and the report says so. It also reads the images and logo, the tone of the reviews on the site, and keyless public data (the address on a map, nearby competitors, Wikidata and GLEIF records, recent news, and public Bluesky or Mastodon profiles). Each report opens with an 'In plain English' card: strengths, weaknesses, quick wins, the services the gaps point to and a proposal outline. If you have saved your own OpenAI key in the API settings, that card also gets a short written paragraph made with your key and only for your audits; without one the card still appears. Auditing the same site again shows how much the first screen changed. The audit itself needs no API keys. Print the page to save a PDF, or download the JSON.

### Run an audit

Open Audits, choose New audit, type the business name (and city and state if you know them) and start it. The report opens when it is ready and is also kept in the audit history.

### Export

A report page offers PDF, DOCX, PPTX and XLSX downloads.

### Settings

Settings > Data Sources holds the keys for the Google and other data sources and for the AI provider. A source without a key is shown as unavailable in the report.

### Free audit exports and annotated screenshots

A finished free-audit report has Word, PowerPoint and Excel downloads next to Print and Download JSON. The Word and PowerPoint files hold the score, the plain-English summary, the fix list, the per-area scores and the screenshots; the Excel file adds a findings sheet and an ROI sheet. The 'How it looks' card shows the first screen on desktop and phone with numbered pins on the problems the browser found (small tap targets, tiny text, low contrast, sideways overflow, images without alt text) and a numbered key. Exports are built by the service from the saved report and only the person who ran the audit can download them.

### ROI calculator

A card on the free-audit report takes monthly visitors, current conversion rate, average sale and close rate, and shows the extra leads and revenue if conversion improves by an amount you choose. It is an illustrative estimate with editable defaults, it runs in your browser and nothing is sent anywhere.

### Market context (optional keys)

When the person running the service has set the matching keys on it, the free audit adds a 'Market context' card: YouTube channel numbers when the site links a channel, ZIP-level population and median income (US Census) for the business address, place details (GeoNames), and national and local economic indicators (FRED and BLS). A lookup without its key is skipped and the card says which ones were off. These keys belong to the service and are shared; they are not entered per person. The Census, FRED and BLS lookups cover US businesses only.

### Video report

On a finished free-audit report choose Video report. The page builds a short video from that audit (title with the score, the first-screen screenshot, what is working, the top three fixes, the plan and a next step) and renders it in your own browser, so it needs a recent Chrome or Edge (or another browser with WebCodecs); the file is an MP4, or WebM if your browser cannot make MP4, and it downloads straight to your device. Nothing is stored on the service. If you have saved your own OpenAI key in the API settings you can switch on a voiceover: the service writes the spoken script from the audit itself, asks OpenAI to speak it with your key (your usage, never a platform key) and the video is sized to the audio. Without a key the video is silent.

### Written narrative in the main audit, per person

The main audit's own AI narrative (Audits > New audit) uses the OpenAI key you saved in the API settings, for your audits only. Your key is passed to the service from SmartVideo's server over a signed request and held in memory for 12 hours. If you have no key saved the narrative is skipped and you still get the data sections.

### Market scan

Choose Market scan in the sidebar, type a town (for example Austin, Texas), pick a kind of business and a radius of 2, 5, 10 or 25 km, optionally a business name to look up on public registers, and press Scan the market. It lists the businesses of that kind that OpenStreetMap shows nearby, draws a map with the squares that list none, marks the ones with no website, and for US places adds the area's population, income and age mix, how many firms there are per resident compared with the state, industry wages and growth, and local unemployment. It combines them into an opportunity score with the reasons, recommendations and a CSV prospect list, and each prospect links to a free site audit. It needs no keys; scans run in the background, are limited to 10 an hour per person and are kept for 60 days. OpenStreetMap is incomplete, so treat the competitor list as a sample.

### Search performance card

On a free audit report, the Search performance card reads a CSV exported from the client's Google Search Console (Performance, Export, Download CSV, either the Queries or the Pages table). It shows clicks, impressions, average click rate and position, queries close to the top of page one, queries on page two, results that rank well but get few clicks, and how many clicks include the business name. The file is read in your browser and is not uploaded. SmartReports does not connect to Search Console itself, which would need the client to sign in to Google.

## How to use it

1. Open #/smartreports.
2. Choose New audit and enter the business.
3. Wait for the report to finish.
4. Review the report and download it in the format you need.
5. For a quick check that needs no keys, choose Free site audit in the sidebar and enter the business website.
6. Open a finished free-audit report to download Word, PowerPoint or Excel, use the ROI card, or choose Video report to render an MP4.

## Inputs

- **Business name**: The business to audit.

## What you get

- An audit report page
- PDF, DOCX, PPTX and XLSX downloads
- Audit history
- Free site audit report (printable, JSON download)
- Free site audit Word, PowerPoint and Excel downloads
- Annotated desktop and phone screenshots
- ROI estimate
- Video report (MP4 or WebM, rendered in your browser)
- Market scan report with competitor map, opportunity score and prospect list (CSV)
- Business identity, social activity and research-link cards in the free audit
- Search performance summary from a Search Console CSV

## Example workflows

### Audit a prospect before a pitch

1. Run a New audit for the business.
2. Open the report and note the review and speed findings.
3. Download it as PDF and attach it to your pitch.

## Use cases

### Agency pitch

Show a local business what is weak in its online presence.

1. Run the audit.
2. Export to PowerPoint.
3. Use the findings as talking points.

## Limits to know about

- **Shared workspace**: Everyone with access sees the same audit history and settings. Workaround: Do not store client-confidential audits here if that matters; download the report and keep it elsewhere.
- **Score with missing data**: A report can show a healthy-looking score even though Google Business Profile, reviews and competitors were not checked. Workaround: Add the Google Places key in Settings before running audits you plan to share.
- **Free audit covers public website facts only**: No reviews, competitor data or private analytics. Workaround: Run the main audit (Audits) with the Google keys set for reviews and competitors.
- **Video needs a modern browser**: Browsers without WebCodecs cannot render the video and show a message instead. Workaround: Open the report in recent Chrome or Edge and choose Video report again.

## Troubleshooting

- **A section of the report is unavailable** Why: The data source for that section has no key in Settings. Fix: Add the key under Settings > Data Sources and run the audit again.

## FAQ

**Does it make up missing data?**

No. A module without data is marked unavailable.

**Is it open source?**

Yes, it is AGPL-3.0 licensed and the source is linked from the top row of the studio.

**Does the free site audit need any API key?**

No. It reads the website itself and public DNS and registration records. Addresses that point to private or internal networks are refused.

**Where is the video made, and does it cost anything?**

In your own browser, so the service does no rendering and nothing is stored there. The video itself is free. The optional voiceover is billed by OpenAI to your own key.

**Whose OpenAI key is used for the narrative and the voiceover?**

Yours, from the API settings, and only for your own audits. There is no platform key and no fallback.

**Why is there no Market context card on my report?**

The lookups need keys that the person running the service sets on it, and the Census, FRED and BLS parts need a US address. Without them the card is left out or lists what was off.

## Tips

- Add the city and state to avoid auditing a business with the same name elsewhere.
- Run the free audit, check the annotated screenshots, then export to PowerPoint or make a video report to send with your pitch.
- Set the data-source keys before the first audit.
- Download reports you want to keep.
- Read Audit Coverage first: it lists which sources were checked, sampled or not checked, and the score is only as good as that coverage.
- Run the free site audit first on a prospect: it works with no setup, and its Fix these first list makes a good pitch outline.
- Save your OpenAI key in the API settings before the first audit if you want the written paragraph and the video voiceover; both are skipped without it.

## Related studios

- **Lead Finder**: Finding businesses to audit Move there when: You do not yet have a list of local businesses.
- **Video Outreach**: Record once, greet every contact by name in your own voice, and add a booking button.
- **Personalizer**: Make a video for each business in four guided steps, with help on every control.
