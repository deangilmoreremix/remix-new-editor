import { describe, it, expect } from 'vitest';
import { isCalendarUrl } from '../templates.js';

describe('isCalendarUrl (Task 08)', () => {
  it('accepts a normal booking link and refuses control characters, spaces, credentials and plain http', () => {
    expect(isCalendarUrl('https://calendly.com/a')).toBe(true);
    for (const u of ['https://cal.com/a\nb', 'https://cal.com/a b', 'https://user:pw@calendly.com/a', 'http://calendly.com/a', 'javascript:alert(1)']) expect(isCalendarUrl(u)).toBe(false);
  });
});
