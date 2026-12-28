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

Website Builder is an embedded app (the OpenThorn builder, shown as Smart Website Builder) inside SmartVideo. It uses your normal SmartVid account automatically, so there is no separate sign-in. It lands on the builder Dashboard. Type what you want in the prompt box ('What do you want to build?') and choose an AI model from a provider you have a key for. The agent writes the site and previews it live in the browser. You can keep chatting to change it.

When you are happy, click Deploy to publish it to a public address on your own Cloudflare Pages account (connected in Settings, Hosting). You can also download the code as a ZIP. Both free and paid SmartVideo accounts can use it.

The builder manages its own provider keys inside the studio (Settings, Providers). You pay your AI provider directly at their normal rates. It does not use SmartVideo credits for the AI. It builds websites, not videos.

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
- Upload files (+) button in the prompt box: text and code files, PDFs, zips and pictures are read in your browser and sent with your prompt (limits below).
- Deploy button that publishes the site to your own Cloudflare Pages account (connect it in Settings, Hosting).
- Download code as a ZIP.
- Dashboard with your projects, search and sort (Recent, Starred).
- Templates page and Community publishing ('Publish to Community').
- Settings with Account, Providers (API Keys and Model Providers), Knowledge and Danger Zone, including deleting your builder data.
- Multiple AI providers with automatic fallback to another provider on rate limits (per the app documentation).
- Signs in automatically with your SmartVideo account; works on free and paid accounts.
- Example idea chips under the prompt box.
- Templates page with live previews and 'Use this template'.
- Providers page to add, test, enable and remove your AI keys, including your own models.
- Settings, Hosting to connect Cloudflare for Deploy.
- Settings, Knowledge: custom instructions applied to every project.
- Share button to invite collaborators (view or edit) and an invite link.
- Backend button to connect your Supabase project.
- Device preview, fullscreen preview and click-to-edit mode, plus a read-only Code view.
- Project actions: star, rename, open in new tab, publish, delete; grid or list view.
- Profile page with your published apps and a Danger Zone to delete your builder data.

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

The Dashboard greets you with 'What do you want to build, <your first name>?'. The prompt box is labeled 'Describe your website idea'. Press Enter to send (Shift+Enter adds a new line). Below it are a + button ('Upload files'), a model selector, an 'Agent thinking level' control and a send button (it becomes 'Cancel message' while the agent is running). When empty and not focused, the box shows rotating typed example ideas.

**Why use it:** This is where you start every project.

**You need:** A description and a selected model.

**Watch out:** If no model is selected, you see 'Please select a model first.' Models are only available for providers whose key you have added.

Files you add with + appear as removable chips and a count badge. Each file is read in your browser and sent with your prompt. The accepted types are listed here.

Text and code files (.txt, .md, .csv, .json, .js, .ts, .jsx, .tsx, .py, .html, .css) are accepted up to 100 KB each. PDFs are accepted up to 10 MB, and the text of the first 30 pages is read. A scanned PDF with no selectable text is refused. Zips are accepted up to 10 MB. The text and code files inside are added, and other files, hidden files and node_modules are skipped. Pictures (.png, .jpg, .jpeg, .gif, .webp) are shrunk to at most 1600 px and sent as pictures, up to 4. Attached text in total is limited to 250 KB.

Pictures are only accepted when the selected model can read them. These are OpenAI, Anthropic, Gemini and DeepSeek's vision model. Otherwise you are told to pick another model. Anything refused is listed under the chips with the reason. The chat shows your prompt and the names of the files. The chips clear after a successful send.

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

The Deploy button in the project builder's top bar opens a 'Deploy project' dialog. It shows 'Bundling and deploying your project…', then 'Your site is live!' with the public link and a 'View site' button. Afterwards the top-bar button itself reads 'View site'.

If deploying fails, the dialog shows the error with a Retry button. If you have not connected Cloudflare, it shows 'Connect Cloudflare to publish', which opens Settings, Hosting.

**Why use it:** Get a public address in one click.

**You need:** A finished project (Deploy is disabled until the first build is done or while the agent is working) and a connected Cloudflare account.

**Watch out:** The site is published to your own free Cloudflare Pages account, which you connect in Settings, Hosting (see the Hosting feature). If publishing is not set up on this installation you see 'Publishing isn't set up on this site yet.'

### Download code

The download icon in the top bar ('Download project as ZIP') saves all project files as a ZIP named after the project. SmartVideo allows downloads from the embedded builder so this works inside the page.

**Why use it:** Own your code or host it yourself.

**You need:** A project.

**Watch out:** Disabled until the first build is finished and while the agent is working. Per the documentation there is no paywall on code export.

### Dashboard and projects

Your projects are listed with a 'Search projects…' box, a sort menu (Recent, Name, Starred) and Grid view / List view buttons. Each project has a star button ('Star project' / 'Unstar project') and a 'Project actions' menu with Star, Rename (inline, Enter to save), Open in new tab, Publish to Community and Delete. Projects shared with you carry a 'Shared' label. A 'Launch checklist' (Add provider, Choose model, Create project, Deploy) shows your progress until all four are done.

