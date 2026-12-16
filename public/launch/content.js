/* SmartVideo AI launch funnel: page content (PLACEHOLDER COPY).
   Edit headlines, bullets and FAQ here. Use *asterisks* around words to get the gradient italic emphasis.
   Tokens like {pro} {bundle} {days} {code} {total} {save} are filled from config.js, so prices never drift.
   Section types are rendered by launch.js. */
window.LAUNCH_CONTENT = {

  /* ======================= FRONT-END SALES PAGE: /launch/ ======================= */
  fe: {
    title: 'SmartVideo AI | One-Time Launch Offer',
    desc: 'Turn one sentence into finished videos, images, voiceovers and avatars. Launch pricing, one payment, 14-day money-back guarantee.',
    theme: 't-fe',
    sections: [
      { t: 'urgency', text: 'Launch pricing ends in' },
      { t: 'hero', eyebrow: 'Launch special, one-time payment',
        h1: 'Describe it once. Get *finished videos, images and voiceovers* back.',
        sub: 'SmartVideo AI is the studio that makes video, graphics, voices and avatars from a single sentence. No editing skills. No tool-juggling.',
        video: true, poster: 'video',
        cta: { text: 'Get instant access', link: 'buyFe', price: 'fe', was: 'feWas' },
        note: '{days}-day money-back guarantee. No download required.', badges: true,
        stats: [{ n: 35, suf: '', l: 'Creative studios' }, { n: 200, suf: '+', l: 'AI models' }, { n: 60, suf: '+', l: 'AI features' }] },
      { t: 'steps', eyebrow: 'How it works', title: 'Connect. Describe. *Create.*', sub: 'Three steps from idea to finished work.',
        items: [
          { h: 'Open your studio', p: 'Sign in and pick what you want to make: a video, a poster, a voiceover or a whole campaign.' },
          { h: 'Describe it in plain words', p: 'Type the result you want, or paste a link or a photo. Placeholder copy: replace with your own explanation.' },
          { h: 'Get finished work, then refine it', p: 'Review the result, ask for changes in the same chat, and download or publish when you are happy.' }
        ] },
      { t: 'rail', eyebrow: 'What will you create first?', title: 'One studio, *every kind of content.*' },
      { t: 'bento', eyebrow: 'Inside SmartVideo AI', title: 'Everything you need, *in one place.*',
        items: [
          { h: 'Videos from text', p: 'Turn a sentence, an image or a clip into a finished video.', icon: 'play', c: 'var(--cyan)', span: 3 },
          { h: 'Images and posters', p: 'Ads, thumbnails, product shots and social graphics.', icon: 'image', c: 'var(--purple)', span: 3 },
          { h: 'Talking avatars', p: 'Presenters that speak your script.', icon: 'users', c: 'var(--emerald)', span: 2 },
          { h: 'Voice and music', p: 'Voiceovers, soundtracks and effects.', icon: 'mic', c: 'var(--yellow)', span: 2 },
          { h: 'Edit and upscale', p: 'Remove, reframe and sharpen in one click.', icon: 'brush', c: 'var(--pink)', span: 2 },
          { h: 'Brand kits and campaigns', p: 'Save your logo, colors and fonts so everything stays on-brand.', icon: 'layers', c: 'var(--lime)', span: 6 }
        ] },
      { t: 'demo', eyebrow: 'See it work', title: 'Watch a brief *become a campaign.*', sub: 'A scripted preview of the real studios.' },
      { t: 'quotes', eyebrow: 'Placeholder testimonials', title: 'What early users *say.*',
        items: [
          { q: 'Placeholder testimonial. Replace with a real customer quote about the results they got.', n: 'Customer name', r: 'Role or business' },
          { q: 'Placeholder testimonial. Keep it specific: what they made and how long it took.', n: 'Customer name', r: 'Role or business' },
          { q: 'Placeholder testimonial. Add a photo and a link to the full story if you have one.', n: 'Customer name', r: 'Role or business' }
        ] },
      { t: 'price', eyebrow: 'Launch offer', title: 'Get SmartVideo AI for *one low payment.*', sub: 'Launch pricing ends when the timer hits zero.',
        was: 'feWas', price: 'fe', bullets: ['All creative studios', 'Starter credits included', 'Commercial license', 'Brand kits', 'Free updates', 'Priority support'],
        cta: { text: 'Get instant access', link: 'buyFe' }, note: 'One-time payment. No subscription.' },
      { t: 'guarantee' },
      { t: 'faq', eyebrow: 'FAQ', title: 'Questions *answered.*',
        items: [
          { q: 'Do I need editing or design skills?', a: 'No. You describe what you want in plain words and SmartVideo AI makes it. Placeholder answer.' },
          { q: 'Is this a subscription?', a: 'The launch offer is a one-time payment. Placeholder: confirm your real terms, including credits and any monthly options.' },
          { q: 'Can I use the results commercially?', a: 'Yes, a commercial license is included. Placeholder: confirm the exact license wording.' },
          { q: 'What if it is not for me?', a: 'You are covered by a {days}-day money-back guarantee. Placeholder: confirm your refund terms.' },
          { q: 'What do I need to get started?', a: 'A web browser. Nothing to download or install.' }
        ] },
      { t: 'final', title: 'Ready to make your *first video?*', cta: { text: 'Get instant access', link: 'buyFe' } }
    ]
  },

  /* ======================= UPGRADE 1: /launch/pro/ ======================= */
  pro: {
    title: 'SmartVideo AI Pro Unlimited | One-Time Upgrade',
    desc: 'Double your creation credits, unlock 200+ pro workflows and remove the limits. One-time upgrade offer.',
    theme: 't-pro',
    sections: [
      { t: 'urgency', text: 'One-time upgrade offer. Your order is almost complete.', plain: true },
      { t: 'hero', eyebrow: 'Step 2 of 5, one-time upgrade',
        h1: 'You unlocked the studio. Now *remove the limits.*',
        sub: 'Double your credits, unlock 200+ pro workflows and automate the repetitive work.',
        video: true, poster: 'videotools',
        cta: { text: 'Yes! Upgrade me to Pro Unlimited', link: 'buyPro', price: 'pro' }, nothanks: true,
        note: 'One-time payment. {days}-day money-back guarantee.',
        stats: [{ n: 2, suf: 'x', l: 'Creation credits' }, { n: 200, suf: '+', l: 'Pro workflows' }, { n: 20, suf: '', l: 'Jobs per batch' }, { n: 5, suf: 'x', l: 'Cloud storage' }] },
      { t: 'compare', eyebrow: 'You will hit a ceiling', title: 'The more you create, *the faster you hit your limits.*', sub: 'Placeholder comparison: replace the rows with your real plan limits.',
        cols: ['Included now', 'With Pro Unlimited'],
        rows: [['Creation credits', '2,500', '5,000'], ['Saved brand kits', '3', 'Unlimited'], ['Cloud storage', '10 GB', '50 GB'], ['Batch size', '1 job at a time', '20 jobs at once'], ['Workflows', 'Standard set', '200+ pro workflows']] },
      { t: 'receipt', eyebrow: 'The cost of repeating work', title: 'Think about what *repetitive production* costs you.',
        lines: [['Setting up 20 individual jobs', '3h 20m'], ['Rebuilding 8 repeat workflows', '2h'], ['Preparing 4 brand briefs again', '40m']], total: ['Total manual setup time', '6 hours'], foot: 'At $25 an hour, that is $150 of time in one example month. Placeholder figures.' },
      { t: 'bento', eyebrow: 'What you unlock', title: 'Powerful reasons *to go Pro.*',
        items: [
          { h: 'An extra 2,500 credits', p: 'Create more videos, graphics and audio every month.', icon: 'bolt', c: 'var(--lime)', span: 2 },
          { h: '200+ pro workflows', p: 'Ready-made production recipes for ads, launches and client work.', icon: 'layers', c: 'var(--cyan)', span: 2 },
          { h: 'Unlimited brand kits', p: 'Add every brand you work with.', icon: 'brush', c: 'var(--purple)', span: 2 },
          { h: 'Batch and schedule', p: 'Queue up to 20 jobs, or schedule recurring production.', icon: 'clock', c: 'var(--emerald)', span: 3 },
          { h: '50 GB cloud storage', p: 'Five times the space for finished work.', icon: 'cloud', c: 'var(--pink)', span: 3 }
        ] },
      { t: 'price', eyebrow: 'Upgrade offer', title: 'Unlock all of this for *one payment.*', sub: 'This price is only available on this page.',
        price: 'pro', bullets: ['2x creation credits', '200+ pro workflows', 'Unlimited brand kits', 'Batch jobs and scheduling', '50 GB cloud storage'],
        cta: { text: 'Yes! Upgrade me to Pro Unlimited', link: 'buyPro' }, note: 'One-time payment. {days}-day money-back guarantee.', nothanks: true },
      { t: 'faq', eyebrow: 'FAQ', title: 'Pro Unlimited, *explained.*',
        items: [
          { q: 'Does Pro replace my first purchase?', a: 'No. Pro upgrades your existing account. Placeholder answer.' },
          { q: 'Is video generation unlimited?', a: 'Placeholder: say exactly what is unlimited and what still uses credits.' },
          { q: 'Can I add Pro later?', a: 'Placeholder: confirm whether this price is one-time only.' }
        ] },
      { t: 'guarantee' }
    ]
  },

  /* ======================= UPGRADE 2: /launch/max/ ======================= */
  max: {
    title: 'SmartVideo AI Max | One-Time Upgrade',
    desc: 'Connect your favorite apps to SmartVideo AI and let your AI handle the busywork. One-time upgrade offer.',
    theme: 't-max',
    sections: [
      { t: 'urgency', text: 'Your order is almost complete. One more offer.', plain: true },
      { t: 'hero', eyebrow: 'Step 3 of 5, one-time upgrade',
        h1: 'Connect all your favorite apps and *let your AI do the busywork.*',
        sub: 'Run email campaigns, update spreadsheets, manage projects and send alerts, all from one conversation.',
        video: true, poster: 'brand',
        cta: { text: 'Yes! Upgrade me to Max', link: 'buyMax', price: 'max' }, nothanks: true,
        note: 'One-time payment. {days}-day money-back guarantee.' },
      { t: 'steps', eyebrow: 'Think about it', title: 'What if all your apps could *work together, just by asking?*', sub: 'Placeholder example flow.',
        items: [
          { h: 'You ask once', p: '"Create a promo video, prepare the email campaign, update the tracking sheet and message the team when it is ready."' },
          { h: 'SmartVideo makes the work', p: 'Your video, graphics and copy are created in the studio.' },
          { h: 'Your apps do their part', p: 'The email tool, spreadsheet and chat app are updated, with your approval where needed.' }
        ] },
      { t: 'bento', eyebrow: 'Unlocks a whole new world', title: 'Your tools, *working better together.*',
        items: [
          { h: 'Email marketing tools', p: 'Prepare campaigns and send approved emails.', icon: 'mail', c: 'var(--purple)', span: 2 },
          { h: 'Productivity apps', p: 'Create tasks, save briefs and organize projects.', icon: 'doc', c: 'var(--cyan)', span: 2 },
          { h: 'Spreadsheets', p: 'Save campaign details and update records without copying.', icon: 'grid', c: 'var(--emerald)', span: 2 },
          { h: 'Chat and alerts', p: 'Send finished files and updates to your team.', icon: 'chat', c: 'var(--pink)', span: 3 },
          { h: 'Automation platforms', p: 'Connect thousands of apps through the automation tools you already use.', icon: 'link', c: 'var(--yellow)', span: 3 },
          { h: 'Bring your own AI tools', p: 'Connect compatible voice, avatar and video providers with your own keys.', icon: 'bolt', c: 'var(--lime)', span: 6 }
        ] },
      { t: 'price', eyebrow: 'Upgrade offer', title: 'Unlock Max for *one payment.*', sub: 'This price is only available on this page.',
        price: 'max', bullets: ['Direct integrations in 5 categories', 'Automation platform connections', 'Chat and alert delivery', 'Bring your own AI tools'],
        cta: { text: 'Yes! Upgrade me to Max', link: 'buyMax' }, note: 'One-time payment. {days}-day money-back guarantee.', nothanks: true },
      { t: 'faq', eyebrow: 'FAQ', title: 'Max, *explained.*',
        items: [
          { q: 'Which apps are supported?', a: 'Placeholder: list the exact integrations you ship. Do not list anything that is not live.' },
          { q: 'Do I need my own accounts?', a: 'Placeholder: say which integrations need the customer\'s own accounts or keys.' }
        ] },
      { t: 'guarantee' }
    ]
  },

  /* ======================= UPGRADE 3: /launch/agency/ ======================= */
  agency: {
    title: 'SmartVideo AI Agency | One-Time Upgrade',
    desc: 'Turn SmartVideo AI into your own creative agency: client accounts, brand kits, credit budgets and white-label pages.',
    theme: 't-agency',
    sections: [
      { t: 'urgency', text: 'One-time upgrade offer. Your order is almost complete.', plain: true },
      { t: 'hero', eyebrow: 'Step 4 of 5, one-time upgrade',
        h1: 'Turn SmartVideo AI into *your own creative agency.*',
        sub: 'Create videos, websites and monthly content for paying clients, with their own brand kits, projects and credit budgets, all from one dashboard.',
        video: true, poster: 'commercial',
        cta: { text: 'Yes! Unlock my Agency', link: 'buyAgency', price: 'agency' }, nothanks: true,
        note: 'One-time payment. {days}-day money-back guarantee.',
        pills: ['Unlimited clients', 'White-label pages', 'Content packs', 'Agency starter kit'] },
      { t: 'bento', eyebrow: 'Think about the businesses around you', title: 'Imagine running *your own creative agency.*', sub: 'Placeholder audiences: replace with your best-fit customers.',
        items: [
          { h: 'Restaurants', p: 'Need promotional videos.', icon: 'play', c: 'var(--yellow)', span: 2 },
          { h: 'Real estate agents', p: 'Need listing content.', icon: 'image', c: 'var(--cyan)', span: 2 },
          { h: 'Coaches', p: 'Need websites and social posts.', icon: 'users', c: 'var(--purple)', span: 2 },
          { h: 'Local shops', p: 'Need fresh marketing every month.', icon: 'layers', c: 'var(--emerald)', span: 6 }
        ] },
      { t: 'bento', eyebrow: 'Everything you need', title: 'To manage clients *and grow your agency.*',
        items: [
          { h: 'Unlimited client accounts', p: 'Add as many clients as you need and manage them from one dashboard.', icon: 'users', c: 'var(--cyan)', span: 3 },
          { h: 'Your own agency dashboard', p: 'See every client\'s projects, brand kit and credit usage in one place.', icon: 'grid', c: 'var(--indigo)', span: 3 },
          { h: 'Separate brand kit per client', p: 'Logos, colors, fonts and products stay consistent.', icon: 'brush', c: 'var(--purple)', span: 2 },
          { h: 'Monthly credit budgets', p: 'Set limits per client and approve jobs before they exceed them.', icon: 'chart', c: 'var(--pink)', span: 2 },
          { h: 'White-label pages', p: 'Present work on pages under your own brand.', icon: 'link', c: 'var(--emerald)', span: 2 }
        ] },
      { t: 'receipt', eyebrow: 'The math', title: 'What if your next client *paid for the whole upgrade?*',
        lines: [['One client, one monthly content pack', '$300'], ['Agency upgrade (one time)', '${agency}']], total: ['A single client could cover it', 'Placeholder'], foot: 'Illustrative example only. Replace with your own pricing guidance. Results are not guaranteed.' },
      { t: 'price', eyebrow: 'Upgrade offer', title: 'Unlock Agency for *one payment.*', sub: 'This price is only available on this page.',
        price: 'agency', bullets: ['Unlimited client accounts', 'Agency dashboard', 'Brand kit per client', 'Monthly credit budgets', 'White-label pages', 'Agency starter kit'],
        cta: { text: 'Yes! Unlock my Agency', link: 'buyAgency' }, note: 'One-time payment. {days}-day money-back guarantee.', nothanks: true },
      { t: 'faq', eyebrow: 'FAQ', title: 'Agency, *explained.*',
        items: [
          { q: 'Can I sell the work I create?', a: 'Placeholder: confirm the agency and commercial license wording.' },
          { q: 'Do my clients need accounts?', a: 'Placeholder: describe how client access and approvals work.' }
        ] },
      { t: 'guarantee' }
    ]
  },

  /* ======================= UPGRADE 4: /launch/teams/ ======================= */
  teams: {
    title: 'SmartVideo AI Teams | One-Time Upgrade',
    desc: 'Give your team their own SmartVideo AI logins with shared brand kits, workflows, roles and credit limits.',
    theme: 't-teams',
    sections: [
      { t: 'urgency', text: 'Last offer. Your order is almost complete.', plain: true },
      { t: 'hero', eyebrow: 'Step 5 of 5, one-time upgrade',
        h1: 'Now *your whole team* can create with SmartVideo AI.',
        sub: 'Give up to 25 people their own login so your team, partners and collaborators can create together.',
        video: true, poster: 'content-library',
        cta: { text: 'Yes! Give my team access', link: 'buyTeams', price: 'teams' }, nothanks: true,
        note: 'One-time payment. {days}-day money-back guarantee.',
        stats: [{ n: 25, suf: '', l: 'Team seats' }, { n: 3, suf: '', l: 'Roles' }, { n: 0, suf: '', l: 'Passwords shared' }] },
      { t: 'bento', eyebrow: 'Imagine 25 people', title: 'What could you get done *with 25 people using it together?*',
        items: [
          { h: 'Your designer creates the graphics', p: 'Using the shared brand kit.', icon: 'brush', c: 'var(--yellow)', span: 2 },
          { h: 'Your editor works on the videos', p: 'In the same shared project library.', icon: 'play', c: 'var(--cyan)', span: 2 },
          { h: 'Your VA prepares the content', p: 'And you review everything from one dashboard.', icon: 'doc', c: 'var(--pink)', span: 2 }
        ] },
      { t: 'bento', eyebrow: 'Stay in control', title: 'Give everyone the tools they need *while you stay in control.*',
        items: [
          { h: 'Three team roles', p: 'Admin, Creator and Viewer.', icon: 'lock', c: 'var(--yellow)', span: 2 },
          { h: 'Shared brand kits and workflows', p: 'Everyone starts from the same on-brand setup.', icon: 'layers', c: 'var(--cyan)', span: 2 },
          { h: 'Individual credit limits', p: 'Set a spending cap per person.', icon: 'chart', c: 'var(--pink)', span: 2 },
          { h: 'Approvals and review', p: 'Check work before it goes out.', icon: 'shield', c: 'var(--emerald)', span: 3 },
          { h: 'Activity tracking', p: 'See who is working on what.', icon: 'clock', c: 'var(--purple)', span: 3 }
        ] },
      { t: 'price', eyebrow: 'Upgrade offer', title: 'Give your team access for *one payment.*', sub: 'This price is only available on this page.',
        price: 'teams', bullets: ['25 team seats', 'Individual logins', 'Admin, Creator and Viewer roles', 'Shared brand kits and workflows', 'Per-person credit limits'],
        cta: { text: 'Yes! Give my team access', link: 'buyTeams' }, note: 'One-time payment. {days}-day money-back guarantee.', nothanks: true },
      { t: 'faq', eyebrow: 'FAQ', title: 'Teams, *explained.*',
        items: [
          { q: 'Do team members need their own purchase?', a: 'Placeholder: describe how seats and shared credits work.' },
          { q: 'Can friends and family join?', a: 'Placeholder: confirm what is allowed within the seat limit.' }
        ] },
      { t: 'guarantee' }
    ]
  },

  /* ======================= BUNDLE: /launch/bundle/ ======================= */
  bundle: {
    title: 'SmartVideo AI Bundle | Every Upgrade, One Deal',
    desc: 'Get every SmartVideo AI upgrade, every feature and every bonus in one bundle at a big discount.',
    theme: 't-bundle',
    sections: [
      { t: 'urgency', text: 'Bundle pricing ends in', coupon: true },
      { t: 'hero', eyebrow: 'Bundle, every upgrade in one deal',
        h1: 'Get every upgrade, every feature and *every bonus* for 50% off.',
        sub: 'Unlock Pro Unlimited, Max, Agency and Teams together, with bonuses, in one go. Total value ${total}.',
        video: true, poster: 'video',
        cta: { text: 'Get the SmartVideo AI bundle', link: 'buyBundle', price: 'bundle' },
        note: 'Or split it into {payments} easy payments of ${payment}. {days}-day money-back guarantee.',
        pills: ['All upgrades included', 'Exclusive bonuses', 'One-time payment'] },
      { t: 'chapters', eyebrow: 'Webinar replay', title: 'Short on time? *Jump to a moment.*', sub: 'Placeholder chapters: match them to your replay.',
        items: [['0:00', 'Welcome and intro'], ['30:00', 'Live demo'], ['1:00:00', 'Bundle walkthrough'], ['1:45:00', 'The offer'], ['2:30:00', 'Q&A']] },
      { t: 'bento', eyebrow: 'Why the bundle', title: 'The smart creator\'s choice, *everything now.*',
        items: [
          { h: 'No upgrade limits', p: 'Get Pro, Max, Agency and Teams in one complete package.', icon: 'infinity', c: 'var(--lime)', span: 2 },
          { h: 'No future upgrade FOMO', p: 'Unlock the full SmartVideo AI experience without wondering what you missed.', icon: 'shield', c: 'var(--cyan)', span: 2 },
          { h: 'No buying one by one', p: 'One bundle price instead of five separate purchases.', icon: 'layers', c: 'var(--purple)', span: 2 }
        ] },
      { t: 'stack', eyebrow: 'Here is everything', title: 'You unlock *with the bundle today.*',
        extras: [['2,500 creation credits unlocked instantly', 0], ['All included workflows, training and bonuses', 0], ['Commercial license included', 0]] },
      { t: 'bento', eyebrow: 'Bonuses', title: 'Plus *launch bonuses.*', sub: 'Placeholder bonuses: replace with your real list and values.',
        items: [
          { h: 'Bonus 1 (placeholder)', p: 'Describe what it is and why it matters. Worth $97.', icon: 'star', c: 'var(--yellow)', span: 2 },
          { h: 'Bonus 2 (placeholder)', p: 'Describe what it is and why it matters. Worth $67.', icon: 'star', c: 'var(--pink)', span: 2 },
          { h: 'Bonus 3 (placeholder)', p: 'Describe what it is and why it matters. Worth $47.', icon: 'star', c: 'var(--cyan)', span: 2 }
        ] },
      { t: 'price', eyebrow: 'Bundle offer', title: 'Everything for *one price.*', sub: 'Use code {code} for {coupon}.',
        was: 'worthTotal', price: 'bundle', bullets: ['SmartVideo AI', 'Pro Unlimited', 'Max Integrations', 'Agency', 'Teams', 'All launch bonuses'],
        cta: { text: 'Get the SmartVideo AI bundle', link: 'buyBundle' }, note: 'One-time payment. {days}-day money-back guarantee.',
        alt: { text: 'Prefer {payments} payments of ${payment}?', link: '/launch/checkout/' } },
      { t: 'guarantee' },
      { t: 'faq', eyebrow: 'FAQ', title: 'Bundle questions, *answered.*',
        items: [
          { q: 'What is included in the bundle?', a: 'The front-end plus Pro Unlimited, Max, Agency and Teams, with launch bonuses. Placeholder: confirm.' },
          { q: 'Can I pay in installments?', a: 'Yes: {payments} payments of ${payment}. Placeholder: confirm your payment-plan terms.' },
          { q: 'What if I already bought some upgrades?', a: 'Placeholder: explain how existing customers upgrade or are credited.' }
        ] }
    ]
  },

  /* ======================= BUNDLE SPLIT PAY: /launch/checkout/ ======================= */
  checkout: {
    title: 'SmartVideo AI Bundle | {payments} Easy Payments',
    desc: 'Get every SmartVideo AI upgrade, every feature and every bonus in {payments} easy payments. Not a subscription.',
    theme: 't-checkout',
    sections: [
      { t: 'hero', eyebrow: 'Bundle, split payment',
        h1: 'Get every upgrade, every feature and *every bonus.*',
        sub: 'Unlock everything today for ${payment}, then two more payments. Not a subscription.',
        pills: ['All upgrades included', 'Exclusive bonuses', '{payments} easy payments, not a subscription'] },
      { t: 'pay', title: '{payments} easy *payments.*', sub: 'Get the complete SmartVideo AI bundle without paying everything upfront.' },
      { t: 'stack', eyebrow: 'Here is everything', title: 'You are *getting.*', extras: [['2,500 creation credits unlocked instantly', 0], ['All included workflows, training and bonuses', 0], ['Commercial license included', 0]], compact: true },
      { t: 'guarantee' },
      { t: 'faq', eyebrow: 'FAQ', title: 'Payment *questions.*',
        items: [
          { q: 'Is this a subscription?', a: 'No. It is {payments} payments of ${payment}, then nothing more. Placeholder: confirm with your payment processor.' },
          { q: 'When are the next payments taken?', a: 'Placeholder: state the exact schedule, for example every 30 days.' }
        ] }
    ]
  }
};
