// Public legal pages (/privacy, /terms). DOM-free: used by the browser (mountLegalPage) and by the
// build (scripts/build-studio-guides.mjs), which prerenders them to static HTML for search engines.
//
// DRAFT: written from what the code does (see the research in the PR). It is not legal advice.
// Have a qualified lawyer review it before relying on it, especially refunds, liability limits,
// Hong Kong governing law, and data-protection wording for the EU, UK and California.
//
// Section body items: a string is a paragraph; { list: [...] } is a bulleted list.

export const LEGAL_CONTACT = 'support@smartvid.app';
export const LEGAL_OPERATOR = 'Smart Video AI Studio';
export const LEGAL_UPDATED = '2026-12-03';
export const LEGAL_UPDATED_LABEL = 'December 3, 2026';

const PRIVACY = {
  slug: 'privacy',
  title: 'Privacy Policy',
  description: 'How Smart Video AI Studio collects, uses, shares and protects your information, which providers process it, how long we keep it, and your choices.',
  intro: `This Privacy Policy explains what information ${LEGAL_OPERATOR} ("we", "us") collects when you use smartvid.app and our studios, why we collect it, who we share it with, and the choices you have. By using the service you agree to this policy.`,
  sections: [
    {
      id: 'who-we-are',
      heading: 'Who we are and how to contact us',
      body: [
        `${LEGAL_OPERATOR} operates smartvid.app, an online platform for creating, editing and publishing AI video and images. For any privacy question or request, email ${LEGAL_CONTACT}.`,
      ],
    },
    {
      id: 'what-we-collect',
      heading: 'Information we collect',
      body: [
        'We collect the following, depending on which features you use:',
        {
          list: [
            'Account information: your email address, name, password (handled by our sign-in provider, not stored by us in readable form), email verification codes, and a profile image if you add one. If you sign in with a social provider, that provider shares your basic profile with us.',
            'Purchase information: when you buy a plan, the payment is handled by Stripe. We receive confirmation of the purchase. We do not receive or store your full card number.',
            'Content you create or upload: prompts, images, video, audio, voice samples, scripts, storyboards, brand details, timeline projects, saved generations and your content library.',
            'Recordings: if you use the Recorder, Video Outreach or live-call features, your browser asks permission to use your camera, microphone or screen. Recordings stay in your browser until you choose to save or publish them.',
            'Contacts and leads: names, email addresses and other details you add or import for outreach, lead capture and personalized video pages, and business details found by Lead Finder from public sources.',
            'Viewer analytics for published videos and pages: plays, progress, clicks and heatmap events, device type, the website the visitor came from, a two-letter country code, and a random viewer identifier kept in the visitor’s browser storage. We do not store IP addresses for analytics; a salted hash of the IP address is used only to limit abuse.',
            'Technical information: browser and device data, pages used, errors, and usage of features, collected by us and our hosting and infrastructure providers.',
            'Notifications: if you turn on browser push alerts, we store the subscription details your browser gives us. If you receive our alert emails, we store your notification preferences.',
            'Messages to us: anything you send to support or through the Ask SmartVideo assistant.',
          ],
        },
      ],
    },
    {
      id: 'how-we-use',
      heading: 'How we use information',
      body: [
        {
          list: [
            'To provide the service: sign you in, run the studios, generate, store, render and publish your content, and show you your history.',
            'To process payments, deliver what you bought and handle refunds.',
            'To send service messages such as sign-in codes, lead and activity alerts, daily digests and important notices.',
            'To keep the service secure, prevent abuse and fraud, enforce our Terms, and fix problems.',
            'To improve the service, for example by understanding which features are used.',
            'To comply with law and respond to lawful requests.',
          ],
        },
        'We do not sell your personal information, and we do not use your content to train our own AI models.',
      ],
    },
    {
      id: 'ai-providers',
      heading: 'AI model providers and how your content reaches them',
      body: [
        'Most studios work by sending your prompts and files to an AI model provider, which returns the result. Which providers receive your content depends on the feature and model you choose:',
        {
          list: [
            'MuAPI (api.muapi.ai) is our main gateway for image, video, audio, voice and avatar models, including video models from several vendors and models that route to services such as HeyGen and ElevenLabs. Your prompts, images, video, audio and voice samples go to MuAPI and the model vendor behind it. Files can be uploaded directly from your browser or through our Supabase proxy.',
            'OpenAI processes text, scripts, structured outputs, text-to-speech, image generation and real-time voice for features such as the timeline assistant, Ask SmartVideo, Voice Director, the Personalizer and agent features. For Voice Director, your browser connects to OpenAI directly with your microphone audio.',
            'Anthropic and Google (Gemini) may process text for certain agent and personalization features if those providers are enabled on the service.',
            'Firecrawl may be used to read websites you point us at, for example to find brand assets or business details in the Personalizer and Lead Finder.',
            'VideoDB may process video you send to it if you add your own VideoDB key.',
            'Stock media search terms you enter are sent to Pexels and Pixabay.',
            'Lead Finder queries public map and business data (OpenStreetMap services) and may read the public websites of businesses for contact details, respecting their robots.txt.',
            'Profile lookup features can look up public information about a named person, such as public usernames, GitHub and website information, and summarize it with an AI model. Use these only for lawful purposes and in line with our Terms.',
          ],
        },
        'Each provider handles data under its own terms and privacy policy, and we do not control how they use it. Do not upload content you are not allowed to share with them. If a provider is not enabled on the service, none of your content goes to it.',
      ],
    },
    {
      id: 'service-providers',
      heading: 'Other service providers',
      body: [
        'We use these providers to run the service. They process information on our behalf or provide the infrastructure:',
        {
          list: [
            'Clerk: sign-in, accounts, sessions and plan entitlements.',
            'Stripe: payment processing.',
            'Supabase: our database, file storage, real-time messaging and backend functions.',
            'Netlify: website hosting, serverless functions and edge functions.',
            'Beam: hosting for the SmartWarmupAI email service backend.',
            'Resend: sending alert and digest emails to account owners and administrators.',
            'Cloudflare Turnstile: bot protection on lead forms.',
            'Google STUN servers and Supabase Realtime: connecting live video calls.',
            'Hugging Face: downloading open model files that run in your browser.',
            'MailerLite and Kit: only if you connect your own account to send contacts there.',
          ],
        },
        'We may also share information if we are required to by law, to protect rights and safety, or in connection with a merger, sale or reorganization of the business.',
      ],
    },
    {
      id: 'api-keys',
      heading: 'Your API keys',
      body: [
        'Some features work with your own API keys (for example MuAPI, OpenAI, VideoDB, Pexels or Pixabay). Keys you enter are stored in your browser’s local storage on your device. They are lightly obfuscated, which is not encryption, so do not enter them on a shared or untrusted computer. Our servers use your key only for the request you make and do not log or store it.',
        'One optional exception: if you turn on scheduled social publishing and explicitly consent, we store your MuAPI key on our servers, encrypted, so posts can publish while your browser is closed. You can delete it at any time.',
      ],
    },
    {
      id: 'cookies',
      heading: 'Cookies and browser storage',
      body: [
        'Our sign-in provider sets cookies that keep you signed in and secure. We use your browser’s local storage for settings, drafts, history, brand data, contacts and API keys so the app works without a round trip to a server. We do not run third-party advertising or analytics trackers on smartvid.app.',
        'If you publish a page and add your own tracking pixels (for example Google Analytics or Meta), those are your tools and you are responsible for them and for any consent your visitors need.',
        'For viewer analytics on published videos, we honor Do Not Track and Global Privacy Control signals and stop collecting. A visitor can also choose reduced collection with the consent setting of the page.',
      ],
    },
    {
      id: 'retention',
      heading: 'How long we keep information',
      body: [
        {
          list: [
            'Account and content data: kept while your account is active, and deleted or de-identified within a reasonable time after you ask us to delete it, except where we must keep it for legal, tax, fraud-prevention or dispute reasons.',
            'Raw viewer session and event data for published videos: deleted after 90 days. Daily aggregate statistics are kept, and daily viewer records for 400 days.',
            'Lead Finder discovery jobs: each job is set to expire after 7 days. Until an expired job is cleaned up it can stay in storage, and you can ask us to delete it at any time.',
            'Payment records: kept as long as needed for accounting and legal obligations, by us and by Stripe.',
            'Backups and logs may keep data for a short additional period before they are overwritten.',
          ],
        },
      ],
    },
    {
      id: 'your-rights',
      heading: 'Your rights and choices',
      body: [
        `Depending on where you live, you may have the right to access, correct, delete, export or restrict the use of your personal information, to object to certain uses, and to withdraw consent. To make a request, email ${LEGAL_CONTACT} from the address on your account. We may need to verify who you are first.`,
        'You can also delete content you created inside the app, turn off push notifications in your browser, remove stored API keys in Settings, and clear your browser storage.',
        'If you are in the EU, UK or a similar region, you may lodge a complaint with your local data protection authority. California residents have the rights described in California privacy law, including to know, delete and correct, and not to be discriminated against for exercising them. We do not sell or share personal information for cross-context advertising.',
      ],
    },
    {
      id: 'people-you-contact',
      heading: 'If you use the service to reach other people',
      body: [
        'If you add contacts, send outreach, publish personalized pages or collect leads, you decide what is collected about those people and why. For that data you are responsible for having a lawful basis, giving notices, honoring opt-outs and following laws such as CAN-SPAM, GDPR, PECR and CASL. We process that data for you to provide the service. Video Outreach does not send emails from our servers; you copy, send or export them yourself.',
      ],
    },
    {
      id: 'transfers-security',
      heading: 'International transfers and security',
      body: [
        'Our providers operate in several countries, including the United States, so your information may be processed outside the country where you live. We rely on appropriate safeguards where the law requires them.',
        'We use reasonable technical and organizational measures such as encrypted connections, row-level access controls on our database and encryption of sensitive stored credentials. No online service is completely secure, so we cannot guarantee absolute security.',
      ],
    },
    {
      id: 'children',
      heading: 'Children',
      body: [
        'The service is not directed to children under 13 (or the higher age required by law where you live), and we do not knowingly collect their personal information. If you believe a child has given us information, contact us and we will delete it.',
      ],
    },
    {
      id: 'changes',
      heading: 'Changes to this policy',
      body: [
        `We may update this policy. When we do, we change the date at the top. If a change is significant, we will give additional notice, for example by email or in the app. This version is dated ${LEGAL_UPDATED_LABEL}.`,
      ],
    },
    {
      id: 'contact',
      heading: 'Contact',
      body: [`Questions, requests or complaints about privacy: ${LEGAL_CONTACT}.`],
    },
  ],
};

