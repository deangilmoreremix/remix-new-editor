import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8');
const studio = read('src/components/SmartVideoViral.js');

describe('Smart Video Viral links and messages', () => {
  it('shows a Source link only when there is one, and keeps the original post address', () => {
    expect(studio).not.toContain("recordUrl || '#'");
    expect(studio.match(/url: source\.url \|\| ''/g)).toHaveLength(3);
  });
  it('puts messages above popups', () => {
    const z = Number(read('src/lib/loading.js').match(/z-\[(\d+)\] flex flex-col gap-2 pointer-events-none/)[1]);
    expect(z).toBeGreaterThan(100000);
  });
});
