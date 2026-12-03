# Build and Publish a Website from a Written Brief

> Describe a landing page or portfolio, preview it live, refine it by chat, then deploy a public link or download the code.

**Track:** AI Agents & Automation  
**Time:** ~40 minutes  
**Prerequisites:** None

## The Problem

A photographer wants a one-page portfolio with a gallery, about section and contact form live this week. A developer is too slow and templates feel generic. You need a real, shareable site from a written brief that you can refine and hand over.

## The Concept

- Website Builder (the OpenThorn builder) signs in with your SmartVideo account and builds websites, not videos.
- It runs on your own AI provider key added under Settings, Providers; your provider bills you directly.
- Describe the site in 'Describe your website idea', preview it live and keep chatting to change it.
- Deploy returns a public URL, and you can download the source as a ZIP at any time.
- Strong briefs name purpose, audience, sections, colors and tone; change one thing per follow-up message.

## Do It

### Step 1: Open the builder and add a provider key

Open Website Builder and let it connect your SmartVid account. In Settings, Providers add your AI provider key, since the AI runs on your key and your provider bills you directly.

* *Example:* Settings > Providers > API Keys & Model Providers
* *You should see:* A model appears in the selector instead of "Please select a model first."

### Step 2: Write a concrete brief

On the Dashboard describe purpose, sections, colors and tone, choose a model and send. Specific briefs give better first results than short ones.

* *Example:* One-page portfolio for a wedding photographer: hero, 12 image gallery, about, three packages, contact form, white with sage green accents.
* *You should see:* The agent starts building and a live preview appears.

### Step 3: Check the live preview

Review the preview in a phone-size window for missing sections or placeholder text before you refine anything.

* *You should see:* All requested sections are present and readable on a narrow screen.

### Step 4: Refine one change at a time

Send single-change follow-ups so you can see what each does, and attach the client's images with Upload files.

* *Example:* Make the hero headline larger
* *You should see:* The preview shows exactly that one change.

### Step 5: Deploy and test the public site

Click Deploy, wait for the public URL and open it. Test every link and the contact form on the live site.

* *You should see:* A public URL opens your site and you can click through its links and form.

### Step 6: Download the code as a backup

Download the ZIP as a backup, or to host the site yourself. Later, find the project again on the Dashboard with the search box and the sort menu.

* *You should see:* A ZIP downloads and the project is listed on the Dashboard.

## Launch It

- Offer one-page sites and campaign microsites, delivering the live link and the ZIP so the client owns the code.
- Charge for your brief, edits and testing, and be clear that provider costs on a client's own key are separate.
- Link a launch microsite from your promo video, and keep provider keys private, rotating any exposed one.

## Exercises

- Easy: Build a one-page site from a three-sentence brief. Success: the preview shows a hero and three matching sections.
- Medium: Make three single-change refinements and deploy. Success: the public URL shows all three changes.
- Hard: Build, deploy and phone-test a portfolio with a client's own images. Success: the live link and the ZIP are ready to hand over.

---

## Reference

## What it is

Website Builder is an embedded app (the OpenThorn builder, shown as Smart Website Builder) inside SmartVideo. It uses your normal SmartVid account automatically (there is no separate sign-in), land on the builder Dashboard, type what you want in the prompt box ('What do you want to build?'), choose an AI model from a provider you have a key for, and the agent writes the site, previews it live in the browser and lets you keep chatting to change it. When you are happy you click Deploy to publish it to a public address (Cloudflare Pages), or download the code as a ZIP. Both free and paid SmartVideo accounts can use it. The builder manages its own provider keys inside the studio (Settings, Providers), so you pay your AI provider directly at their normal rates; it does not use SmartVideo credits for the AI. It builds websites, not videos.

**Best for:** Founders, creators and small businesses who want a landing page, portfolio or small website built by AI quickly, are comfortable bringing their own AI provider API key, and want to download or publish the result.

## When to use it

- You want a landing page, portfolio or small website generated from a description.
- You want a live preview in the browser and to keep changing it by chatting.
- You want a one-click public address for the site.
- You want the full source code to download and own.
- You want to choose your own AI provider and pay them directly.

## Key features

