export default {
  "brand-dna": {
    "title": "Fix Your Brand DNA Once So Every Campaign Sounds Right",
    "summary": "Correct a brand's name, tone, key messages, fonts, colors and logo after analysis, so every campaign and photo tool starts from accurate data.",
    "time": "~25 minutes",
    "problem": "You analysed a client's website in Brand Studio and the result is close but wrong: generic tone words, a stale tagline, a primary color taken from an ad banner, no logo. Generate now and every concept inherits those mistakes. Fix the source record first.",
    "concept": [
      "The Brand DNA Editor (#/brand-dna) holds the brand record that Campaign Studio, Photo Studio and the Asset Editor all read.",
      "The page uses no AI. It only edits the saved record in your browser; nothing is generated here.",
      "Text fields like Tagline, Value Proposition and Target Audience are written into every campaign concept, so vague fields give vague campaigns.",
      "Chip lists (Tone of Voice, Brand Personality, Key Messages, Detected Fonts) steer the copy; swap generic words for the client's own.",
      "Nothing is stored until you click Save, and the header shortcuts do not save for you."
    ],
    "steps": [
      {
        "title": "Check the screenshot and logo against the real site",
        "body": "Open the brand from Brand Studio and compare the website screenshot and logo preview with the live site. If the logo is wrong, paste a PNG, JPG or WebP address into Logo URL, because Campaign Studio only uses those formats as a reference.",
        "example": "Logo URL: https://yourclient.com/logo.png",
        "expect": "The correct logo shows in the preview and the header reads the real brand name.",
        "feature": "website-screenshot-and-logo"
      },
      {
        "title": "Rewrite the brand detail fields",
        "body": "Fix Brand Name, Tagline, Value Proposition and Target Audience. These fields are written into every campaign concept, so plain, specific sentences give you better results later.",
        "example": "Target Audience: Busy dentists who want more booked appointments",
        "expect": "Every text field reads like the client would say it, with no generic filler left.",
        "feature": "brand-details-fields"
      },
      {
        "title": "Replace generic tone words and add key messages",
        "body": "Click the x on generic chips in Tone of Voice and Brand Personality, then type your own word and press Enter. Add three Key Messages the same way so concepts and copy are written to match them.",
        "example": "Tone: warm, plain-spoken. Key Message: Same-week appointments",
        "expect": "Each list shows only chips that sound like the brand, including three Key Messages.",
        "feature": "tone-of-voice-brand-personality-and-key-messages"
      },
      {
        "title": "Correct the Primary and Secondary colors",
        "body": "Under Colors, click a swatch to change it with the color picker, click its x to remove it, or click + to add a new one. The palette is written into campaign image prompts and offered as swatches in the Asset Editor.",
        "example": "Primary: the exact hex from the client style guide",
        "expect": "The swatches match the client brand colors, with no stray ad-banner colors left.",
        "feature": "colors"
      },
      {
        "title": "Put the real brand font first",
        "body": "In Detected Fonts, add or remove font names so the true brand typeface is first. It appears first in the Asset Editor Font list marked (brand), and new campaign assets use it by default.",
        "example": "Detected Fonts: add Playfair Display",
        "expect": "The brand font is the first chip in the Detected Fonts list.",
        "feature": "detected-fonts"
      },
      {
        "title": "Save, reload and move on",
        "body": "Click Save in the header and wait for the button to read \"Saved!\", because nothing is stored before that. Then reload to confirm the edits stuck before opening New campaign or Photo Studio, which do not save for you.",
        "example": "Click Save, wait for \"Saved!\", then press reload",
        "expect": "After reload, every field, chip and color is still your corrected version.",
        "feature": "save"
      }
    ],
    "launchIt": [
      "Make brand setup a paid first step for every client project.",
      "Screenshot the finished voice words, key messages and palette for client approval before producing anything.",
      "Reuse the same record for campaigns, product photos and animated creatives so all deliverables match.",
      "Brand data lives in this browser only, so keep a text copy of tone words and hex colors in the client folder."
    ],
    "exercises": [
      "Easy: Change the Tagline and add one Key Message, click Save, reload, and confirm both are still there.",
      "Medium: Replace all tone words with four of your own and fix the Primary palette to real hex colors, then start a New campaign and check the concepts reflect them.",
      "Hard: Build a full client-ready DNA (value proposition, 3 messages, palette, PNG/JPG logo URL, brand font), save it, and confirm a new campaign uses it."
    ]
  },
  "photo-studio": {
    "title": "Turn One Product Photo Into a Full On-Brand Photoshoot",
    "summary": "Stage a single product shot in many settings using 30 style presets, with your brand's logo and colors, then download or animate the results.",
    "time": "~30 minutes",
    "problem": "A shop owner has one decent photo of a candle on a kitchen table. Her store needs a clean white version, a cozy lifestyle shot and a banner image, and a real photoshoot is out of budget. Stage the same product in many settings from that one photo.",
    "concept": [
      "Photo Studio (#/photo-studio) makes one finished photo per preset you select, from a single product image.",
      "There are 30 presets in six categories, such as General, Beauty and Food & Beverage, each with a fixed ratio (1:1, 4:5 or 16:9).",
      "Choosing a brand adds its logo, colors and imagery style, and saves results to that brand's photoshoots.",
      "Direction is your own text on top of the preset, e.g. \"keep the label exactly\".",
      "Resolution (1k, 2k default, 4k) applies to the whole batch: higher for print or banners, lower for quick drafts."
    ],
    "steps": [
      {
        "title": "Add a sharp, evenly lit product photo",
        "body": "Click the reference button at the top and choose Upload new, From URL or Library. Everything is staged from this one image, so a sharp, evenly lit photo gives the best results. Images only, up to 10MB.",
        "example": "candle-kitchen-table.jpg",
        "expect": "Your product photo is attached beside the brand dropdown, and Generate no longer asks for an image.",
        "feature": "product-image"
      },
      {
        "title": "Pick the brand whose look to use",
        "body": "Choose a brand in the dropdown so its logo, colors and imagery style are used, or choose No brand logo to keep it plain. A PNG, JPG or WebP logo works best, since SVG logos are left out.",
        "example": "Brand: your client's saved brand",
        "expect": "The dropdown shows the brand you picked, or No brand logo.",
        "feature": "brand-selector"
      },
      {
        "title": "Write a Direction for what the preset misses",
        "body": "Type an optional Direction for the mood or details the presets do not cover. It is added on top of each preset's style, so name what must stay unchanged.",
        "example": "Direction: warm autumn mood, keep the label exactly",
        "expect": "Your Direction text is in the Direction box before you choose presets.",
        "feature": "direction"
      },
      {
        "title": "Select three presets at 2k",
        "body": "Leave Resolution at 2k and hover over presets to read what each stages. Click to select; each one becomes one finished photo with its own fixed aspect ratio. Start with a few, since more presets cost more.",
        "example": "Studio white, Lifestyle natural, Gradient modern",
        "expect": "Three presets are highlighted, each showing its aspect ratio such as 1:1.",
        "feature": "photo-style-presets"
      },
      {
        "title": "Generate and check the results",
        "body": "Click Generate Product Photos. It makes one photo per preset, two at a time, and ends with \"Generated N photos\". Check for any red \"Error generating photo\" cards.",
        "example": "Click Generate Product Photos",
        "expect": "One result card per preset showing style, category, aspect and resolution.",
        "feature": "generate-product-photos"
      },
      {
        "title": "Inspect each photo for product changes",
        "body": "Look closely at each result card and check the label, shape and colors against your original. AI editing can alter details, so if the product changed, tighten the Direction or use a sharper source photo and generate again.",
        "example": "Direction: keep the label and wax color exactly",
        "expect": "Every keeper shows the same product shape, label and colors as your source.",
        "feature": "result-cards-and-download"
      },
      {
        "title": "Download keepers or animate a favorite",
        "body": "Click Download on the photos you want, since results on the page are cleared when you leave. Use \"Animate →\" on a favorite to open Animate Studio with that photo loaded.",
        "example": "Animate → on a Golden hour 16:9 result",
        "expect": "Files are downloaded, or Animate Studio opens with your photo loaded.",
        "feature": "animate"
      }
    ],
    "launchIt": [
      "Sell a product photo pack to small stores: one source photo in, white, lifestyle and banner images out.",
      "Use the same brand for every product so the whole catalog looks like one photoshoot.",
      "Upsell photo-to-video by taking the best 16:9 result into Animate Studio.",
      "Use it for your own store listings, social posts and email headers."
    ],
    "exercises": [
      "Easy: Generate one \"Studio white\" photo at 1k and download it. Success: the product shape matches your original.",
      "Medium: Shoot three presets from different categories with a brand and Direction. Success: you can say which best keeps the label and colors.",
      "Hard: Make a 1:1, 4:5 and 16:9 set at 2k, download all three, and animate the best. Success: three matching files plus your best photo loaded in Animate Studio."
    ]
  },
  "asset-edit": {
    "title": "Make Campaign Creatives Readable With Your Brand Fonts and Colors",
    "summary": "Open any campaign asset and place, size and color the headline, body and CTA over the picture using your brand fonts and colors.",
    "time": "~25 minutes",
    "problem": "Campaign Studio gave you a great Instagram Feed picture, but the headline sits over the product and the CTA is hard to read. Pictures come without text on purpose, so the final look depends on how you lay the words over it. That pass makes it client-ready.",
    "concept": [
      "The Asset Editor (#/asset-edit) shows one asset in its platform shape with headline, body and CTA drawn over the picture.",
      "Edit each block through the Headline, Body and CTA tabs: Text, Position, Size, Align, Color, Background and Font.",
      "Position is a nine-spot grid and Size has four steps, so you work with hierarchy, not free dragging.",
      "Your brand colors and Detected Fonts (marked (brand)) appear as choices, so fix Brand DNA first.",
      "Nothing is kept until you click Save, and there is no undo or export button."
    ],
    "steps": [
      {
        "title": "Open an asset with the Edit button",
        "body": "Click Edit on an asset in Campaign Studio or on a campaign page. Opening #/asset-edit directly shows \"Asset not found\". The canvas appears in the platform shape with headline, body and CTA over the picture.",
        "example": "Edit on an Instagram Feed asset",
        "expect": "A 1:1 canvas shows the picture with three text blocks at the bottom left.",
        "feature": "canvas"
      },
      {
        "title": "Shorten the headline and place it",
        "body": "Select the Headline tab, rewrite the text shorter, then set Position to a spot with empty space and Size to large or huge. Position is a nine-button grid, so there is no free dragging.",
        "example": "Text: Gift the glow. Position: top left. Size: huge",
        "expect": "The headline sits in empty picture space and is the biggest block.",
        "feature": "position"
      },
      {
        "title": "Set text color and a button background",
        "body": "Choose a text Color that contrasts with the picture, using white, black or a brand swatch. Then on the CTA tab set a Background so the CTA looks like a pill-shaped button.",
        "example": "CTA Background: your brand primary color",
        "expect": "All three text blocks are readable over the busiest part of the picture.",
        "feature": "background"
      },
      {
        "title": "Choose the font",
        "body": "Open the Font dropdown, which lists your brand Detected Fonts marked (brand) and then system fonts. Use the brand font if it displays correctly in your browser, otherwise pick a system font.",
        "example": "Font: Georgia",
        "expect": "The text shows in the chosen typeface, not a default fallback.",
        "feature": "font"
      },
      {
        "title": "Fix a bad picture with Clean background",
        "body": "If the picture is wrong, use Clean background to make a new picture with no text. Swap image draws the headline into the picture, so the headline can appear twice. You can also use Upload image for your own photo.",
        "example": "Click Clean background",
        "expect": "The status reads \"New image ready — save to keep it\" and no headline is baked in.",
        "feature": "swap-image-and-clean-background"
      },
      {
        "title": "Save and check the campaign page",
        "body": "Click Save and look for the \"Asset saved\" toast, since there is no undo or auto-save. Then use Back to campaign to see the card with your new text.",
        "example": "Save, then ← Back to campaign",
        "expect": "The toast says \"Asset saved\" and the campaign card shows the new headline.",
        "feature": "save"
      }
    ],
    "launchIt": [
      "Charge for finished creatives, not raw generations: brand fonts, colors and readable copy are what clients post.",
      "Screenshot the canvas for approval previews, since there is no export button.",
      "Use Animate → when a client wants motion; it sends only the picture, not the text you placed."
    ],
    "exercises": [
      "Easy: Change a headline and its Position, click Save, and confirm \"Asset saved\". Success: the campaign page shows the new headline.",
      "Medium: Make the headline huge and white at the top and the CTA a brand-color pill. Success: all three blocks are readable at a glance.",
      "Hard: Run the full pass: Clean background, brand font and colors, contrast check, Save, Animate →. Success: no duplicate headline and the picture is in Animate Studio."
    ]
  },
  "campaign": {
    "title": "Launch a Multi-Platform Campaign From a Single Idea",
    "summary": "Pick a goal, choose one of four on-brand concepts and generate copy plus pictures sized for up to eight platforms in one run.",
    "time": "~35 minutes",
    "problem": "A founder is launching a product and needs an Instagram post, a story, a LinkedIn post, a banner and an email header, all saying the same thing in the right shape and word count. By hand that takes days. Campaign Studio builds the set from one idea in the brand's voice.",
    "concept": [
      "Campaign Studio (#/campaign) reads your Brand DNA, so an accurate record decides how good the output is.",
      "Six goals steer the four concepts (Product Launch, Lead Generation, Brand Awareness, Engagement, Thought Leadership, Direct Sales).",
      "Select one concept and every platform asset is built from it, so one idea runs across all channels.",
      "Eight platform chips carry their own shape and word limits, e.g. YouTube Thumbnail: 5-word headline, no body.",
      "Pictures are text-free on purpose; you place the copy later in the Asset Editor.",
      "Each goal's run is saved as a campaign in your browser; a different goal starts a new one."
    ],
    "steps": [
      {
        "title": "Open Campaign Studio for the right brand",
        "body": "Start from the Brand DNA page with New campaign after saving a corrected brand. Campaign Studio uses that record, so confirm the header shows the right brand name and industry.",
        "example": "Brand DNA page, then New campaign",
        "expect": "The header reads Campaign Studio with your brand name and industry."
      },
      {
        "title": "Pick a goal and add a direction",
        "body": "Click one of the six goal cards, then type an optional direction. The goal steers the four concepts and the direction narrows them to a season or offer.",
        "example": "Product Launch + \"Holiday gifting season\"",
        "expect": "The chosen goal card is highlighted and the direction box holds your text.",
        "feature": "campaign-goal"
      },
      {
        "title": "Generate four concepts to choose from",
        "body": "Click Generate Concepts and wait for four cards, each with a title, key message, CTA and tone notes. This needs a connected API key. Clicking it again for the same goal replaces the concepts.",
        "example": "Click Generate Concepts",
        "expect": "Four concept cards appear, each with title, key message, CTA and tone notes.",
        "feature": "generate-concepts"
      },
      {
        "title": "Select one concept before choosing platforms",
        "body": "Click Select on the concept that sounds most like the brand. Do this before the platform chips, because selecting a concept clears any platforms you had chosen.",
        "example": "Select the concept whose tone notes fit the brand",
        "expect": "One card is marked Selected and the Assets step opens below.",
        "feature": "select-a-concept"
      },
      {
        "title": "Turn on two or three platform chips",
        "body": "Toggle the chips for the platforms you need, each with its own picture shape and word limits. Start with a few to check the style before generating the full set.",
        "example": "Instagram Feed, Instagram Story, Email Header",
        "expect": "The chosen chips are highlighted, at least one on.",
        "feature": "platform-chips"
      },
      {
        "title": "Generate Assets and read every line of copy",
        "body": "Click Generate Assets and watch the status rows for running, done or error. Pictures come without text on purpose; read each headline and CTA on the cards before you move on.",
        "example": "Click Generate Assets",
        "expect": "A toast says \"Generated N assets\" and each card shows picture, headline, body and CTA.",
        "feature": "generate-assets"
      },
      {
        "title": "Edit weak copy, view the campaign and animate",
        "body": "Click Edit on a card to fix copy and layout in the Asset Editor. Click View campaign to see goal, direction, concepts and assets together, and Animate to send a picture to Animate Studio.",
        "example": "View campaign, then Animate on the best asset",
        "expect": "The campaign page lists the concepts and each generated asset with Edit and Animate.",
        "feature": "view-campaign"
      }
    ],
    "launchIt": [
      "Package a campaign-in-a-box: the chosen concept plus platform-sized creatives and copy.",
      "Offer new sets for the same brand by changing the goal, as a monthly retainer.",
      "Start with two or three platforms, get concept approval, then generate the rest.",
      "Review all copy before it goes out; you are accountable for claims and tone."
    ],
    "exercises": [
      "Easy: Pick a goal, generate concepts, and select one. Success: you can say in one sentence why you chose it.",
      "Medium: Generate Instagram Feed and Instagram Story assets from one concept. Success: matching copy in 1:1 and 9:16, with one headline edited.",
      "Hard: Run a full Product Launch with direction and four platforms, then open View campaign. Success: four edited assets telling one story."
    ]
  },
  "find-my-brand": {
    "title": "Pull a Business's Real Logo and Photos From Its Website for Free",
    "summary": "Paste a website address, collect the logo, photos and products already on the page, and curate them before you make content.",
    "time": "~15 minutes",
    "problem": "You are about to build a video for a local business and the owner texts you a blurry logo. Their website has the real logo and photos, but saving and sorting them by hand is slow. Find My Brand reads the site for you, free and without signing in.",
    "concept": [
      "Find My Brand (#/find-my-brand) is a free discovery page that surfaces logos, photos, products and branding on a site.",
      "It opens the personalization modal in anonymous mode; nothing is generated, charged or saved.",
      "It only finds what the page contains, so a sparse site gives few results.",
      "Review means curating: drag images into sections like logos or products and remove the ones you do not want.",
      "Importing assets into a library needs sign-in, so download or import what you need before leaving."
    ],
    "steps": [
      {
        "title": "Open Find My Brand",
        "body": "Go to #/find-my-brand. The discovery modal opens by itself on arrival; if it is closed, click the Find My Brand button to reopen it. No sign-in is needed.",
        "example": "Open #/find-my-brand",
        "expect": "The modal shows a field with the placeholder https://yourbusiness.com.",
        "feature": "find-my-brand-button"
      },
      {
        "title": "Look the business up if you lack its website",
        "body": "If you only know the business name and place, search for the business first. If a result says no website is listed, find the site yourself and paste it in the Website field. Search data comes from OpenStreetMap and may be incomplete.",
        "example": "A local bakery name and its town",
        "expect": "You get a business result and its website, or a message to paste one yourself.",
        "feature": "search-for-a-business-instead"
      },
      {
        "title": "Paste the website and run discovery",
        "body": "Paste the business home page, which usually holds the logo and best photos, into the field, then click Find My Brand. The button reads \"Finding...\" while it works.",
        "example": "https://yourbusiness.com",
        "expect": "Found logos, photos and products appear in the Discovered section.",
        "feature": "website-url-discovery"
      },
      {
        "title": "Sort the assets and drop the junk",
        "body": "Drag the logo and best product photos into sections like logos or products. Open the viewer with Previous and Next, and remove blurry or irrelevant images.",
        "example": "Drag the logo into the logos section",
        "expect": "Only usable images remain, correctly sorted. If the logo is wrong, pick another or upload your own later.",
        "feature": "review-and-arrange"
      }
    ],
    "launchIt": [
      "Use it as a free first look at every prospect before you pitch.",
      "Start client projects from a reviewed asset set instead of stock images.",
      "Pair it with Lead Finder, then move on to Personalizer or Video for a tailored demo.",
      "Check you have the right to use the images, and keep your own copies."
    ],
    "exercises": [
      "Easy: Run it on a site you know and list what it found. Success: you can name the logo, one photo and anything missed.",
      "Medium: Run it on a local business and remove three unusable images. Success: a clean set with the correct logo.",
      "Hard: Run it on three businesses and compare. Success: a short note on the best and worst site and how you would fix the weak one."
    ]
  },
  "personalizer": {
    "title": "Personalize One Page for Every Contact With Tokens",
    "summary": "Build a landing page or creative on a canvas, insert tokens like {{firstName}} and {{company}}, preview per contact and export standalone HTML.",
    "time": "~35 minutes",
    "problem": "You are doing outreach to 30 local businesses. A generic page gets ignored, but building 30 custom pages by hand is impossible. One page with tokens for name, company and offer can show each prospect their own details.",
    "concept": [
      "Personalizer is a canvas editor with elements: Heading, Text, Image, Button, Form, Video, Spacer and Container.",
      "Tokens like {{firstName}}, {{company}} and {{painPoint}} are replaced with a contact's details on preview or export.",
      "The Active Contact dropdown picks whose data fills the tokens; with none selected you see the base content.",
      "Canvas presets match the destination: Landing Page 1280x800, Email 600x800, Social Post 1080x1080, Story and Banner.",
      "The Personalization hub stores client profiles and an Asset Library you can reuse across studios.",
      "Save Canvas works only in this browser, so Export HTML doubles as your backup."
    ],
    "steps": [
      {
        "title": "Choose a canvas size and add a heading",
        "body": "Pick a preset such as Landing Page, then click Heading in the element palette to add it. Match the size to where the page will live.",
        "example": "Landing Page preset",
        "expect": "A 1280x800 canvas appears with a new Heading element.",
        "feature": "canvas-size"
      },
      {
        "title": "Write tokens into the heading and text",
        "body": "Select the heading and click a token chip or type the token yourself, then add a Text element and use {{company}} and {{painPoint}}. Tokens are replaced with a contact's details on preview or export.",
        "example": "Hi {{firstName}}, a quick idea for {{company}}",
        "expect": "The Properties panel lists the detected tokens in each element.",
        "feature": "tokens"
      },
      {
        "title": "Add your logo and a button",
        "body": "Add an Image element and use Upload image... for your logo, which is stored in your Asset Library. Add a Button with your offer in Link URL and style it in the Properties panel.",
        "example": "Link URL: your booking page",
        "expect": "A logo image and a styled button sit on the canvas, and the Properties panel shows their Source URL and Link URL.",
        "feature": "properties-panel"
      },
      {
        "title": "Create sample contacts in the hub",
        "body": "Open the Personalization hub at the bottom of the sidebar and create two or three client profiles with different names, companies and pain points. You will flip between them while previewing.",
        "example": "Ana at Bright Dental, pain point: no-shows",
        "expect": "Your profiles appear in the Active Contact dropdown.",
        "feature": "personalization-hub"
      },
      {
        "title": "Preview with each contact",
        "body": "Pick a contact in Active Contact and click Preview Personalized. Switch contacts and check every token fills in; if something is blank, add the missing field to that profile.",
        "example": "Preview with two different contacts",
        "expect": "The toast says \"Preview updated\" and the page shows each person's details.",
        "feature": "active-contact-and-preview"
      },
      {
        "title": "Save the canvas and export HTML",
        "body": "Click Save Canvas to keep your work in this browser, then Export HTML for a standalone page. If the window is blocked, allow popups for the site and click again.",
        "example": "Save Canvas, then Export HTML",
        "expect": "A new window opens with a page titled Personalized Page.",
        "feature": "export-html"
      }
    ],
    "launchIt": [
      "Sell a personalized outreach pack: one branded template plus an exported page per prospect.",
      "Use Discover from website (needs sign-in) to import a client's logo and photos so pages look like their brand.",
      "Offer refreshes with new offers by editing the base text once and re-exporting.",
      "Use only contact details people would expect you to have, and keep an HTML backup."
    ],
    "exercises": [
      "Easy: Build a Heading and Text with {{firstName}} and {{company}} and preview one contact. Success: the canvas shows their real name and company.",
      "Medium: Build a Landing Page and preview it with two contacts, then Export HTML for one. Success: the exported page shows correct details.",
      "Hard: Make three contacts with different pain points, a page using four tokens, and export all three. Success: three pages that each read as written for that person."
    ]
  }
};
