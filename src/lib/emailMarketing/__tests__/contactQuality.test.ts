import { describe, expect, it } from 'vitest';
import { auditContactData } from '../contactQuality';

describe('auditContactData', () => {
  const rows = [
    { email: 'ann@acme.com' },
    { email: 'Ann@Acme.com' },
    { email: 'info@acme.com' },
    { email: 'bob@mailinator.com' },
    { email: 'not-an-email' },
    { email: '' },
    { email: 'sales+promo@acme.com' },
    { email: 'cy@good.io' },
  ];
  const r = auditContactData(rows);
  it('counts each kind of issue', () => {
    expect(r.counts).toEqual({ 'missing-email': 1, 'invalid-syntax': 1, 'role-address': 2, 'disposable-domain': 1, duplicate: 1 });
    expect(r.total).toBe(8);
  });
  it('reports clean rows and a score', () => {
    expect(r.cleanCount).toBe(2);
    expect(r.score).toBe(25);
    expect(r.note).toMatch(/not proof/);
  });
  it('names the duplicate row', () => {
    expect(r.issues.find((i) => i.type === 'duplicate')?.message).toMatch(/row 1/);
  });
  it('handles empty and bad input', () => {
    expect(auditContactData([]).score).toBe(0);
    expect(auditContactData(null as never).total).toBe(0);
  });
});
