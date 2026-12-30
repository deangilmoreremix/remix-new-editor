import { describe, it, expect } from 'vitest';
import { friendlyApiError, shortError } from '../lib/brandUiHelpers.js';

describe('friendlyApiError', () => {
  it('turns a rejected key (as the live site reports it) into plain words', () => {
    const live = 'Error: API Request Failed: 403 - {"error":"API Request Failed: 403 Forbidden","details":"{\\"detail\\":\\"Not authorized: missing or invalid API key\\"}"}';
    expect(friendlyApiError(live)).toBe('Your MuAPI key was rejected. Check it under Settings → API keys.');
    expect(shortError(new Error('Poll Failed: 401 - unauthorized'))).toMatch(/key was rejected/);
  });
  it('explains an empty balance', () => {
    expect(friendlyApiError('MuAPI seedance-lite-i2v failed (402): INSUFFICIENT_CREDITS: Insufficient credit balance')).toMatch(/balance is empty/);
  });
  it('leaves other messages alone (minus the Error: prefix)', () => {
    expect(friendlyApiError(new Error('Error: The page took too long to scrape'))).toBe('The page took too long to scrape');
    expect(friendlyApiError(undefined)).toBe('');
  });
});
