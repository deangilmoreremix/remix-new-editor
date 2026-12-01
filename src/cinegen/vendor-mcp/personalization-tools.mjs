// [remix] Personalization tools for the open project: who the video is for, their images, readiness, layout, and free on-device
// background removal. Handlers: src/cinegen/lib/mcp/personalization-handlers.ts (the same functions the Personalization panel calls).
const string = (description) => ({ type: 'string', description });

/** @type {{ name: string, description: string, inputSchema: Record<string, unknown> }[]} */
export const PERSONALIZATION_TOOLS = [
  {
    name: 'cinegen_personalization_status',
    description: 'Read the personalization state of the open video: the contacts (clients from the Personalize window), the image tokens the video uses ({{logoUrl}}…), which contacts are missing which image, the "Ready to export?" list and the layout check. Read-only. Call this before fixing anything.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'cinegen_list_contact_images',
    description: 'List a contact\'s saved images (logo, product, presenter…) with their ids and whether each is already a transparent cutout. Read-only.',
    inputSchema: { type: 'object', properties: { contactId: string('The contact id from cinegen_personalization_status.') }, required: ['contactId'], additionalProperties: false },
  },
  {
    name: 'cinegen_set_preview_contact',
    description: 'Preview the video as one contact: the overlays show that contact\'s name, business and images. Pass an empty contactId to show the raw {{tokens}}.',
    inputSchema: { type: 'object', properties: { contactId: string('The contact id, or empty for none.') }, required: ['contactId'], additionalProperties: false },
  },
  {
    name: 'cinegen_remove_contact_image_background',
    description: 'Remove the background from one saved image of a contact. Free: it runs on the user\'s device (the first run downloads a ~192 MB model, so tell the user). The cutout replaces the image everywhere it is used.',
    inputSchema: { type: 'object', properties: { contactId: string('The contact id.'), imageId: string('The image id from cinegen_list_contact_images.') }, required: ['contactId', 'imageId'], additionalProperties: false },
  },
  {
    name: 'cinegen_set_contact_image',
    description: 'Give a contact an image (for example a missing logo) from an https:// address or a data:image URL the user supplied. Never invent a URL: ask the user for it. The image becomes the contact\'s primary one of that kind.',
    inputSchema: { type: 'object', properties: { contactId: string('The contact id.'), kind: { type: 'string', enum: ['logo', 'product', 'presenter'], description: 'Which image this is.' }, url: string('https:// address or data:image URL.'), name: string('Optional label.') }, required: ['contactId', 'kind', 'url'], additionalProperties: false },
  },
  {
    name: 'cinegen_prepare_contact_images',
    description: 'Remove the background from every image the video\'s Personalized Images use, for every contact that has one and is not transparent yet. Free, on the user\'s device, one after another.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
];
