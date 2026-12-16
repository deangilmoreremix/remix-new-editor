# Browser compatibility

| Capability | Chromium (headless, this container) | Firefox | Safari |
|---|---|---|---|
| `measureText` layout, explicit-row text drawing | verified | not tested | not tested |
| `Intl.Segmenter` (CJK/Thai breaks, grapheme split) | verified (CJK DOM check); falls back to whitespace/`Array.from` if absent | not tested | not tested |
| `direction: rtl` on text layers | verified | not tested | not tested |
| Web-renderer still export of the above | verified | not tested | not tested |
