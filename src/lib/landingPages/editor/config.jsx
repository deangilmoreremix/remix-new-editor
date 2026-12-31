/**
 * Editor configuration: the sections an editor can add, and the fields that edit each one.
 * Every visible string, image, link and list item is a field.
 */
import * as C from './components.jsx';
import { withImagePickers } from './ImageField.jsx';
import { withAltFill } from './altFill.js';
import { withTokenPickers, withTokenUrls, withViewerOptions, withSectionStyle, ContactAccent } from './tokenFields.jsx';
import { FONT_OPTIONS, fontStack } from './fontChoices.js';
import { ICON_KEYS } from '../siteIcons.js';
import { EDITABLE_TEMPLATES } from './designs.js';
import { slotFields, SLOT_DEFAULTS } from './slotFields.js';
import { ThanksContext, AfterSubmitContext, InteractiveContext } from './context.js';
import { interactiveField, formDefField, defaultFormDef } from './InteractiveFields.jsx';
import { sanitizeInteractive } from '../interactive/cues.js';
import { EDITOR_AFTER_OPTIONS } from '../afterSubmit.js';
import { imageLookFields } from './imageLook.js';
import { choicesField } from './choicesField.jsx';
import { formOptionsField } from './formOptions.jsx';
import { videoResponseConfig } from './videoResponse.jsx';
import { ProfileCards, ImageGallery, FaqSection, ContactDetails } from './profileBlocks.jsx';
import { Countdown, PackagesCard, CalculatorBlock, ProposalAcceptance } from './salesBlocks.jsx';
import { PROFILE_CARD_ROLES } from '../enhance/profileBlocks.js';
import { ctaButtonsField, ctaBarKindField, resolveCtaBar } from './CtaKindFields.jsx';
import { withVisibility } from './visibility.jsx';
import { ListBuilderForm, OptinGate, PixelLoader, optinConfigField, defaultListBuilder, publicOptinConfig } from './optinForm.jsx';

// Designs may ship extra components (editor/extensions/NN-name.jsx exporting `components`), merged in automatically.
const EXT = Object.entries(import.meta.glob('./extensions/*.jsx', { eager: true })).sort(([a], [b]) => a.localeCompare(b)).map(([, m]) => m);
const EXT_COMPONENTS = Object.assign({}, ...EXT.map((m) => m.components || {}));

const T = (label) => ({ type: 'text', label });
const ALT_LABEL = 'Description for screen readers (required: say what it shows; leave empty only when it is purely decorative)';
const SHOW = (label) => ({ type: 'radio', label, options: [{ label: 'Show', value: 'yes' }, { label: 'Hide', value: 'no' }] });
const A = (label) => ({ type: 'textarea', label });
const iconField = { type: 'select', label: 'Icon', options: [{ label: 'None', value: '' }, ...ICON_KEYS.map((k) => ({ label: k, value: k }))] };
const cols = { type: 'select', label: 'Width (grid columns)', options: [1, 2, 3, 4, 5, 6].map((n) => ({ label: `${n}`, value: n })) };
const buttonArray = ctaButtonsField('Buttons');   // each row takes one of the eight button kinds (or stays Custom); the text, link and style fields are the same as before
const linkArray = (label) => ({ type: 'array', label, arrayFields: { label: T('Text'), url: T('Link (optional)') }, getItemSummary: (i) => i.label || 'Link', defaultItemProps: { label: 'Link', url: '' } });
const formFieldArray = { type: 'array', label: 'Form fields', arrayFields: { key: T('Field name (a-z)'), label: T('Label / placeholder'), type: { type: 'select', label: 'Type', options: ['text', 'email', 'tel', 'number', 'date', 'textarea', 'select'].map((v) => ({ label: v === 'select' ? 'dropdown' : v === 'tel' ? 'phone' : v, value: v })) }, options: choicesField('Dropdown choices'), placeholder: T('Placeholder (shown before a choice is picked)'), required: { type: 'radio', label: 'Required', options: [{ label: 'Yes', value: true }, { label: 'No', value: false }] }, step: { type: 'select', label: 'Step (multi-step form; 1 = single step)', options: [1, 2, 3, 4].map((n) => ({ label: `${n}`, value: n })) }, showIf: { type: 'object', label: 'Only show when an earlier box\u2026', objectFields: { key: T('Earlier box name (a-z)'), op: { type: 'select', label: '\u2026', options: [{ label: 'equals', value: 'equals' }, { label: 'does not equal', value: 'notEquals' }, { label: 'is one of (comma separated)', value: 'in' }, { label: 'is filled in', value: 'exists' }, { label: 'is empty', value: 'notExists' }, { label: 'contains', value: 'contains' }] }, value: T('Value') } } }, getItemSummary: (i) => i.label || 'Field', defaultItemProps: { key: 'name', label: 'Name', type: 'text', required: true } };

// Every design's form gets the same controls: the full box list and the List Builder / Lead Generator options.
for (const c of Object.values(EXT_COMPONENTS)) {
  if (c?.fields?.formFields) c.fields = { ...c.fields, formFields: formFieldArray, formOptions: formOptionsField() };
}

const HERO_FIELDS = [{ key: 'name', label: 'Your Name', type: 'text', required: true }, { key: 'email', label: 'Your Email', type: 'email', required: true }, { key: 'company', label: 'Your Company', type: 'text', required: false }];