**Why use it:** Find and reopen earlier sites.

**You need:** None.

**Watch out:** Projects are stored in the builder's own account tied to your email. Delete is immediate and cannot be undone from the page. The first-visit spotlight tour is not shown inside SmartVideo.

### Publish to Community

Use a project's 'Project actions' menu on the Dashboard, or the Publish button in the project top bar. A 'Publish to Community' dialog opens. It lets you add an optional description of up to 280 characters ('What did you build? Add a short description…') and press 'Publish →'. A snapshot of your files is saved with the post. A confirmation says '"<name>" published to Community'.

**Why use it:** Share your work or start from others' templates.

**You need:** A project and an optional description.

**Watch out:** The top-bar Publish button is disabled until the project is built ('Build the project first before publishing'). The community gallery page itself is not part of this embedded builder, so published posts are visible on your Profile page. Community moderation details were not confirmed.

### Example ideas

Under the prompt box, chips fill the box with a ready-made idea: Portfolio, SaaS Landing Page, Restaurant Menu and Personal Blog. A 'More…' chip reveals Task Dashboard, Online Course, Marketplace and Event Booking.

**Why use it:** Get started quickly when you are not sure what to write.

**You need:** None.

**Watch out:** A chip only fills the box; you still choose a model and press send.

### Agent thinking level

The 'Agent thinking level' control in the prompt box offers four levels. Low reads 'Faster run with concise planning and essential checks.' Medium is the default and reads 'Balanced planning, building, and verification.' High reads 'More deliberate planning with extra attention to polish and edge cases.' Extra High reads 'Maximum planning and verification for complex builds.' Higher levels allow the agent more steps and more planning time.

**Why use it:** Trade speed for care on simple or complex sites.

**You need:** None; Medium is used if you do nothing.

**Watch out:** Higher levels take longer and use more of your provider's tokens.

### Model selector

The model selector in the prompt box lists the providers you have enabled and, on hover or click, their models. Some models carry a 'Recommended' or 'Cheap' badge. The text 'No providers enabled' shows if none are enabled. Your last choice on the Dashboard is remembered in this browser.

**Why use it:** Pick which AI writes your site.

**You need:** At least one enabled provider with an API key.

**Watch out:** Failures show 'Failed to load models'.

### Templates

The Templates page (sidebar, 'Templates') shows 'Start from a template: Production-quality starting points. Customize with AI.' Each card has a live thumbnail, name, category badge and description.

Click a card to open a full-screen preview. It has Desktop, Tablet and Phone buttons, a 'What's included' list and an optional 'Select model to customize with' picker. 'Use this template →' creates a project from the template. Esc or ✕ closes the preview.

**Why use it:** Start from a finished design instead of a blank prompt.

**You need:** A template (a model is optional).

**Watch out:** The button reads 'Starting…' while the project is created.

### Providers page

The Providers page (sidebar, 'Providers') lists your connected AI providers with an enable toggle and the number of models configured. With none, it offers 'Start with Google Gemini' ('Free to start - no credit card needed') or 'or choose another provider'.

In the editor you can set a provider name and an 'API key' (with show/hide). You can set a 'Base URL' for custom endpoints and view the models. Under 'Advanced options' you can add your own model by name and ID with a context limit (32k to 2M tokens). The buttons are 'Test connection', 'Save provider' and 'Remove'.

The picker lists providers such as OpenAI, Anthropic, Google Gemini, DeepSeek, Mistral AI, Groq, xAI, Perplexity, OpenRouter, Ollama and Cerebras, plus Custom.

**Why use it:** Add and manage the keys the builder uses.

**You need:** An API key from your provider.

**Watch out:** You cannot enable a provider without a key ('Set an API key first before enabling'). Some providers cannot be tested from the browser and show a note instead. Test results read 'Connection looks good.' or 'Connection failed.'.

### Hosting (Cloudflare)

Settings, Hosting ('Publish your sites to your own Cloudflare account') lets you connect a free Cloudflare account so Deploy publishes there. It shows the steps: sign in at dash.cloudflare.com, copy your Account ID, and create a custom API token with Account, Cloudflare Pages, Edit.

There are two fields ('Account ID' and 'API token') and a 'Connect Cloudflare' button. The button shows 'Checking with Cloudflare…' while it verifies. Once connected, it shows the token's last four characters and the account, with a 'Disconnect Cloudflare' button.

**Why use it:** You own the published sites and Deploy works.

**You need:** Cloudflare Account ID and an API token.

**Watch out:** The token is stored encrypted and never shown again.

### Knowledge (custom instructions)

Settings, Knowledge ('Custom instructions applied to every project you build') has a text box of up to 2000 characters. The text is included in every agent run. There are quick-add chips ('Always use Tailwind CSS', 'Prefer dark mode by default', 'Use TypeScript strictly', 'Keep components small'). A 'Save instructions' button shows 'Saved'.

**Why use it:** Set preferences once instead of repeating them in every prompt.

**You need:** None.

**Watch out:** Save is enabled only after you change the text.

### Account, Profile and Danger Zone

