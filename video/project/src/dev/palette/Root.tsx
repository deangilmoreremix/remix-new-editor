import React from 'react';
import { Composition } from 'remotion';
import { CommandPaletteSummon, PALETTE_BEATS } from '../../sc/shots/CommandPaletteSummon';
import { beatF } from '../../sc/beat';

const D = beatF(PALETTE_BEATS);
const Comp: React.FC = () => <CommandPaletteSummon D={D} />;

export const Root: React.FC = () => (
  <Composition id="CommandPaletteSummon" component={Comp} durationInFrames={D} fps={30} width={1920} height={1080} />
);
