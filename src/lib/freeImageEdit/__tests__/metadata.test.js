import { describe, it, expect } from 'vitest';
import { readExif, summarizeMetadata, metadataCategories, describeRemoved, toBytes } from '../metadata.js';
import { markerOnlyJpeg, buildTiffExif } from './fixtures/exifJpeg.js';

describe('readExif on a hand-built JPEG with GPS', () => {
  it('finds camera, date and a GPS position near the Eiffel Tower', async () => {
    const tags = await readExif(markerOnlyJpeg({ make: 'Canon', model: 'Canon EOS 5D', gps: { lat: 48.8584, lon: 2.2945 } }));
    expect(tags.Make).toBe('Canon'); expect(tags.Model).toBe('Canon EOS 5D');
    expect(tags.latitude).toBeCloseTo(48.8584, 2); expect(tags.longitude).toBeCloseTo(2.2945, 2);
    expect(metadataCategories(tags)).toEqual(['GPS location', 'camera model', 'date']);
  });
  it('southern / western positions are negative', async () => {
    const tags = await readExif(markerOnlyJpeg({ gps: { lat: -33.8568, lon: -70.1 } }));
    expect(tags.latitude).toBeCloseTo(-33.8568, 2); expect(tags.longitude).toBeCloseTo(-70.1, 2);
  });
  it('returns null for a picture without metadata and for junk', async () => {
    expect(await readExif(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]))).toBeNull();
    expect(await readExif(new Uint8Array([1, 2, 3, 4, 5]))).toBeNull();
  });
  it('accepts a Blob', async () => {
    const tags = await readExif(new Blob([markerOnlyJpeg({})], { type: 'image/jpeg' }));
    expect(tags.Make).toBe('TestCam');
  });
});

describe('summarizeMetadata', () => {
  it('writes readable lines', async () => {
    const s = summarizeMetadata(await readExif(markerOnlyJpeg({ make: 'Canon', model: 'Canon EOS 5D' })));
    const by = Object.fromEntries(s.fields.map((f) => [f.label, f.value]));
    expect(by.Camera).toBe('Canon EOS 5D'); // the maker is not repeated
    expect(by['GPS location']).toMatch(/^48\.85\d+, 2\.29\d+$/); expect(by.Taken).toBe('2023-07-04 12:30:00'); expect(s.hasGps).toBe(true);
  });
  it('is empty for no metadata', () => expect(summarizeMetadata(null)).toEqual({ fields: [], categories: [], hasGps: false }));
  it('formats exposure settings', () => {
    const s = summarizeMetadata({ FNumber: 2.8, ExposureTime: 0.008, ISO: 200, FocalLength: 35, Software: 'Photoshop' });
    expect(s.fields.find((f) => f.label === 'Exposure').value).toBe('f/2.8 · 1/125 s · ISO 200 · 35 mm');
    expect(s.categories).toEqual(['software', 'exposure settings']);
  });
});

describe('describeRemoved', () => {
  it('lists what disappeared', () => {
    const before = { Make: 'X', Model: 'Y', latitude: 1, longitude: 2, DateTimeOriginal: new Date() };
    expect(describeRemoved(before, null)).toBe('Removed GPS location, camera model, date');
  });
  it('says so when nothing was there, and when something stayed', () => {
    expect(describeRemoved(null, null)).toMatch(/No location, camera or date/);
    expect(describeRemoved({ Make: 'X', Software: 'S' }, { Software: 'S' })).toBe('Removed camera model. Could not remove software');
  });
});

describe('fixtures and helpers', () => {
  it('the built TIFF block is big-endian and 8-byte aligned at IFD0', () => {
    const t = buildTiffExif({});
    expect([...t.slice(0, 4)]).toEqual([0x4d, 0x4d, 0, 42]); expect([...t.slice(4, 8)]).toEqual([0, 0, 0, 8]);
  });
  it('toBytes handles Uint8Array, ArrayBuffer and Blob', async () => {
    const u = Uint8Array.from([1, 2, 3]);
    expect(await toBytes(u)).toBe(u); expect([...(await toBytes(u.buffer))]).toEqual([1, 2, 3]); expect([...(await toBytes(new Blob([u])))]).toEqual([1, 2, 3]);
  });
});
