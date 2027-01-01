// Stand-in for upstream's i18next singleton, which upstream's read-error-message.ts (imported by the Bulk Create dialog since v2.0.0) uses.
const i18next = { t: (_key: string, options?: unknown) => (typeof options === 'string' ? options : ((options as { defaultValue?: string } | undefined)?.defaultValue ?? _key)) };
export default i18next;
