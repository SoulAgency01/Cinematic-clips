export type SetPresetId = 'twilight_square_wide' | 'balcony_twilight_bokeh' | 'close_townhouse_bokeh';

export interface BuildingSpec {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  roofH: number;
  windows: Array<[number, number]>; // local [dx, dy]
  litColor: string;
}

export interface SetPresetConfig {
  id: SetPresetId;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  keyIntensity: number;
  rimIntensity: number;
  buildings: BuildingSpec[];
  showParapet?: boolean;
}

export const SET_PRESETS: Record<SetPresetId, SetPresetConfig> = {
  twilight_square_wide: {
    id: 'twilight_square_wide',
    skyTop: '#0d1430',
    skyMid: '#1c2b59',
    skyHorizon: '#3c436b',
    fogColor: '#161f42',
    fogDensity: 0.045,
    keyIntensity: 2.55,
    rimIntensity: 1.9,
    buildings: [
      {x: -3.8, z: -5.6, w: 2.6, h: 6.2, d: 2.0, roofH: 1.8, windows: [[-0.65, 2.2], [0.65, 2.2], [-0.65, 4.1], [0.65, 4.1]], litColor: '#ff9c2a'},
      {x: -1.1, z: -7.2, w: 2.5, h: 5.4, d: 2.0, roofH: 1.7, windows: [[-0.6, 2.0], [0.6, 2.0], [0.0, 3.8]], litColor: '#ffd24a'},
      {x: 1.5, z: -6.8, w: 2.6, h: 5.9, d: 2.0, roofH: 1.8, windows: [[-0.65, 2.1], [0.65, 2.1], [-0.65, 4.0], [0.65, 4.0]], litColor: '#ff8f1f'},
      {x: 4.1, z: -5.3, w: 2.8, h: 6.4, d: 2.0, roofH: 1.9, windows: [[-0.7, 2.4], [0.7, 2.4], [-0.7, 4.3], [0.7, 4.3]], litColor: '#ffaa33'},
    ],
  },
  balcony_twilight_bokeh: {
    id: 'balcony_twilight_bokeh',
    skyTop: '#0b1026',
    skyMid: '#19264f',
    skyHorizon: '#42364a',
    fogColor: '#141a38',
    fogDensity: 0.055,
    keyIntensity: 2.8,
    rimIntensity: 2.2,
    showParapet: true,
    buildings: [
      {x: -4.2, z: -6.4, w: 2.4, h: 4.8, d: 2.0, roofH: 1.5, windows: [[-0.5, 2.1], [0.5, 2.1]], litColor: '#ff9926'},
      {x: 4.2, z: -6.2, w: 2.5, h: 5.0, d: 2.0, roofH: 1.6, windows: [[-0.55, 2.2], [0.55, 2.2]], litColor: '#ffbf3b'},
    ],
  },
  close_townhouse_bokeh: {
    id: 'close_townhouse_bokeh',
    skyTop: '#0d1430',
    skyMid: '#1b2852',
    skyHorizon: '#31375a',
    fogColor: '#141c3c',
    fogDensity: 0.052,
    keyIntensity: 2.5,
    rimIntensity: 2.05,
    buildings: [
      {x: -2.05, z: -4.2, w: 2.5, h: 6.2, d: 1.8, roofH: 1.6, windows: [[-0.55, 2.1], [0.55, 2.1], [-0.55, 3.6], [0.55, 3.6]], litColor: '#ff9d2b'},
      {x: 2.05, z: -4.3, w: 2.5, h: 6.0, d: 1.8, roofH: 1.6, windows: [[-0.55, 2.2], [0.55, 2.2], [0.0, 3.7]], litColor: '#ffd44f'},
    ],
  },
};
