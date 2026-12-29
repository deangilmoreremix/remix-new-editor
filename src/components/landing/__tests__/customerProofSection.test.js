import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { CustomerProofSection } from '../sections/CustomerProofSection.jsx';
import PROOF from '../../../data/customerProof.json';

const story = { id: 'a', name: 'Ann Example', year: '2018', product: 'VideoRemix', result: '$1 a month', detail: 'Detail.', quote: 'Quote.', video: 'https://example.com/v', photo: null };

describe('Customer proof landing section', () => {
  it('makes no customer claims while there are no customers', () => {
    const el = CustomerProofSection({ proof: { ...PROOF, stories: [], posts: [] } });
    expect(el.querySelector('h2').textContent).toContain('Real Campaigns');
    expect(el.textContent).not.toContain('not typical');
    expect(el.textContent).toContain('These companies are not SmartVideo customers.');
  });

  it('dates each story, names its product and adds the results notice', () => {
    const el = CustomerProofSection({ proof: { ...PROOF, stories: [story], posts: [] } });
    expect(el.textContent).toContain('VideoRemix, 2018');
    expect(el.textContent).toContain('not typical');
    expect(el.querySelector('figure a').getAttribute('href')).toBe(story.video);
  });

  it('every post image exists in public/', () => {
    for (const f of [...PROOF.posts.map((p) => p.image), ...PROOF.stories.flatMap((s) => s.photo ?? [])]) expect(fs.existsSync(path.join(process.cwd(), 'public', f)), f).toBe(true);
  });
});
