import React from 'react';
import { Composition } from 'remotion';
import { CARDS } from './registry';
import { Film, filmLength } from './Film';
import { FILMS } from './films';
import { cuesFor } from './sfx';
export const Root: React.FC = () => <>
  {Object.keys(FILMS).map((id) => <Composition key={id} id={`film-${id}`} component={Film} defaultProps={{ id, bgm: true, sfx: cuesFor(id) }} durationInFrames={filmLength(id)} fps={30} width={1920} height={1080} />)}
  {Object.entries(CARDS).map(([id, c]) => <Composition key={id} id={id} component={c.C} durationInFrames={c.d} fps={30} width={1920} height={1080} />)}
</>;
