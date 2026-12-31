// The two products share every film; only the palette, name and captures differ. Set REMOTION_APP=go|smartvid.
export const APP = (process.env.REMOTION_APP === 'go' ? 'go' : 'smartvid') as 'go' | 'smartvid';
export const T = APP === 'go'
  ? { name: 'SmartVideo GO', site: 'go.smartvid.app', bg: '#07090d', panel: '#0d1218', card: '#111820', line: '#1c2833', bar: '#3c4d5a', mid: '#8a9ba8', ink: '#f4fbfd', accent: '#22d3ee', accent2: '#28c98b', dark: '#041317' }
  : { name: 'SmartVid', site: 'smartvid.app', bg: '#070707', panel: '#101010', card: '#151515', line: '#272727', bar: '#4a4a4a', mid: '#9c9c9c', ink: '#fafafa', accent: '#d9ff00', accent2: '#22c55e', dark: '#101400' };