- Prompt-to-website AI agent that writes the code and plans the work.
- Live in-browser preview with no build wait.
- Follow-up chat to change the site.
- Model selector: you choose a provider and model you have a key for.
- Agent thinking level control in the prompt box.
- Attach files to the prompt (Upload files).
- Deploy button that publishes the site (Cloudflare Pages, per the app documentation).
- Download code as a ZIP.
- Dashboard with your projects, search and sort (Recent, Starred).
- Templates page and Community publishing ('Publish to Community').
- Settings with Account, Providers (API Keys and Model Providers), Knowledge and Danger Zone, including deleting your builder data.
- Multiple AI providers with automatic fallback to another provider on rate limits (per the app documentation).
- Signs in automatically with your SmartVideo account; works on free and paid accounts.

## Modes

- **Prompt to site**: Describe a website on the Dashboard and the agent builds it. Use it for: New sites.
- **Chat iteration**: Keep messaging the agent inside a project to change the site. Use it for: Refining.
- **Template start**: The builder has a Templates page and community projects to start from. Use it for: Starting from an example. Details of the template list were not confirmed.

## Every feature, one by one

### Sign-in and access

In SmartVideo, anyone signed in gets in automatically, paid or not, and lands on the builder Dashboard. While it connects you see 'Connecting your SmartVid account…', and the builder opens by itself a moment later. There is no separate sign-in or Sign in button.

**Why use it:** No separate account is needed.

**You need:** A SmartVideo account.

**Watch out:** The builder links your account by your verified primary email address; an unverified email is not linked.

### Prompt box

The Dashboard greets you with 'What do you want to build, <your first name>?'. The prompt box is labelled 'Describe your website idea'. It has an Upload files button, an 'Agent thinking level' control, a model selector and a send button (it becomes 'Cancel message' while the agent is running).

**Why use it:** This is where you start every project.

**You need:** A description and a selected model.

**Watch out:** If no model is selected you see 'Please select a model first.' Models are only available for providers whose key you have added.

### Model and provider keys

You add your own provider API keys in the builder (Settings, then Providers: 'API Keys & Model Providers'). Keys are stored encrypted on the server and are not returned to your browser in raw form, per the app documentation.

**Why use it:** The AI that writes your site runs on your key and your provider bills you directly.

**You need:** An API key from at least one supported provider.

**Watch out:** The documentation lists many providers (see modelCapabilities); the exact list available in this embed was not confirmed. A provider free tier or a local Ollama setup can reduce cost, per the landing text.

### Live preview and iteration

The generated project is bundled in your browser and shown live. You keep chatting with the agent to change layout, text, colors and features. The agent runs checks before it says it is done.

**Why use it:** See changes right away without deploying.

**You need:** A generated project.

**Watch out:** Package imports are restricted to an allow-list and resolved from a CDN according to the app notes; unusual libraries may not work.

### Deploy

A Deploy button in the project builder opens a 'Deploy project' dialog, shows 'Deploying...' and then returns a public URL; after deploy the button opens the live site. Errors show 'Deploy failed'.

**Why use it:** Get a public address in one click.

**You need:** A finished project.

**Watch out:** Deployment uses a shared platform account, so you do not need your own hosting account, per the app documentation.

### Download code

Download the generated source as a ZIP at any time. SmartVideo allows downloads from the embedded builder so this works inside the page.

**Why use it:** Own your code or host it yourself.

**You need:** A project.

**Watch out:** Per the documentation there is no paywall on code export.

### Dashboard and projects

Your projects are listed with a 'Search projects...' box and a sort menu (for example Recent, Starred). A 'Launch checklist' onboarding panel may appear.

**Why use it:** Find and reopen earlier sites.

**You need:** None.

**Watch out:** Projects are stored in the builder's own account tied to your email.

### Publish to Community

A dialog titled 'Publish to Community' lets you add a short description ('What did you build? Add a short description...') and share your project in the community gallery.

**Why use it:** Share your work or start from others' templates.

**You need:** A project and an optional description.

**Watch out:** Community content may be moderated; details were not confirmed.

## How to use it

1. Open Website Builder; it connects your SmartVid account by itself.
2. Add your AI provider key in Settings, Providers.
3. Describe your website in the prompt box and pick a model.
4. Send and review the live preview.
5. Refine by chatting with the agent.
6. Click Deploy for a public address, or download the ZIP.

