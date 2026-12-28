declare module 'jsdom' {
  export class JSDOM { constructor(html?: string); window: unknown; }
}
declare module 'mjml-browser' {
  const mjml2html: (mjml: string, options?: Record<string, unknown>) => Promise<{ html: string; errors: { formattedMessage?: string; message?: string }[] }>;
  export default mjml2html;
}
declare module 'validator/lib/isEmail' {
  const isEmail: (value: string, options?: Record<string, unknown>) => boolean;
  export default isEmail;
}
