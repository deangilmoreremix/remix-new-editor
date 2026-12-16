/** One-click chips: each adds a registry effect with fixed, sensible values to the selected layer. */
export const QUICK_CHIPS = [
  { id: 'remove-bg', label: 'Remove background', slug: 'remove-background', values: {} },
  { id: 'enhance', label: 'Enhance', slug: 'restore-enhance', values: {} },
  { id: 'denoise', label: 'Denoise', slug: 'restore-enhance', values: { auto: false, denoise: 60, sharpen: 0, saturation: 0 } },
  { id: 'sharpen', label: 'Sharpen', slug: 'blur-sharpen', values: { type: 'Sharpen', amount: 40 } },
  { id: 'colour', label: 'Colour correct', slug: 'restore-enhance', values: { auto: true, denoise: 0, sharpen: 0, saturation: 0 } },
];

export const chipById = (id) => QUICK_CHIPS.find((c) => c.id === id) || null;
