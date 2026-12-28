// Plain-language explanations for the personalized thumbnail designer. One source: the tooltips in the designer, the
// demo page and the docs all read these, so the wording never drifts apart.

export interface Tip { title: string; body: string }

export const TIPS = {
  firstName: { title: 'First name', body: 'Used in greetings such as "Hi Priya!" or "A video for Priya". If you leave it empty the thumbnail uses a general line instead. A name is never made up.' },
  businessName: { title: 'Business name', body: 'Shown as "Created for Nair Dental" and in business-focused layouts. Empty means that line is dropped or reworded.' },
  website: { title: 'Website', body: 'The address is shown as a short domain (nairdental.com). Typing it does not fetch anything. To bring in the site\'s own pictures, use Find pictures below, or upload a screenshot.' },
  industry: { title: 'Industry', body: 'Used only to suggest layouts (dental, restaurant, real estate and so on) with simple rules. It never adds wording or pictures you did not supply.' },
  offer: { title: 'Offer', body: 'A promotion line such as "Free first consult". Layouts built around an offer use it; the others leave it off.' },
  cta: { title: 'Call to action', body: 'The button-style text, for example "Watch your video". If empty, a standard "Watch" label is used.' },
  landingUrl: { title: 'Landing page link', body: 'The personal page for this contact. It becomes a QR code on the QR layouts, so a printed or on-screen thumbnail can open the right page. Use the real https link.' },
  brandColor: { title: 'Brand colour', body: 'Replaces each template\'s own accent colour with the business\'s colour. Text colours are kept readable on top of it automatically.' },
  brandPalette: { title: 'Brand colours', body: 'Main tints the background, Second shades its far end, and Accent colours the subtitle and badges. "Colours from logo" reads them from the logo in your browser; if the logo has fewer colours, the rest are made from the main one. Text turns dark or light by itself so it stays readable; an accent that cannot be read on the background is replaced.' },
  brandPresets: { title: 'Saved brands', body: 'Keeps your logo, three colours, logo corner and font name together under a name, in this browser only. A font file is never saved: upload it again, and until then the template font is used.' },
  logoCorner: { title: 'Logo corner', body: 'Where your small logo badge sits on a co-branded thumbnail. In the bottom-right corner it moves up to stay clear of the video length badge. You can still drag it anywhere on the canvas.' },
  brandFont: { title: 'Brand font', body: 'Upload the font file (WOFF, WOFF2, TTF or OTF) you are licensed to use. It is loaded in your browser only and applied to the text; it is not uploaded anywhere.' },
  findPictures: { title: 'Find pictures', body: 'Looks at the business\'s own website and lists the logos and pictures it finds, plus any pictures already saved in your asset library. Pick one, then choose where it goes. Searching uses your sign-in and spends no credits. You can only use pictures you have the right to use.' },
  cutout: { title: 'Remove background', body: 'Cuts the person out of their picture so they sit on the design instead of in a box. It runs on this device and spends no credits. Use it on pictures of people you have permission to use.' },
  screenshot: { title: 'Website screenshot', body: 'A picture of the prospect\'s real site. A browser cannot capture other sites by itself, so upload one, or pick one of the pictures Find pictures brings in, or one saved in your asset library. Without it the layout simply has no screenshot.' },
  presenter: { title: 'Presenter photo', body: 'You (or whoever is in the video), placed over the layout. Use Cut out the background in Images to remove the backdrop, on your device.' },
  logo: { title: 'Business logo', body: 'Placed in the logo spot of the layout. Transparent PNGs work best. Without a logo nothing is drawn there; a logo is never invented.' },
  photo: { title: 'Business photo', body: 'A product, service or place photo for layouts that feature one (restaurant, real estate, products).' },
  contactPhoto: { title: 'Contact photo', body: 'Use only a picture the contact has authorized you to use. Needed for the profile-style layouts.' },
  suggestions: { title: 'Suggested layouts', body: 'Chosen by simple rules from the industry and which pictures you have. No AI and no credits are used.' },
  templates: { title: '30 templates', body: 'Each is a data recipe drawn by the same renderer. Click one to apply it; every text, picture and colour stays editable afterwards.' },
  size: { title: 'Size and shape', body: 'Pick a ready size (email 600×338, YouTube 1280×720, square, tall and so on). Resizing in the same shape keeps your edits. Changing the shape rebuilds the template and can replace them; Undo brings the previous design back.' },
  gif: { title: 'Animated GIF', body: 'Built in your browser. The first frame is the whole message, because some email apps do not animate GIFs. A matching still JPEG is made for those.' },
  gifLimit: { title: 'File-size limit', body: 'Email apps clip heavy images. With automatic reduction on, the GIF steps down size, frames or colours and tells you what it changed. It can still end up over the limit, and you are told when it does.' },
  frames: { title: 'Video frames', body: 'Real pictures taken from your own video, sharpest and best-lit first. Nothing about people is identified; faces are only located so they are not cropped.' },
  quality: { title: 'Design check', body: 'A 0-100 score for readability, contrast, spacing and size from plain rules. It measures how well it is designed. It does not predict clicks.' },
  tooltipHelp: { title: 'Free', body: 'Everything in this designer is drawn in your browser. It uses no AI credits.' },
} satisfies Record<string, Tip>;

export type TipKey = keyof typeof TIPS;
