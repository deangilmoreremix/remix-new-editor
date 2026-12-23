import { inspect } from 'node:util';

// Obviously fake. Same shape as a real token: <digits>:<35 url-safe chars>.
export const FAKE_TOKEN = '123456789:AAFAKEFAKEFAKEFAKEFAKEFAKEFAKEFAKE00';

export function everywhere(value: unknown, depth = 0): string {
  if (depth > 6) return '';
  const parts: string[] = [];
  try {
    parts.push(inspect(value, { depth: 8, showHidden: true, breakLength: Infinity }));
  } catch {
    // ignore
  }
  try {
    const seen = new WeakSet();
    parts.push(
      JSON.stringify(value, (_k, v) => {
        if (typeof v === 'object' && v) {
          if (seen.has(v)) return '[c]';
          seen.add(v);
        }
        return v;
      }) ?? ''
    );
  } catch {
    // ignore
  }
  if (value instanceof Error) {
    parts.push(String(value), value.message, value.stack ?? '');
    const cause = (value as any).cause;
    if (cause) parts.push(everywhere(cause, depth + 1));
  }
  return parts.join('\n');
}

