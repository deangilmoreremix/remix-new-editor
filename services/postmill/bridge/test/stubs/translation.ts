export const useT = () => (_key: string, fallback: string, params?: Record<string, unknown>) =>
  Object.entries(params || {}).reduce((text, [key, value]) => text.replaceAll(`{{${key}}}`, String(value)), fallback);
