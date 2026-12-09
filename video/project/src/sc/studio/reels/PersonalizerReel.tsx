// Personalizer reel. Open icon-field-colorize (columns sweep right->left) | process: sakuga-timing-shift (FRESH, steps 2,4,6,8) + wall-reveal-moves variant C
// wireframe-draw-on (steps 1,3,5,7) | result spectrum-morph-ui on the final step screenshot (results is empty) | close neon-triple-marquee.
import React from 'react';
import type { StudioItem } from '../StudioFilm';
import { Open, openSfx } from './personalizer/Open';
import { Sakuga, sakugaSfx } from './personalizer/Sakuga';
import { Wire, wireSfx, type Group } from './personalizer/Wire';
import { Result, resultSfx } from './personalizer/Result';
import { Close, closeSfx } from './personalizer/Close';
import { stepFile, type R } from './personalizer/common';

const row = (x0: number, x1: number, y: number, hh = 32): R => [x0, y - hh / 2, x1, y + hh / 2];
const T8: R[] = [[112, 378, 268, 472], [281, 378, 437, 472], [112, 485, 268, 580], [281, 485, 437, 580], [112, 594, 268, 688], [281, 594, 437, 688], [112, 701, 268, 796], [281, 701, 437, 796]];

const G1: Group[] = [
  { start: 20, stagger: 0, boxes: [[0, 76, 94, 1250]] },
  { start: 30, stagger: 0, boxes: [[112, 95, 1983, 228], [95, 280, 243, 320]] },
  { start: 40, stagger: 3, boxes: T8 },
  { start: 52, stagger: 4, boxes: [[487, 352, 1612, 1250], [1612, 325, 2000, 1250], [112, 1036, 437, 1080], [112, 1096, 437, 1140], [112, 1157, 437, 1201]] },
];
const G3: Group[] = [
  { start: 20, stagger: 3, boxes: [[112, 322, 268, 416], [281, 322, 437, 416], [112, 430, 268, 524], [281, 430, 437, 524]] },
  { start: 34, stagger: 3, boxes: [[112, 598, 181, 640], [190, 598, 318, 640], [328, 598, 395, 640], [112, 650, 221, 692], [231, 650, 298, 692], [308, 650, 388, 692]] },
  { start: 52, stagger: 4, boxes: [[112, 707, 236, 745], [247, 707, 368, 745], [112, 757, 437, 813], [112, 827, 437, 867], [112, 886, 437, 928]] },
  { start: 64, stagger: 0, boxes: [[487, 352, 1210, 1250], [112, 1035, 437, 1077]] },
];
const TOKEN_YS = [382, 420, 457, 495, 532, 570, 607, 645, 682, 720, 757, 795, 832, 870, 907, 945, 982, 1020, 1057, 1095, 1132, 1170];
const G5: Group[] = [
  { start: 20, stagger: 0, boxes: [[112, 315, 437, 347]] },
  { start: 26, stagger: 1.5, boxes: TOKEN_YS.map((y) => row(112, 437, y, 34)) },
  { start: 40, stagger: 0, boxes: [[487, 352, 1088, 1250]] },
];
const G7: Group[] = [
  { start: 20, stagger: 3, boxes: [[112, 370, 395, 412], [112, 422, 388, 464], [112, 480, 368, 517]] },
  { start: 34, stagger: 3, boxes: [[112, 536, 437, 578], [112, 597, 437, 639], [112, 658, 437, 700]] },
  { start: 48, stagger: 3, boxes: [[103, 768, 445, 804], [112, 810, 437, 846]] },
  { start: 56, stagger: 2, boxes: [881, 918, 956, 993, 1031, 1068, 1106, 1143, 1181, 1218].map((y) => row(112, 437, y, 34)) },
  { start: 70, stagger: 0, boxes: [[487, 352, 1290, 1250]] },
];

// Sakuga cards: 16:10 crops (display px) around the lime-highlighted control of each step
const C2: R = [90, 340, 650, 690];
const C4: R = [60, 360, 780, 810];
const C6: R = [1000, 520, 2000, 1145];
const C8: R = [88, 750, 888, 1250];

const WIRE_SFX = (at: number) => wireSfx(at);
export const PERSONALIZER_ITEMS: StudioItem[] = [
  { id: 'open', beats: 9, render: () => <Open />, sfx: openSfx() },
  { id: 's1', beats: 10, render: () => <Wire n={1} file={stepFile(1)} crop={[0, 0, 2000, 1250]} groups={G1} />, sfx: WIRE_SFX(88) },
  { id: 's2', beats: 10, render: () => <Sakuga n={2} file={stepFile(2)} crop={C2} />, sfx: sakugaSfx() },
  { id: 's3', beats: 10, render: () => <Wire n={3} file={stepFile(3)} crop={[90, 300, 1210, 1250]} groups={G3} />, sfx: WIRE_SFX(78) },
  { id: 's4', beats: 10, render: () => <Sakuga n={4} file={stepFile(4)} crop={C4} />, sfx: sakugaSfx() },
  { id: 's5', beats: 10, render: () => <Wire n={5} file={stepFile(5)} crop={[88, 300, 1088, 1250]} groups={G5} />, sfx: WIRE_SFX(90) },
  { id: 's6', beats: 10, render: () => <Sakuga n={6} file={stepFile(6)} crop={C6} />, sfx: sakugaSfx() },
  { id: 's7', beats: 10, render: () => <Wire n={7} file={stepFile(7)} crop={[90, 320, 1290, 1250]} groups={G7} />, sfx: WIRE_SFX(88) },
  { id: 's8', beats: 10, render: () => <Sakuga n={8} file={stepFile(8)} crop={C8} />, sfx: sakugaSfx() },
  { id: 'result', beats: 12, render: () => <Result startBeat={89} file={stepFile(8)} />, sfx: resultSfx() },
  { id: 'close', beats: 8, render: () => <Close />, sfx: closeSfx() },
];
export const PERSONALIZER_BEATS = PERSONALIZER_ITEMS.reduce((a, i) => a + i.beats, 0);
