import { describe, expect, it } from 'vitest';
import { phantomReachOrigin } from '../PhantomReachPage.js';

describe('phantomReachOrigin', () => {
  it('accepts an https origin and drops the path', () => {
    expect(phantomReachOrigin('https://phantomreach.example.com/audits')).toBe('https://phantomreach.example.com');
  });
  it('accepts http only for localhost', () => {
    expect(phantomReachOrigin('http://localhost:3000')).toBe('http://localhost:3000');
    expect(phantomReachOrigin('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
    expect(phantomReachOrigin('http://phantomreach.example.com')).toBe('');
  });
  it('is empty when unset or not a web address', () => {
    expect(phantomReachOrigin('')).toBe('');
    expect(phantomReachOrigin(undefined)).toBe('');
    expect(phantomReachOrigin('javascript:alert(1)')).toBe('');
    expect(phantomReachOrigin('not a url')).toBe('');
  });
});
