import { describe, expect, it } from 'vitest';
import { describeModelError } from '../errors';

describe('describeModelError', () => {
  it('missing runtime file -> engine-files message, not a raw stack', () => {
    const m = describeModelError(new TypeError('Failed to fetch dynamically imported module: https://x.test/smartsales-ort/1.2/ort-wasm-simd-threaded.jsep.mjs'));
    expect(m).toMatch(/engine files could not be loaded/);
    expect(m).toMatch(/Reload/);
  });
  it('no available backend (ORT wraps the import failure)', () => {
    expect(describeModelError(new Error('no available backend found. ERR: [wasm] TypeError: Failed to fetch dynamically imported module'))).toMatch(/engine files/);
  });
  it('network failure while downloading weights', () => {
    expect(describeModelError(new TypeError('Failed to fetch'))).toMatch(/could not be downloaded/);
    expect(describeModelError(new Error('net::ERR_INTERNET_DISCONNECTED'))).toMatch(/internet connection/);
  });
  it('out of memory, missing files, quota', () => {
    expect(describeModelError(new Error('std::bad_alloc'))).toMatch(/ran out of memory/);
    expect(describeModelError(new Error('Could not locate file: "https://huggingface.co/x/resolve/main/onnx/model.onnx".'))).toMatch(/not be found on Hugging Face/);
    expect(describeModelError(new DOMException('full', 'QuotaExceededError'))).toMatch(/no room|downloaded|storage/i);
  });
  it('keeps numeric runtime codes and unknown messages as they are', () => {
    expect(describeModelError(123456)).toBe('Runtime error code 123456');
    expect(describeModelError(new Error('something odd'))).toBe('something odd');
  });
});
