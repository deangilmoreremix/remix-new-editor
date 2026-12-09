// Campaign Studio "full process" reel. Recipes: word-relay-filmstrip (open, step 1) / scanline-assemble-flyin (fresh; steps 2, 4, 6, 7: down, up, down, up)
// / deck-deal-flyin as real-UI-card deals (steps 3 chips, 5 concept cards, 8 result cards) / scan-bracket-sweep (result) / brand-frame-snap (close).
import React from 'react';
import { StudioItem } from '../StudioFilm';
import { Open } from './campaign/Open';
import { Scan, GOAL_PIECES, DIRECTION_PIECES, SELECT_PIECES, ASSETS_PIECES } from './campaign/Scan';
import { Deck, CHIPS, CONCEPTS, RESULT_CARDS } from './campaign/Deck';
import { Result } from './campaign/Result';
import { Close } from './campaign/Close';
import { stepFile } from './campaign/common';

const scanSfx = [{ at: 12, src: 'sweep-fast', vol: 0.3 }, { at: 70, src: 'hit-weak', vol: 0.25 }, { at: 104, src: 'sparkle-touch', vol: 0.25 }];
const deckSfx = [{ at: 22, src: 'air-woosh-quick', vol: 0.3 }, { at: 40, src: 'swoosh-quick', vol: 0.3 }, { at: 66, src: 'hit-weak', vol: 0.3 }];

export const CAMPAIGN_ITEMS: StudioItem[] = [
  { id: 'cp-open', beats: 10, render: () => <Open />, sfx: [{ at: 14, src: 'transition-soft', vol: 0.4 }, { at: 62, src: 'transition-snap', vol: 0.3 }, { at: 108, src: 'transition-snap', vol: 0.3 }] },
  { id: 'cp-s2', beats: 10, render: () => <Scan n={2} file={stepFile(2)} pieces={GOAL_PIECES} dir="down" />, sfx: scanSfx },
  { id: 'cp-s3', beats: 9, render: () => <Deck n={3} file={stepFile(3)} pieces={CHIPS} pile={{ x: 1400, y: 300 }} cover="#030303" />, sfx: deckSfx },
  { id: 'cp-s4', beats: 10, render: () => <Scan n={4} file={stepFile(4)} pieces={DIRECTION_PIECES} dir="up" />, sfx: scanSfx },
  { id: 'cp-s5', beats: 9, render: () => <Deck n={5} file={stepFile(5)} pieces={CONCEPTS} pile={{ x: 1000, y: 540 }} cover="#050505" mirror />, sfx: deckSfx },
  { id: 'cp-s6', beats: 10, render: () => <Scan n={6} file={stepFile(6)} pieces={SELECT_PIECES} dir="down" />, sfx: scanSfx },
  { id: 'cp-s7', beats: 10, render: () => <Scan n={7} file={stepFile(7)} pieces={ASSETS_PIECES} dir="up" />, sfx: scanSfx },
  { id: 'cp-s8', beats: 9, render: () => <Deck n={8} file={stepFile(8)} pieces={RESULT_CARDS} pile={{ x: 700, y: 560 }} cover="#030303" />, sfx: deckSfx },
  { id: 'cp-result', beats: 14, render: () => <Result />, sfx: [{ at: 4, src: 'riser-cine', vol: 0.3 }, { at: 18, src: 'sparkle', vol: 0.3 }, { at: 30, src: 'sparkle-touch', vol: 0.3 }] },
  { id: 'cp-close', beats: 8, render: () => <Close />, sfx: [{ at: 14, src: 'swoosh-quick', vol: 0.4 }, { at: 80, src: 'click-camera', vol: 0.5 }] },
];
export const CAMPAIGN_BEATS = CAMPAIGN_ITEMS.reduce((a, i) => a + i.beats, 0);