export const editorConfig = {
  root: {
    fields: {
      design: { type: 'select', label: 'Look', options: [{ label: 'Clean', value: 'clean' }, ...EDITABLE_TEMPLATES.filter((t) => t.designClass).map((t) => ({ label: t.name, value: t.designClass }))] },
      accent: T('Accent colour (#hex)'),
      secondary: T('Secondary colour (#hex, optional)'),
      background: T('Page background (#hex)'),
      text: T('Text colour (#hex)'),
      surface: T('Card colour (#hex)'),
      headingFont: { type: 'select', label: 'Heading font', options: FONT_OPTIONS },
      bodyFont: { type: 'select', label: 'Body font', options: FONT_OPTIONS },
      thanks: T('Thank-you message after an email sign-up'),
      afterSubmitAction: { type: 'select', label: 'After the form is sent', options: EDITOR_AFTER_OPTIONS.map(([value, label]) => ({ label, value })) },
      afterSubmitUrl: T('Button / redirect / download / booking link (https), or a section such as #pricing'),
      afterSubmitButtonText: T('Button text (for a button, download or booking)'),
      formError: T('Message when a form cannot send'),
      interactive: interactiveField(),
      greeting: T('Greeting strip shown only on a personal link (e.g. "A personal video for {{firstname|you}}"; empty = none)'),
    },
    defaultProps: { design: 'clean', accent: '#2563eb', secondary: '', background: '#ffffff', text: '#0f172a', surface: '', headingFont: '', bodyFont: '', thanks: 'Thanks! Check your inbox.', afterSubmitAction: 'message', afterSubmitUrl: '', afterSubmitButtonText: '', interactive: {}, greeting: '', formError: 'Could not send. Please try again.' },
    render: ({ children, design, accent, secondary, background, text, surface, headingFont, bodyFont, thanks, greeting, formError, afterSubmitAction, afterSubmitUrl, afterSubmitButtonText, interactive }) => {
      const ok = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : d);
      const acc = ok(accent, '#2563eb');
      // Button text: whichever of white and near-black (#0b0f19, luminance 0.0053) has the higher contrast on the accent, so every accent stays as readable as it can be (WCAG AA 4.5:1 wherever one of the two can reach it).
      const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const style = { '--pk-accent': acc, '--pk-on-accent': (lum(acc) + 0.05) / 0.0553 > 1.05 / (lum(acc) + 0.05) ? '#0b0f19' : '#ffffff', '--pk-bg': ok(background, '#ffffff'), '--pk-text': ok(text, '#0f172a') };
      if (ok(secondary, '')) style['--pk-secondary'] = secondary;
      if (ok(surface, '')) style['--pk-card'] = surface;
      // Optional font overrides: only allow-listed keys map to a CSS stack (see fontChoices.js).
      const fh = fontStack(headingFont); const fb = fontStack(bodyFont);
      if (fh) style['--pk-fh'] = fh;
      if (fb) style['--pk-fb'] = fb;
      return <ContactAccent className={`pk-page pk-d-${String(design || 'clean').replace(/[^a-z0-9-]/gi, '')}`} style={style} {...(fh ? { 'data-fh': '' } : {})} {...(fb ? { 'data-fb': '' } : {})}><ThanksContext.Provider value={thanks || 'Thanks! Check your inbox.'}><AfterSubmitContext.Provider value={{ afterSubmitAction, afterSubmitUrl, afterSubmitButtonText, formError }}><InteractiveContext.Provider value={sanitizeInteractive(interactive)}><C.LeadAnchorFallback /><C.PersonalGreeting text={greeting} />{children}</InteractiveContext.Provider></AfterSubmitContext.Provider></ThanksContext.Provider></ContactAccent>;
    },
  },
  categories: {
    sections: { title: 'Sections', components: ['NavBar', 'Hero', 'MultiStepForm', 'Strip', 'TextBlock', 'Grid', 'Band', 'ContactBand', 'CtaBar', 'Showcase', 'Footer', 'PageImage'] },
    business: { title: 'Business info (from a website)', components: ['ProfileCards', 'ImageGallery', 'FaqSection', 'ContactDetails', 'Countdown', 'PackagesCard', 'CalculatorBlock', 'ProposalAcceptance'] },
    replies: { title: 'Visitor replies', components: ['VideoResponse'] },
    extras: { title: 'Design extras', components: Object.keys(EXT_COMPONENTS), defaultExpanded: false },
    cards: { title: 'Cards (drop into a Grid)', components: ['LeadMagnetCard', 'TableCard', 'StatsCard', 'ChecklistCard', 'QuoteCard', 'StepsCard', 'FeaturesCard', 'FaqCard', 'KpiCard', 'ScheduleCard', 'ButtonCard'] },
  },
  components: {
    ...EXT_COMPONENTS,
    VideoResponse: videoResponseConfig,
    NavBar: {
      label: 'Menu bar',
      fields: { brand: T('Brand name'), logo: T('Logo image (https link)'), logoAlt: T('Screen-reader description of the brand mark (alt text)'), logoW: T('Logo width in pixels (optional)'), logoH: T('Logo height in pixels (optional)'), logoMax: T('Tallest the logo may be, in pixels'), logoMaxW: T('Widest the logo may be, in pixels'), logoBacking: { type: 'select', label: 'Chip behind the logo', options: [{ label: 'None', value: '' }, { label: 'Light chip', value: 'light' }, { label: 'Dark chip', value: 'dark' }] }, logoMode: { type: 'radio', label: 'Show the logo', options: [{ label: 'With the name', value: 'name' }, { label: 'Logo only (name is read aloud)', value: 'logo' }] }, links: linkArray('Menu links'), loginLabel: T('Log-in text (empty = none)'), loginUrl: T('Log-in link'), ctaLabel: T('Button text'), ctaUrl: T('Button link (empty = scrolls to the form)') },
      defaultProps: { brand: 'Your brand', logo: '', links: [{ label: 'Product', url: '' }, { label: 'Pricing', url: '' }], loginLabel: 'Log In', loginUrl: '', ctaLabel: 'Book a Demo', logoAlt: '', ctaUrl: '' },
      render: (p) => <C.NavBar {...p} />,
    },
    Hero: {
      label: 'Hero (headline, video, form)',
      fields: {
        variant: { type: 'radio', label: 'Arrangement', options: [{ label: 'Headline, video, form', value: 'copy-video-form' }, { label: 'Video, headline, form', value: 'video-copy-form' }, { label: 'Photo story (photo behind the headline)', value: 'story' }, { label: 'Headline + form left, big video right', value: 'duo' }] },
        logo: T('Logo image (https link, shown above the headline)'), logoAlt: T('Logo description (the business name)'), logoW: T('Logo width in pixels (optional)'), logoH: T('Logo height in pixels (optional)'), logoMax: T('Tallest the logo may be, in pixels'), logoMaxW: T('Widest the logo may be, in pixels'), logoBacking: { type: 'select', label: 'Chip behind the logo', options: [{ label: 'None', value: '' }, { label: 'Light chip', value: 'light' }, { label: 'Dark chip', value: 'dark' }] },
        background: T('Background photo (https link)'),
        eyebrow: T('Small label above the headline'),
        headline: A('Headline (wrap words in [[double brackets]] to highlight)'),
        subhead: A('Sub-headline'),
        bullets: { type: 'array', label: 'Tick list', arrayFields: { text: T('Text') }, getItemSummary: (i) => i.text || 'Item', defaultItemProps: { text: 'New point' } },
        buttons: buttonArray,
        chip: T("Label on the video (your own words over the picture; text inside a photo can't be edited, so swap the picture)"),
        photo: T('Placeholder image before the video plays (https link)'),
        ...slotFields(),
        formOptions: formOptionsField(),
        showForm: { type: 'radio', label: 'Lead form', options: [{ label: 'Show', value: 'yes' }, { label: 'Hide', value: 'no' }] },
        formTitle: T('Form title'),
        formSubtitle: T('Form subtitle'),
        formFields: formFieldArray,
        submitLabel: T('Form button text'),
        privacy: T('Line under the form button'),
      },
      defaultProps: {
        variant: 'copy-video-form', eyebrow: 'A video made for you', headline: 'Hi {{firstname|there}}, here is a smarter way to [[grow your business.]]',
        subhead: 'Press play for a short video, then tell us what you think.', bullets: [{ text: 'Made for {{company|your team}}' }, { text: 'Takes two minutes' }],
        buttons: [], chip: 'Hi {{firstname|there}}!', photo: '', ...SLOT_DEFAULTS, showForm: 'yes', formTitle: 'Want to talk it through?', formSubtitle: 'Leave your details and we will be in touch.',
        formFields: HERO_FIELDS, submitLabel: 'Send', privacy: '',
      },
      render: (p) => <C.Hero {...p} />,
    },
    MultiStepForm: {
      label: 'Multi-step form (steps, progress, qualification)',
      fields: { title: T('Form title'), anchor: T('Link name (a-z, 0-9, - or _; lets a button scroll here)'), def: formDefField() },
      defaultProps: { title: 'Tell us what you need', anchor: '', def: defaultFormDef() },
      render: (p) => <C.MultiStepForm {...p} />,
    },
    Strip: {
      label: 'Strip (logos, icons or numbers)',
      fields: { kind: { type: 'radio', label: 'Style', options: [{ label: 'Company names', value: 'logos' }, { label: 'Icons with text', value: 'benefits' }, { label: 'Big numbers', value: 'stats' }] }, title: T('Heading (optional)'), items: { type: 'array', label: 'Items', arrayFields: { title: T('Title / name'), alt: T('Screen-reader description of the small picture (alt text)'), text: T('Short text (icons style)'), value: T('Number (numbers style)'), icon: iconField, image: T('Small picture (icons style; https link)') }, getItemSummary: (i) => i.title || i.value || 'Item', defaultItemProps: { title: 'Item', text: '', value: '', icon: 'check', image: '' } } },
      defaultProps: { kind: 'logos', title: 'Trusted by growth-focused teams', items: [{ title: 'Acme', text: '', value: '', icon: '' }, { title: 'Globex', text: '', value: '', icon: '' }, { title: 'Initech', text: '', value: '', icon: '' }] },
      render: (p) => <C.Strip {...p} />,
    },
    TextBlock: {
      label: 'Heading and text',
      fields: { eyebrow: T('Small label'), title: T('Heading (wrap words in [[double brackets]] to highlight)'), text: A('Text'), align: { type: 'radio', label: 'Align', options: [{ label: 'Centre', value: 'center' }, { label: 'Left', value: 'left' }] }, anchor: T('Link name (a-z, 0-9, - or _; lets a menu link or button scroll here, e.g. services)') },
      defaultProps: { eyebrow: '', title: 'A complete platform for [[video-led growth]]', text: 'Say what you do in one or two sentences.', align: 'center', anchor: '' },
      render: (p) => <C.TextBlock {...p} />,
    },
    Grid: {
      label: 'Card grid',
      fields: { columns: { type: 'select', label: 'Columns on a desktop', options: [2, 3, 4, 5, 6].map((n) => ({ label: `${n}`, value: n })) }, items: { type: 'slot', allow: ['LeadMagnetCard', 'TableCard', 'StatsCard', 'ChecklistCard', 'QuoteCard', 'StepsCard', 'FeaturesCard', 'FaqCard', 'KpiCard', 'ScheduleCard', 'ButtonCard'] } },
      defaultProps: { columns: 3 },
      render: ({ columns, items: Items }) => <section className="pk-grid" style={{ '--pk-cols': columns }}><Items className="pk-grid-in" /></section>,
    },
    Band: {
      label: 'Sign-up band (email)',
      fields: { brand: T('Brand name (optional)'), tagline: T('Tagline (optional)'), title: T('Headline'), text: T('Text'), placeholder: T('Email box hint'), buttonLabel: T('Button text'), social: T('Label above social links (optional)') },
      defaultProps: { brand: '', tagline: '', title: 'Get tips and updates in your inbox', text: '', placeholder: 'Enter your email', buttonLabel: 'Subscribe', social: '' },
      render: (p) => <C.Band {...p} />,
    },
    ContactBand: {
      label: 'Contact form band',
      fields: { eyebrow: T('Small label'), title: T('Headline'), text: A('Text'), fields: formFieldArray, submitLabel: T('Button text'), successMessage: T('Thank-you message'), formOptions: formOptionsField() },
      defaultProps: { eyebrow: "Let's talk", title: 'Ready to get started?', text: 'Tell us a little about your team and we will get back to you.', fields: [{ key: 'name', label: 'Name', type: 'text', required: true }, { key: 'email', label: 'Work email', type: 'email', required: true }, { key: 'message', label: 'How can we help?', type: 'textarea', required: false }], submitLabel: 'Contact us', successMessage: 'Thanks! We will be in touch.' },
      render: (p) => <C.ContactBand {...p} />,
    },
    ListBuilderForm: {
      label: 'Sign-up form (List Builder)',
      fields: { config: optinConfigField('List Builder settings', 'list-builder') },
      defaultProps: { config: publicOptinConfig(defaultListBuilder('list-builder')) },
      render: (p) => <><ListBuilderForm {...p} /><OptinGate config={p.config} /><PixelLoader config={p.config} /></>,
    },
    LeadGeneratorForm: {
      label: 'Lead form (Lead Generator)',
      fields: { config: optinConfigField('Lead Generator settings', 'lead-generator') },
      defaultProps: { config: publicOptinConfig(defaultListBuilder('lead-generator')) },
      render: (p) => <><ListBuilderForm {...p} kind="lead-generator" /><OptinGate config={p.config} /><PixelLoader config={p.config} /></>,
    },
    CtaBar: { label: 'Bottom button bar', resolveData: resolveCtaBar, fields: { text: T('Text beside the button (empty = button only)'), ctaKind: ctaBarKindField, label: T('Button text'), url: T('Link (https, mailto:, tel: or #lead)'), label2: T('Second button text (empty = none)'), url2: T('Second button link'), icon: iconField, icons: { type: 'array', label: 'Social icons (button-only bar)', arrayFields: { icon: iconField, url: T('Link (https)') }, getItemSummary: (i) => i.icon || 'Icon', defaultItemProps: { icon: 'facebook', url: '' } } }, defaultProps: { text: '', label: 'Book a Free Consultation', url: '#lead', label2: '', url2: '', icon: 'calendar', icons: [] }, render: (p) => <C.CtaBar {...p} /> },
    Footer: { label: 'Footer', fields: { logo: T('Footer logo (https link)'), logoAlt: T('Screen-reader description of the footer mark (alt text)'), logoW: T('Logo width in pixels (optional)'), logoH: T('Logo height in pixels (optional)'), logoMax: T('Tallest the logo may be, in pixels'), logoMaxW: T('Widest the logo may be, in pixels'), logoBacking: { type: 'select', label: 'Chip behind the logo', options: [{ label: 'None', value: '' }, { label: 'Light chip', value: 'light' }, { label: 'Dark chip', value: 'dark' }] }, text: T('Footer text'), links: linkArray('Footer links'), social: { type: 'array', label: 'Social icons', arrayFields: { icon: iconField, url: T('Link (https)') }, getItemSummary: (i) => i.icon || 'Icon', defaultItemProps: { icon: 'facebook', url: '' } } }, defaultProps: { logo: '', logoAlt: '', text: 'Sent by {{sender|us}} · {{brand|your brand}}', links: [], social: [] }, render: (p) => <C.Footer {...p} /> },
    OutreachActions: {
      label: 'Video outreach: sender, Like, booking',
      fields: { senderName: T('Your name'), senderTitle: T('Your title and company'), senderPhoto: T('Your photo (https link)'), senderPhotoAlt: T('Screen-reader description of you (alt text)'), likeLabel: T('Like button text'), likedLabel: T('Text after it is pressed'), like: { type: 'radio', label: 'Like button', options: [{ label: 'Show', value: 'yes' }, { label: 'Hide', value: 'no' }] }, ctaLabel: T('Button text'), ctaUrl: T('Button link (https)'), calendarUrl: T('Booking calendar to embed (https, empty = none)'), calendarTitle: T('Calendar heading') },
      defaultProps: { senderName: '{{sender|}}', senderTitle: '', senderPhoto: '', senderPhotoAlt: '', likeLabel: 'Like', likedLabel: 'Liked', like: 'yes', ctaLabel: 'Book a call', ctaUrl: '', calendarUrl: '', calendarTitle: 'Pick a time that works for you' },
      render: (p) => <C.OutreachActions {...p} />,
    },
    Showcase: {
      label: 'Text + picture (or photo banner)',
      fields: {
        variant: { type: 'radio', label: 'Style', options: [{ label: 'Text next to a picture', value: 'split' }, { label: 'Banner with a photo behind', value: 'band' }] },
        side: { type: 'radio', label: 'Picture side', options: [{ label: 'Right', value: 'right' }, { label: 'Left', value: 'left' }] },
        title: A('Heading (wrap words in [[double brackets]] to highlight)'),
        text: A('Text'),
        bullets: { type: 'array', label: 'Tick list', arrayFields: { text: T('Text') }, getItemSummary: (i) => i.text || 'Item', defaultItemProps: { text: 'New point' } },
        buttonLabel: T('Button text'),
        buttonUrl: T('Button link (https, mailto:, tel: or #video / #lead)'),
        button2Label: T('Second button text (empty = none)'),
        button2Url: T('Second button link'),
        image: T('Picture (https link)'),
        imageAlt: T('Picture description for screen readers'),
        ...imageLookFields,
        background: T('Banner photo (https link)'),
        points: { type: 'array', label: 'Points beside a banner', arrayFields: { text: T('Text') }, getItemSummary: (i) => i.text || 'Point', defaultItemProps: { text: 'New point' } },
      },
      defaultProps: { variant: 'split', side: 'right', title: 'See it in [[action]]', text: 'Say what the picture shows in a sentence or two.', bullets: [{ text: 'First point' }, { text: 'Second point' }], buttonLabel: 'Watch the demo video', buttonUrl: '#video', button2Label: '', button2Url: '', image: '', imageAlt: '', background: '', points: [] },
      render: (p) => <C.Showcase {...p} />,
    },
    PageImage: { label: 'Image', fields: { src: T('Image link (https)'), alt: T('Description for screen readers'), rounded: { type: 'radio', label: 'Rounded corners', options: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }] }, ...imageLookFields, optimise: { type: 'radio', label: 'Smaller sizes for phones (only on hosts that support it)', options: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }] } }, defaultProps: { src: '', alt: '', rounded: 'yes', fit: 'cover', ratio: '', focusX: 50, focusY: 50, optimise: 'no' }, render: (p) => <C.PageImage {...p} /> },

    Countdown: {
      label: 'Countdown to a deadline',
      fields: { label: T('Text before the clock'), endsAt: T('Deadline (date and time, e.g. 2026-12-31T23:59:00Z)'), offerFrom: T('Starts showing (date, empty = already started)'), expiredText: T('Text once the deadline has passed') },
      defaultProps: { label: 'Offer ends in', endsAt: '', expiredText: 'This offer has ended' },
      render: (p) => <Countdown {...p} />,
    },

    PackagesCard: {
      label: 'Packages and prices',
      fields: {
        title: T('Heading'), text: A('Text under the heading'), highlightLabel: T('Label on the highlighted plan'),
        plans: { type: 'array', label: 'Plans (up to 4)', arrayFields: { name: T('Plan name'), price: T('Price (a number; empty = Contact us)'), currency: T('Currency code (e.g. USD)'), interval: { type: 'select', label: 'Billed', options: [{ label: 'Once', value: 'once' }, { label: 'Every month', value: 'month' }, { label: 'Every year', value: 'year' }] }, terms: T('Terms (e.g. 30-day guarantee)'), features: A('What is included (one per line)'), url: T('Checkout link (a hosted checkout such as Stripe, PayPal or Gumroad, https only)'), highlighted: { type: 'radio', label: 'Highlight this plan', options: [{ label: 'Yes', value: true }, { label: 'No', value: false }] } }, getItemSummary: (i) => i.name || 'Plan', defaultItemProps: { name: 'Plan', price: '', currency: 'USD', interval: 'once', terms: '', features: '', url: '', highlighted: false } },
        offerFrom: T('Offer starts (date, empty = already started)'), offerLabel: T('Offer deadline text (optional, e.g. Offer ends in)'), offerEndsAt: T('Offer deadline (date and time, e.g. 2026-12-31T23:59:00Z; empty = no countdown)'),
      },
      defaultProps: { title: 'Choose your plan', text: '', highlightLabel: 'Most popular', plans: [{ name: 'Starter', price: '', currency: 'USD', interval: 'once', terms: '', features: 'One personalised video', url: '', highlighted: false }, { name: 'Pro', price: '', currency: 'USD', interval: 'month', terms: '', features: 'Everything in Starter\nAnalytics', url: '', highlighted: true }], offerLabel: '', offerEndsAt: '' },
      render: (p) => <PackagesCard {...p} />,
    },
    CalculatorBlock: {
      label: 'Savings calculator',
      fields: {
        title: T('Heading'), text: A('Text'),
        inputs: { type: 'array', label: 'Inputs (up to 6)', arrayFields: { key: T('Name (letters, digits and _)'), label: T('Question'), unit: T('Unit'), min: { type: 'number', label: 'Lowest' }, max: { type: 'number', label: 'Highest' }, step: { type: 'number', label: 'Step' }, default: { type: 'number', label: 'Starting value' } }, getItemSummary: (i) => i.label || 'Input', defaultItemProps: { key: 'amount', label: 'Amount', unit: '', min: 0, max: 100, step: 1, default: 10 } },
        resultLabel: T('Result label'), resultUnit: T('Result unit (e.g. $)'), decimals: { type: 'number', label: 'Decimals (0 to 2)', min: 0, max: 2 },
        expression: { type: 'textarea', label: 'Formula (JSON: a number, {"in":"name"}, or {"op":"add|sub|mul|div|min|max","args":[…]})' },
        assumptions: A('Assumptions shown under the result (one per line, at least one)'),
      },
      defaultProps: { title: 'What could you save?', text: '', inputs: [{ key: 'calls', label: 'Calls handled per week', unit: 'calls', min: 0, max: 500, step: 5, default: 100 }, { key: 'minutes', label: 'Minutes saved per call', unit: 'min', min: 0, max: 30, step: 1, default: 5 }], resultLabel: 'Hours saved per month', resultUnit: 'h', decimals: 0, expression: '{"op":"div","args":[{"op":"mul","args":[{"in":"calls"},{"in":"minutes"},4]},60]}', assumptions: 'Four weeks in a month.\nThis is an estimate, not a promise.' },
      render: (p) => <CalculatorBlock {...p} />,
    },
    ProposalAcceptance: {
      label: 'Proposal acceptance',
      fields: {
        title: T('Heading'), proposalText: A('Proposal text (one paragraph per line)'), version: { type: 'number', label: 'Version (raise it when you change the text)', min: 1, max: 999 },
        consentLabel: T('Tick-box text'), buttonLabel: T('Button text'), successText: T('Message after accepting'),
      },
      defaultProps: { title: 'Your proposal', proposalText: 'What we will do: describe the work.\nWhat it costs and when: add the price and dates.\nHow to say yes: tick the box below.', version: 1, consentLabel: 'I have read this proposal and agree to proceed', buttonLabel: 'Accept this proposal', successText: 'Thank you. Your acknowledgment has been recorded.' },
      render: (p) => <ProposalAcceptance {...p} />,
    },
    ProfileCards: {
      label: 'Product, service, team or event cards',
      fields: {
        role: { type: 'select', label: 'What the cards show', options: PROFILE_CARD_ROLES.map((r) => ({ label: { products: 'Products', services: 'Services', team: 'Team', events: 'Events', ratings: 'Ratings', offers: 'Offers', locations: 'Locations' }[r], value: r })) },
        title: T('Heading'), text: A('Text under the heading'),
        showImage: SHOW('Show the picture'), showPrice: SHOW('Show the price or short fact'), showDescription: SHOW('Show the description'), showLink: SHOW('Show the link button'),
        items: { type: 'array', label: 'Cards (up to 12)', arrayFields: { image: T('Picture (https link, optional)'), imageAlt: T(ALT_LABEL), title: T('Title'), text: A('Text'), meta: T('Short fact (price, date, rating)'), url: T('Link (https, mailto: or tel:)'), linkLabel: T('Link text'), offerMeta: T('Offer badge (shown only while the offer runs)'), validFrom: T('Offer starts (date, optional)'), validUntil: T('Offer ends (date, optional)') }, getItemSummary: (i) => i.title || 'Card', defaultItemProps: { image: '', imageAlt: '', title: 'Card', text: '', meta: '', url: '', linkLabel: '' } },
      },
      defaultProps: { role: 'services', title: 'What we offer', text: '', showImage: 'yes', showPrice: 'yes', showDescription: 'yes', showLink: 'yes', items: [{ image: '', imageAlt: '', title: 'First card', text: 'Say what it is in a sentence.', meta: '', url: '', linkLabel: '' }] },
      render: (p) => <ProfileCards {...p} />,
    },
    ImageGallery: {
      label: 'Picture gallery',
      fields: {
        title: T('Heading (optional)'),
        layout: { type: 'select', label: 'Layout', options: [{ label: 'Grid', value: 'grid' }, { label: 'Carousel (swipe or scroll)', value: 'carousel' }, { label: 'Masonry (mixed heights)', value: 'masonry' }] },
        lightbox: { type: 'radio', label: 'Open a picture larger when it is clicked', options: [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }] },
        images: { type: 'array', label: 'Pictures (up to 24)', arrayFields: { src: T('Picture (https link)'), alt: T(ALT_LABEL), caption: T('Caption (optional)') }, getItemSummary: (i) => i.caption || i.alt || 'Picture', defaultItemProps: { src: '', alt: '', caption: '' } },
      },
      defaultProps: { title: 'Gallery', layout: 'grid', lightbox: 'yes', images: [] },
      render: (p) => <ImageGallery {...p} />,
    },
    FaqSection: {
      label: 'Questions and answers (accordion)',
      fields: {
        title: T('Heading (optional)'),
        items: { type: 'array', label: 'Questions (up to 20)', arrayFields: { q: T('Question'), a: A('Answer') }, getItemSummary: (i) => i.q || 'Question', defaultItemProps: { q: 'Question?', a: 'Answer.' } },
      },
      defaultProps: { title: 'Frequently asked questions', items: [] },
      render: (p) => <FaqSection {...p} />,
    },

    ContactDetails: {
      label: 'Contact details (the business\u2019s own)',
      fields: {
        title: T('Heading (optional)'), name: T('Business name'),
        protect: { type: 'radio', label: 'Hide the email address until a visitor clicks "Show"', options: [{ label: 'No', value: 'no' }, { label: 'Yes (reduces spam)', value: 'yes' }] },
        items: { type: 'array', label: 'Details (up to 20)', arrayFields: { kind: { type: 'select', label: 'What it is', options: [{ label: 'Phone', value: 'phone' }, { label: 'Email', value: 'email' }, { label: 'Address', value: 'address' }, { label: 'Opening hours', value: 'hours' }, { label: 'Contact page', value: 'page' }, { label: 'Contact form link', value: 'form' }, { label: 'Branch', value: 'location' }, { label: 'Social profile', value: 'social' }] }, label: T('Label'), text: A('Text (the number, address, hours or link text)'), to: T('Link (https, mailto: or tel:)'), hours: T('Hours of this branch'), phoneText: T('Phone shown (branch)'), dial: T('Phone to dial (branch, digits)'), note: T('Short note (branch)') }, getItemSummary: (i) => `${i.label || i.kind || 'Detail'}: ${i.text || ''}`.slice(0, 60), defaultItemProps: { kind: 'phone', label: 'Phone', text: '', to: '' } },
      },
      defaultProps: { title: 'Contact us', name: '', protect: 'no', items: [] },
      render: (p) => <ContactDetails {...p} />,
    },

    LeadMagnetCard: { label: 'Download / sign-up card', fields: { columns: cols, tag: T('Small label'), title: T('Title'), cover: T('Text on the book cover'), text: A('Text'), placeholder: T('Email box hint'), buttonLabel: T('Button text') }, defaultProps: { columns: 2, tag: 'FREE RESOURCE', title: 'Get the free playbook', cover: 'The Personalized Video Playbook', text: 'A short guide with templates and scripts.', placeholder: 'Enter your email', buttonLabel: 'Send me the playbook' }, render: (p) => <C.LeadMagnetCard {...p} /> },
    TableCard: { label: 'Table (e.g. leads)', fields: { columns: cols, title: T('Title'), windowTitle: T('Window title (shows a product window)'), windowSubtitle: T('Window subtitle'), sidebar: { type: 'array', label: 'Window sidebar', arrayFields: { label: T('Label') }, getItemSummary: (i) => i.label || 'Item', defaultItemProps: { label: 'Item' } }, kpis: { type: 'array', label: 'Numbers above the table', arrayFields: { value: T('Number'), label: T('Label') }, getItemSummary: (i) => i.value || 'KPI', defaultItemProps: { value: '0', label: 'Label' } }, headings: T('Column headings (comma separated)'), rows: { type: 'array', label: 'Rows', arrayFields: { name: T('Name'), col2: T('Column 2'), col3: T('Column 3'), tag: T('Status') }, getItemSummary: (i) => i.name || 'Row', defaultItemProps: { name: 'Name', col2: '', col3: '', tag: '' } } }, defaultProps: { columns: 2, title: 'Lead tracker', windowTitle: '', windowSubtitle: '', sidebar: [], kpis: [], headings: 'Lead, Company, Status', rows: [{ name: 'Sarah Chen', col2: 'Acme Co.', col3: '', tag: 'Hot lead' }, { name: 'James Miller', col2: 'BrightTech', col3: '', tag: 'New' }] }, render: (p) => <C.TableCard {...p} /> },
    StatsCard: { label: 'Big numbers card', fields: { columns: cols, title: T('Title'), items: { type: 'array', label: 'Numbers', arrayFields: { value: T('Number'), label: T('Label'), icon: iconField }, getItemSummary: (i) => i.value || 'Number', defaultItemProps: { value: '0%', label: 'Label', icon: '' } } }, defaultProps: { columns: 2, title: 'Real results', items: [{ value: '+317%', label: 'Lead conversion', icon: 'target' }, { value: '4.2x', label: 'List growth', icon: 'users' }] }, render: (p) => <C.StatsCard {...p} /> },
    ChecklistCard: { label: 'Checklist card', fields: { columns: cols, title: T('Title'), text: A('Text'), items: { type: 'array', label: 'Items', arrayFields: { label: T('Text'), value: T('Number (optional)') }, getItemSummary: (i) => i.label || 'Item', defaultItemProps: { label: 'Item', value: '' } } }, defaultProps: { columns: 1, title: 'Why teams love it', text: '', items: [{ label: 'Easy to set up', value: '' }, { label: 'Works with your tools', value: '' }] }, render: (p) => <C.ChecklistCard {...p} /> },
    QuoteCard: { label: 'Testimonial card', fields: { columns: cols, heading: T('Heading (optional)'), quotes: { type: 'array', label: 'Testimonials', arrayFields: { text: A('Quote'), avatarAlt: T('Screen-reader description of the face (alt text)'), name: T('Name'), role: T('Role / company'), avatar: T('Photo (https link)') }, getItemSummary: (i) => i.name || 'Quote', defaultItemProps: { text: 'Add a quote you have permission to use.', name: 'Name', role: 'Role, Company' } } }, defaultProps: { columns: 1, heading: '', quotes: [{ text: 'Add a quote you have permission to use.', name: 'Name', role: 'Role, Company' }] }, render: (p) => <C.QuoteCard {...p} /> },
    StepsCard: { label: 'Steps card', fields: { columns: cols, title: T('Title'), layout: { type: 'radio', label: 'Layout', options: [{ label: 'List', value: 'list' }, { label: 'Row', value: 'row' }] }, items: { type: 'array', label: 'Steps', arrayFields: { title: T('Title'), text: T('Text'), icon: iconField }, getItemSummary: (i) => i.title || 'Step', defaultItemProps: { title: 'Step', text: '', icon: '' } } }, defaultProps: { columns: 2, title: 'Get started in 3 steps', layout: 'row', items: [{ title: 'Connect', text: 'Add your brand.', icon: 'video' }, { title: 'Import', text: 'Add your list.', icon: 'users' }, { title: 'Send', text: 'Watch it grow.', icon: 'send' }] }, render: (p) => <C.StepsCard {...p} /> },
    FeaturesCard: { label: 'Feature list card', fields: { columns: cols, title: T('Title'), items: { type: 'array', label: 'Features', arrayFields: { icon: iconField, title: T('Title'), text: T('Text') }, getItemSummary: (i) => i.title || 'Feature', defaultItemProps: { icon: 'check', title: 'Feature', text: '' } } }, defaultProps: { columns: 2, title: 'Key features', items: [{ icon: 'video', title: 'Personalized video', text: 'One-to-one videos in minutes.' }, { icon: 'chart', title: 'Insights', text: 'Track views and replies.' }] }, render: (p) => <C.FeaturesCard {...p} /> },
    FaqCard: { label: 'Questions card', fields: { columns: cols, title: T('Title'), items: { type: 'array', label: 'Questions', arrayFields: { q: T('Question'), a: A('Answer') }, getItemSummary: (i) => i.q || 'Question', defaultItemProps: { q: 'Question?', a: 'Answer.' } } }, defaultProps: { columns: 2, title: 'Frequently asked questions', items: [{ q: 'Is there a free trial?', a: 'Add your answer here.' }] }, render: (p) => <C.FaqCard {...p} /> },
    KpiCard: { label: 'Single big number card', fields: { columns: cols, title: T('Title'), value: T('Number'), note: T('Note') }, defaultProps: { columns: 1, title: 'Leads captured', value: '128,349', note: '+37% in the last 30 days' }, render: (p) => <C.KpiCard {...p} /> },
    ScheduleCard: { label: 'Date-picker card', fields: { columns: cols, title: T('Title'), text: T('Text'), month: T('Month label'), weekdays: T('Weekday labels, comma separated (7)'), days: T('Days, comma separated (start the selected one with *)'), time: T('Time line'), buttonLabel: T('Button text (scrolls to the form)') }, defaultProps: { columns: 1, title: 'Book a demo', text: 'Pick a time that works for you.', month: 'Mar 2025', weekdays: 'Sun, Mon, Tue, Wed, Thu, Fri, Sat', days: '9, 10, 11, *12, 13, 14, 15', time: '10:00 AM (30 min)', buttonLabel: 'Confirm demo' }, render: (p) => <C.ScheduleCard {...p} /> },
    ButtonCard: { label: 'Text and buttons card', fields: { columns: cols, eyebrow: T('Small label'), title: T('Title'), text: A('Text'), buttons: buttonArray }, defaultProps: { columns: 2, eyebrow: 'Have a question?', title: "Let's connect", text: 'Our team is here to help.', buttons: [{ label: 'Contact our team', url: 'mailto:hello@example.com', style: 'secondary' }] }, render: (p) => <C.ButtonCard {...p} /> },
  },
};

// Every section gets its own background / text colour and photo; video slots get viewer options.
withSectionStyle(editorConfig.components, editorConfig.categories.sections.components);
// The business-info sections (cards, gallery, questions, contact details) get the same colour and photo options.
withSectionStyle(editorConfig.components, editorConfig.categories.business.components);
// The design-specific sections too (the *Card ones are dropped into a Grid, so they are not sections of their own).
withSectionStyle(editorConfig.components, Object.keys(EXT_COMPONENTS).filter((n) => !/Card$/.test(n)));
withViewerOptions(editorConfig.components);
// Every image-link field also offers "Choose from my library" (images made in any studio).
withImagePickers(editorConfig.components);
withAltFill(editorConfig.components);
// Every text and link field gets an "Insert field" menu, and links / pictures accept {{tokens}} (filled per contact).
withTokenPickers(editorConfig.components);
withTokenUrls(editorConfig.components);
// Every section can be shown only on some devices, only on (or off) a personal link, by a personal-link value, or within a date window.
withVisibility(editorConfig.components);