Settings, Account shows the email you are signed in with and notes that email and password are changed in your SmartVideo account settings. The Profile page shows your name (edit with the pencil, Enter saves, Esc cancels), the join date and your published apps with likes. Settings, Danger Zone offers 'Permanently delete builder data' after you type 'delete my builder data'; it deletes your builder projects, saved API keys and community posts but not your SmartVideo account.

**Why use it:** Manage your identity and remove your builder data.

**You need:** For deletion, the exact confirmation phrase.

**Watch out:** Deleting builder data is permanent and cannot be undone. A wrong phrase shows 'Type the confirmation phrase exactly.'

### Sidebar and navigation

The sidebar has Home, Templates and Providers. It also has a Projects group (All projects, Starred, Created by me, Shared with me) and up to 8 Recent projects. A bell shows 'What's new' notifications. A profile menu has Home, Templates, Profile and Settings. On phones the sidebar opens with the menu button.

**Why use it:** Move around the builder and filter your projects.

**You need:** None.

**Watch out:** An Admin entry only shows for builder administrators.

### Project builder layout and chat

A project opens with a chat panel on the left and the preview on the right. The chat shows your messages, the agent's progress steps and tool calls, and error cards with a 'Tip'. It also shows a summary and a badge such as 'Built in 5 turns'.

Type 'Ask Smart Website Builder for a change...' to keep editing. You can also press the model or thinking controls, or cancel a running request. The + button at the top of the chat ('Start a new conversation') clears the chat. Click the project name to rename it (Enter saves, Esc cancels).

**Why use it:** Iterate on the site by conversation.

**You need:** A message.

**Watch out:** Starting a new conversation is disabled while the agent runs. View-only collaborators see 'View-only access. Ask the owner for edit permission to make changes.' and cannot send messages.

### Preview toolbar, edit mode and Code view

The top bar switches between Preview and Code. In Preview, three device buttons (Desktop, Tablet, Phone preview) resize the page. 'Fullscreen preview' enlarges it. 'Edit elements' turns on edit mode.

In edit mode, click any element and a small panel shows the tag. The panel has a 'Text' box with 'Update text' (instant). It also has 'Ask AI' with chips Restyle, Spacing and Delete, a 'Describe a change…' box and 'Apply with AI'. Esc leaves edit mode.

Code view shows an Explorer file tree and a read-only, syntax-highlighted file viewer with line numbers.

**Why use it:** Check the site on different screens and make small changes without writing a full prompt.

**You need:** A built preview.

**Watch out:** Edit mode is disabled while the agent works or the preview is not ready. A failed compile shows 'Build error' with the messages. The code viewer cannot be edited by hand.

### Share and collaborators

The Share button opens 'Share <project>'. It has an 'Invite by email' field (teammate@company.com), a View / Edit toggle and an Invite button. It also has an Invite link with a Copy button. A 'People with access' list shows the Owner and each collaborator, with a 'Can view / Can edit' menu and a remove button. Collaborators who are online appear as avatars in the top bar.

**Why use it:** Work on a site together or share it for review.

**You need:** The collaborator's email.

**Watch out:** Only the owner manages invitations. The person must already have a Smart Website Builder account. Otherwise you see 'No Smart Website Builder account found for that email.' Other messages are 'Enter a valid email address.', 'You already own this project.' and 'That collaborator is already invited.'

### Backend (Supabase)

The Backend button in the top bar opens a dialog. It adds a database and user accounts to the site by connecting your own Supabase project. Press 'Authorize Supabase', then pick one of your projects or '+ Add new project' (type a 'New project name' and Create). Later you can press 'Disconnect'. When connected, the button reads 'Backend ✓' and the dialog says 'Backend connected ✓'.

**Why use it:** Give the generated site saved data and sign-ups.

**You need:** A Supabase account.

**Watch out:** New Supabase projects take a minute or two to set up and cannot be chosen until ready.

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
- A public deployed address (URL) on your Cloudflare Pages account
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
- **Cloudflare account needed to Deploy**: Deploy shows 'Connect Cloudflare to publish' until you connect one. Workaround: Open Settings, Hosting and enter your Cloudflare Account ID and API token, or download the ZIP and host it yourself.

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

#/website-builder is the route that opens the builder in the app. OpenThorn is the name of the underlying open-source builder; the openthorn name appears as a landing-page entry labeled Smart Website Builder. Use #/website-builder.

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

- **Brand Studio**: Paste any website URL - get your Brand DNA, on-brand campaigns, product photos and videos.
- **Find My Brand**: Helps discover brand colors and look. Move there when: Before building, to choose a style.
- **Animation Agent**: Describe an animation and the agent writes, previews and renders it as an MP4.
- **Motion Director**: Once your site is live, Motion Director can turn its pages into a promo film. Move there when: After you deploy and want a launch video.
- **Product Shot Studio**: Studio-quality product photos from a single image
- **Image Studio**: Creates pictures you can attach to the site. Move there when: When you need hero images or product shots.
- **Smart Video Viral**: Continuously refreshed feed of trending AI prompts from X - copy any prompt into your studio and create.
