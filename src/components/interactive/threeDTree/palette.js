/**
 * Colours the flat views draw with where a CSS class cannot reach: the hex
 * equivalents of the tokens in index.css. Change them together. (The 3D tree
 * has colours of its own, in src/lib/tree3d/palette.js.)
 *
 *   bands  the floor of each generation: [0] is the focus person's own, then
 *          one step fainter for every generation away from it
 */
export function makePalette(dark) {
  return dark
    ? {
        dark: true,
        background: '#0E1412',
        muted: '#A3B0AA',
        male: '#72A2DF',
        maleDeep: '#3F6FAF',
        female: '#DE829F',
        femaleDeep: '#A9506F',
        unknown: '#95A0A8',
        unknownDeep: '#67737B',
        bands: ['#1F3A31', '#1B3029', '#182823', '#15211D', '#131C19'],
        bandText: '#A9BCB3',
      }
    : {
        dark: false,
        background: '#F6F8F7',
        muted: '#56645E',
        male: '#4B7FC6',
        maleDeep: '#2F5C9A',
        female: '#C35580',
        femaleDeep: '#96365C',
        unknown: '#7B888F',
        unknownDeep: '#5B676D',
        bands: ['#D3E6DD', '#DEEBE5', '#E6EFEB', '#EBF2EF', '#EFF4F2'],
        bandText: '#4A5D55',
      };
}