const TERMS = {
  slug: 'terms',
  title: 'Terms of Service',
  description: 'The terms that apply when you use Smart Video AI Studio: plans, refunds, acceptable use, your content, third-party providers, liability and governing law.',
  intro: `These Terms of Service ("Terms") are an agreement between you and ${LEGAL_OPERATOR} ("we", "us") that governs your use of smartvid.app and our studios, tools and related services (the "Service"). By creating an account, buying a plan or using the Service you agree to these Terms. If you do not agree, do not use the Service.`,
  sections: [
    {
      id: 'the-service',
      heading: 'The Service',
      body: [
        'The Service provides AI tools for generating, editing, upscaling, branding, publishing and automating image and video content, along with outreach, lead and page tools. Many features are powered by third-party AI model providers. We may add, change, replace or retire features, models and providers over time.',
      ],
    },
    {
      id: 'accounts',
      heading: 'Accounts',
      body: [
        'You must provide accurate information, keep your sign-in details secure, and are responsible for activity under your account. You must be at least 18, or the age of majority where you live, to buy a plan, and you may not use the Service if you are under 13. Tell us at once if you suspect unauthorized use.',
      ],
    },
    {
      id: 'plans-and-payment',
      heading: 'Plans and payment',
      body: [
        'We offer paid plans, including a one-time Lifetime plan and a one-time Whitelabel Pro plan. Prices, features and what is included are shown on our website at the time of purchase. Payments are processed by Stripe, and you authorize the charge when you purchase.',
        '"Lifetime" means access for the life of the Service, not for your lifetime and not for a fixed number of years. We will keep the Service available for as long as we operate it. Features, models and providers may change, and updates are provided at our discretion. If we permanently discontinue the Service, we will give reasonable notice.',
        'Taxes may apply. You are responsible for any taxes and fees on your purchase, other than taxes on our income.',
      ],
    },
    {
      id: 'your-provider-costs',
      heading: 'Your own provider keys and costs',
      body: [
        'Many studios run on your own account with a model provider (for example MuAPI or OpenAI) using an API key you supply. Charges from those providers are separate from what you pay us, are billed by them under their terms, and are not covered by our refund policy. You are responsible for your keys and for the usage and costs under them.',
      ],
    },
    {
      id: 'refunds',
      heading: 'Refunds',
      body: [
        `Orders of $197 or more, including the Lifetime plan and the Whitelabel Pro plan, can be refunded in full if you ask within 7 days of purchase. Orders of less than $197 can be refunded if you ask within 10 days of purchase. To request a refund, email ${LEGAL_CONTACT} from the address on your account, with your order details.`,
        'After that period, purchases are final, except where the law gives you a right to a refund that we cannot exclude. Charges by third-party providers (see above) are not refundable by us. If we refund a purchase, access to the paid features may end.',
      ],
    },
    {
      id: 'acceptable-use',
      heading: 'Acceptable use',
      body: [
        'You agree not to use the Service to:',
        {
          list: [
            'break the law or infringe anyone’s rights, including copyright, trademark, privacy and publicity rights;',
            'create or share content that sexualizes minors, promotes violence or hate, harasses, or is otherwise unlawful or harmful;',
            'create deceptive impersonations or deepfakes of real people, or make a person appear to say or do something they did not, without their clear, informed consent and without making the content’s nature clear where the law or the context requires it;',
            'clone a voice, or swap or animate a face, of anyone who has not consented, or to defraud, mislead or defame anyone;',
            'send spam, or contact people in breach of anti-spam, marketing and privacy laws (for example CAN-SPAM, GDPR, PECR and CASL), or ignore opt-out requests;',
            'collect or scrape data in breach of a site’s terms or the law, or look up information about a person for stalking, harassment, discrimination or any unlawful purpose;',
            'upload content you do not have the right to use, or content that contains malware;',
            'interfere with, probe or overload the Service, bypass limits or security, or access it by automated means we have not approved;',
            'resell, share or sublicense access to the Service except as allowed by your plan; or',
            'use the Service in a way that breaches a model provider’s usage policy.',
          ],
        },
        'We may remove content and suspend or end access if we reasonably believe you have breached these rules or the law.',
      ],
    },
    {
      id: 'your-content',
      heading: 'Your content and the outputs',
      body: [
        'You keep the ownership you have in the content you upload and in the outputs you generate. You grant us a limited, worldwide licence to host, process, transmit and display your content only as needed to operate, secure and improve the Service for you, and to send it to the providers you choose to use. We do not use your content to train our own AI models.',
        'You are responsible for your content and for your use of the outputs. You promise you have the rights and any consents you need (including from people who appear or speak in it). AI outputs can be wrong, similar to other outputs, or unsuitable, so review them before you use them. Your right to use outputs commercially is subject to the terms of the model provider that produced them and to applicable law.',
      ],
    },
    {
      id: 'whitelabel',
      heading: 'Whitelabel Pro and reselling',
      body: [
        'The Whitelabel Pro plan lets you present the Service to your own clients under your branding, within the features and limits described when you buy it. You may not sublicense, resell or transfer access to the Service itself, or let others use your account, beyond what that plan expressly allows. You are responsible for your clients, for their content and for their compliance with these Terms, and you must have your own agreements and privacy notices with them.',
      ],
    },
    {
      id: 'third-parties',
      heading: 'Third-party services and open-source software',
      body: [
        'The Service relies on third-party services (such as AI model providers, payment, sign-in, hosting and email providers). They are governed by their own terms, we are not responsible for them, and they may change or stop. Parts of the Service include open-source software under their own licences, listed in the project’s third-party notices. Those licences apply to those parts, and nothing in these Terms limits your rights under them.',
      ],
    },
    {
      id: 'intellectual-property',
      heading: 'Our intellectual property',
      body: [
        'The Service, its design, software, branding and documentation, apart from your content and open-source components, belong to us or our licensors. We give you a limited, non-exclusive, non-transferable right to use the Service under these Terms. Do not copy, reverse engineer or build a competing service from it, except where the law allows.',
        `If you believe content on the Service infringes your rights, email ${LEGAL_CONTACT} with the details and we will review it.`,
      ],
    },
    {
      id: 'disclaimers',
      heading: 'Disclaimers',
      body: [
        'The Service is provided "as is" and "as available". To the extent the law allows, we do not promise that it will be uninterrupted, error-free, secure or suited to your purpose, or that any output will be accurate, lawful or free of third-party claims. We are not responsible for the actions or availability of third-party providers. Nothing here excludes rights you have under law that cannot be excluded.',
      ],
    },
    {
      id: 'liability',
      heading: 'Limitation of liability',
      body: [
        'To the extent the law allows, we are not liable for indirect, incidental, special, consequential or punitive damages, or for lost profits, revenue, data or goodwill, arising from your use of the Service. Our total liability for any claim relating to the Service is limited to the amount you paid us for the Service in the 12 months before the claim arose. These limits do not apply to liability that cannot be limited by law.',
      ],
    },
    {
      id: 'indemnity',
      heading: 'Your responsibility for claims',
      body: [
        'You will defend and compensate us against claims, losses and costs (including reasonable legal fees) arising from your content, your use of the Service in breach of these Terms or the law, or your clients’ use of it.',
      ],
    },
    {
      id: 'termination',
      heading: 'Suspension and termination',
      body: [
        'You can stop using the Service at any time. We may suspend or end your access if you breach these Terms or the law, if required to protect the Service or others, or if we discontinue the Service. Sections that by their nature should survive termination, including those on content, payment, disclaimers, liability and governing law, survive it. Refund rights are as set out above.',
      ],
    },
    {
      id: 'governing-law',
      heading: 'Governing law and disputes',
      body: [
        'These Terms and any dispute arising from them or from the Service are governed by the laws of Hong Kong. The courts of Hong Kong have exclusive jurisdiction, except that nothing prevents you from relying on mandatory consumer protections of the place where you live, or either of us from seeking urgent relief from any competent court.',
      ],
    },
    {
      id: 'changes',
      heading: 'Changes to these Terms',
      body: [
        `We may update these Terms. We will change the date at the top and, for significant changes, give additional notice. If you keep using the Service after a change takes effect, you accept the new Terms. This version is dated ${LEGAL_UPDATED_LABEL}.`,
      ],
    },
    {
      id: 'contact',
      heading: 'Contact',
      body: [`Questions about these Terms: ${LEGAL_CONTACT}.`],
    },
  ],
};

const withMeta = (p) => ({ ...p, operator: LEGAL_OPERATOR, updated: LEGAL_UPDATED, updatedLabel: LEGAL_UPDATED_LABEL });
export const LEGAL_PAGES = { privacy: withMeta(PRIVACY), terms: withMeta(TERMS) };
export const LEGAL_SLUGS = Object.keys(LEGAL_PAGES);
export const getLegalPage = (slug) => LEGAL_PAGES[slug] || null;
