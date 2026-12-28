import { describe, it, expect } from 'vitest';
import { resolveBlockConflicts, START, END } from '../../scripts/generatedConflicts.mjs';

const doc = (inside, outside = 'hand-written intro') => `${outside}\n${START}\n${inside}\n${END}\nhand-written outro\n`;
const conflict = (a, b) => `<<<<<<< HEAD\n${a}\n=======\n${b}\n>>>>>>> origin/develop`;

describe('resolveBlockConflicts (README and STUDIOS_AND_PAGES: only the generated catalog block is auto-resolved)', () => {
  it('drops a conflict inside the catalog block and keeps every hand-written line', () => {
    const out = resolveBlockConflicts(doc(`row 1\n${conflict('41 studios', '40 studios')}\nrow 2`));
    expect(out).toBe(doc('row 1\n41 studios\nrow 2'));
    expect(out).not.toMatch(/<<<<<<<|=======|>>>>>>>/);
  });
  it('resolves several hunks inside the block', () => {
    const out = resolveBlockConflicts(doc(`${conflict('a', 'b')}\nmid\n${conflict('c', 'd')}`));
    expect(out).toBe(doc('a\nmid\nc'));
  });
  it('refuses (returns null) when a conflict is outside the block, because that is hand-written text', () => {
    expect(resolveBlockConflicts(doc('row', conflict('mine', 'theirs')))).toBeNull();
  });
  it('refuses when a hunk straddles the block boundary', () => {
    expect(resolveBlockConflicts(`intro\n${START}\nrow\n${conflict(END, 'x')}\ntail\n`)).toBeNull();
  });
  it('leaves a file without conflicts unchanged', () => {
    expect(resolveBlockConflicts(doc('row'))).toBe(doc('row'));
  });
});
