/** Public face of the minicar visuals: themes, track mesh, world and car builders. */
import * as THREE from 'three';
import { buildTrack3d } from './trackMesh';
import type { Track } from './track';

export { buildCar, type CarRig } from './car';
export { buildWorld, type World } from './env';

export const HALF_W = 1.6; // deck half width
export const WALL_H = 0.5;
export const DECK_Y = 0.14;

export const THEMES = {
  shop: { sky: 0x9ed0ff, fog: 0xc8dcec, ground: 0x6d6f73, track: 0x2f7fe0, wall: 0xf2f2f2, accent: 0xffd23a },
  roof: { sky: 0xff9a5a, fog: 0xe9ae8a, ground: 0x8d8a84, track: 0xe8452c, wall: 0xf4efe2, accent: 0x52bfe0 },
  hobby: { sky: 0x2a2320, fog: 0x2a2320, ground: 0x8a5a33, track: 0x22a866, wall: 0xf6f6f6, accent: 0xe8496a },
} as const;
export type Theme = keyof typeof THEMES;

export function buildTrackMesh(track: Track, shadows: boolean): THREE.Group {
  const th = THEMES[track.def.theme];
  return buildTrack3d(track, shadows, HALF_W, WALL_H, th.accent, th.track);
}
