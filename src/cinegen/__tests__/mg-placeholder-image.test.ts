import { describe, it, expect } from 'vitest';
import { isDanglingImageId, withPlaceholderImages, placeholderImageUrl } from '../lib/occ/mg-templates';

describe('mg templates: image props that are a bare id with no file', () => {
  it('recognises a bare id but not a path, URL, data URL, empty value or number', () => {
    expect(isDanglingImageId('52fdeacd8c')).toBe(true);
    expect(isDanglingImageId('04ff45a7b0')).toBe(true);
    for (const v of ['', 'https://images.unsplash.com/photo-1', '/img/a.png', 'data:image/png;base64,AAAA', 'a.png', 1234567890, null, undefined]) expect(isDanglingImageId(v)).toBe(false);
  });
  it('replaces only image-type props that dangle', () => {
    const schema = [{ key: 'bg', type: 'image' }, { key: 'photo', type: 'image' }, { key: 'title', type: 'text' }];
    const out = withPlaceholderImages({ bg: '52fdeacd8c', photo: 'https://x.test/a.jpg', title: 'abcdefghij' }, schema);
    expect(out.bg).toMatch(/^data:image\/png;base64,/);
    expect(out.bg).toBe(placeholderImageUrl());
    expect(out.photo).toBe('https://x.test/a.jpg');
    expect(out.title).toBe('abcdefghij');
  });
});
