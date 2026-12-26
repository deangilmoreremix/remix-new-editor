import assert from 'node:assert/strict';
import { HELP_SOURCES, helpHeading, lookupHelp, normalizeLabel } from './helpLookup';

// Labels as the editor renders them, including shortcut suffixes and dynamic names.
const cases: ReadonlyArray<readonly [string, string]> = [
  ['Selection mode (V): drag to move / trim edges', 'selection mode'],
  ['Lock track (no moving / trimming / deleting / dropping)', 'lock track'],
  ['Favorite\uFF1Aclip.mp4', 'favorite:'],
  ['Manage clip.mp4', 'manage '],
  ['Send (Enter)', 'send ('],
  ['Settings \u00B7 API Keys', 'settings \u00B7'],
  ['Undo', 'undo$'],
  ['Export MP4', 'export mp4'],
  ['Export', 'export$'],
  ['Agent Brain', 'agent brain$'],
  ['OF OFox', 'pattern:api provider'],
  ['Anthropic \u00B7 Claude Code', 'pattern:subscription sign-in'],
  ['Ollama (Local)', 'pattern:local model server'],
  ['Open Quiet Prism', 'pattern:project card'],
];
for (const [label, key] of cases) assert.equal(lookupHelp(label)?.key, key, label);

// Exact keys must not swallow longer labels, and unknown labels must stay unmatched.
assert.equal(lookupHelp('Undo everything in the project'), null);
assert.equal(lookupHelp('Closed captions'), null);
assert.equal(lookupHelp('Shopper'), null);
assert.equal(lookupHelp('Open settings')?.key, 'open settings');
assert.equal(lookupHelp(''), null);
assert.equal(helpHeading('Selection mode (V): drag to move'), 'Selection mode');
assert.equal(normalizeLabel('  Favorite\uFF1A  A  '), 'favorite: a');

// Integrity: every entry says what it does and how to use it, in finished sentences, with one owner per key.
const seen = new Set<string>();
for (const source of HELP_SOURCES) {
  for (const [key, entry] of Object.entries(source)) {
    assert.ok(!seen.has(key), `duplicate help key ${key}`);
    seen.add(key);
    assert.equal(key, key.toLowerCase(), `help key must be lower case: ${key}`);
    assert.ok(entry.what.length >= 12, `${key}: what is too short`);
    for (const part of [entry.what, entry.how]) {
      assert.ok(part.length >= 8, `${key}: text too short`);
      assert.match(part, /[.!?]$/, `${key}: text must end with a full stop`);
      assert.ok(!/[\u4e00-\u9fff]/.test(part), `${key}: help text must be English`);
    }
  }
}
assert.ok(seen.size >= 90, `expected at least 90 help entries, found ${seen.size}`);
console.log(`helpLookup verification passed (${seen.size} entries)`);