## Inputs

- **Website idea (prompt)**: A plain-language description of the site: purpose, sections, style, content.
- **Provider API key and model**: Your key for a supported AI provider and the model you want to use.
- **Attached files** (optional): Files you add to your prompt with Upload files.
- **Agent thinking level** (optional): A control for how much the agent reasons.

## What you get

- A website project with source code
- A live in-browser preview
- A public deployed address (URL)
- A downloadable ZIP of the source code
- Optional community-published project

## Example workflows

### Landing page for a new product

1. Open Website Builder and add a provider key in Settings, Providers.
2. On the Dashboard, type 'A landing page for my meal-planning app with a hero, three features, pricing and a contact form, in a clean green style'.
3. Choose a model and send.
4. Ask for changes such as 'make the hero headline larger'.
5. Click Deploy and open the public address.

### Download and self-host

1. Build and preview your site.
2. Download the code as a ZIP.
3. Upload it to your own hosting.

## Use cases

### Portfolio site

Show your work with a gallery and an about page.

1. Describe sections and style.
2. Attach images with Upload files.
3. Deploy.

**Result:** A live portfolio website.

### Campaign microsite

A one-page site for a launch that you can link from videos.

1. Describe the offer and call to action.
2. Iterate on copy.
3. Deploy and share the link.

**Result:** A public one-page site.

## Limits to know about

- **Own provider key needed**: Nothing can be generated until a key is added. Workaround: Add a key in Settings, Providers. A free-tier or local provider can reduce cost.
- **Sign-in required**: Signed-out visitors see a sign-in card instead of the builder. Workaround: It connects with your SmartVid account automatically; if it keeps showing 'Connecting your SmartVid account…', reload the page.
- **Preview restrictions**: Sites that rely on packages outside the allow-list may not preview or build. Workaround: Ask the agent to use plain HTML, CSS and common libraries.

## Troubleshooting

- **The first result is not what I wanted** Why: The prompt was too short or vague. Fix: Add purpose, audience, sections, colors and tone, then iterate in chat.
- **Costs are higher than expected** Why: Your provider bills per use and long sessions use many tokens. Fix: Use a cheaper model or a free tier, keep prompts focused, and review the provider's usage dashboard.
- **No models are listed** Why: No provider key has been added yet. Fix: Add a key under Settings, Providers.

## FAQ

**Do I need a paid SmartVideo plan?**

No. Any signed-in SmartVideo account can open the builder, paid or free.

**Does it use SmartVideo credits?**

The builder uses your own AI provider key and your provider bills you directly. Whether any SmartVideo charge applies was not found in the code reviewed.

**Where do I add my AI key?**

Inside the builder under Settings, then Providers (API Keys and Model Providers). The usual SmartVideo key popup is not shown for this studio.

**Can I get the code?**

Yes, you can download the generated source as a ZIP.

**How do I publish?**

Click Deploy in the project builder to get a public address.

**What is the difference between #/website-builder and #/openthorn?**

#/website-builder is the route that opens the builder in the app. OpenThorn is the name of the underlying open-source builder; the openthorn name appears as a landing-page entry labelled Smart Website Builder. Use #/website-builder.

## Tips

- Be concrete about sections, tone and colors in your first prompt.
- Try a provider free tier first.
- Preview thoroughly before deploying.
- Download the ZIP as a backup.
- Keep your provider key private and rotate it if exposed.
- Change one thing per follow-up message.
- Check on a phone-size window in the preview.
- Use Starred projects to keep your best builds handy.

## Related studios

- **Brand Studio**: Paste any website URL - get your Brand DNA, on-brand campaigns, product photos and videos
- **Find My Brand**: Helps discover brand colors and look. Move there when: Before building, to choose a style.
- **Animation Agent**: Describe an animation and the agent writes, previews and renders it as an MP4.
- **Motion Director**: Once your site is live, Motion Director can turn its pages into a promo film. Move there when: After you deploy and want a launch video.
- **Product Shot Studio**: Studio-quality product photos from a single image
- **Image Studio**: Creates pictures you can attach to the site. Move there when: When you need hero images or product shots.
- **Smart Video Viral**: Continuously refreshed feed of trending AI prompts from X - copy any prompt into your studio and create.
