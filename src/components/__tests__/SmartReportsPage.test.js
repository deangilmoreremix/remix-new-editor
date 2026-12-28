import { describe, expect, it } from 'vitest';
import { readSessionAnswer } from '../SmartReportsPage.js';

describe('readSessionAnswer', () => {
  it('opens an https URL from the session endpoint, and reports its origin', () => {
    const r = readSessionAnswer(200, { url: 'https://smartreports.example.com/_gate/exchange?token=abc' });
    expect(r.url).toBe('https://smartreports.example.com/_gate/exchange?token=abc');
    expect(r.origin).toBe('https://smartreports.example.com');
  });
  it('accepts http only for localhost', () => {
    expect(readSessionAnswer(200, { url: 'http://localhost:3000/_gate/exchange?token=a' }).origin).toBe('http://localhost:3000');
    expect(readSessionAnswer(200, { url: 'http://smartreports.example.com/x' })).toEqual({ problem: 'unavailable' });
  });
  it('never frames something that is not a web address', () => {
    expect(readSessionAnswer(200, { url: 'javascript:alert(1)' })).toEqual({ problem: 'unavailable' });
    expect(readSessionAnswer(200, { url: 'nonsense' })).toEqual({ problem: 'unavailable' });
    expect(readSessionAnswer(200, {})).toEqual({ problem: 'unavailable' });
  });
  it('never frames an address that carries a username or password', () => {
    expect(readSessionAnswer(200, { url: 'https://user:pw@smartreports.example.com/_gate/exchange?token=a' })).toEqual({ problem: 'unavailable' });
    expect(readSessionAnswer(200, { url: 'https://user@smartreports.example.com/x' })).toEqual({ problem: 'unavailable' });
    expect(readSessionAnswer(200, { url: 'http://u:p@localhost:3000/x' })).toEqual({ problem: 'unavailable' });
  });
  it('tells locked, not set up and a plain failure apart', () => {
    expect(readSessionAnswer(401, {})).toEqual({ problem: 'locked' });
    expect(readSessionAnswer(403, { error: 'PAYMENT_REQUIRED' })).toEqual({ problem: 'locked' });
    expect(readSessionAnswer(503, { error: 'not_configured' })).toEqual({ problem: 'not_configured' });
    expect(readSessionAnswer(503, { error: 'ACCESS_CHECK_UNAVAILABLE' })).toEqual({ problem: 'unavailable' });
    expect(readSessionAnswer(500, {})).toEqual({ problem: 'unavailable' });
  });
});
