/**
 * Colours of the 3D scene. WebGL cannot read CSS variables, so the values the
 * scene shares with the page (background, card, text, people) are the hex
 * equivalents of the tokens in index.css. Change them together.
 *
 *   bands  the floor of each generation: [0] is the focus person's own, then
 *          one step fainter for every generation away from it
 */
export function makePalette(dark, lightingMode = 'normal') {
  const base = dark
    ? {
        dark: true,
        background: '#0E1412',
        grid: '#141C19',
        gridStrong: '#18211D',
        card: '#1D2824',
        cardRing: '#74C3A3',
        text: '#E6ECE9',
        muted: '#A3B0AA',
        shadow: '#050807',
        ambient: '#FFFFFF',
        keyLight: '#FFFFFF',
        fillLight: '#bad5ff',
        male: '#72A2DF',
        maleDeep: '#3F6FAF',
        female: '#DE829F',
        femaleDeep: '#A9506F',
        unknown: '#95A0A8',
        unknownDeep: '#67737B',
        ancestorLine: '#b49a54',
        descendantLine: '#d04fa4',
        partnerLine: '#9b8a69',
        connector: '#6B8478',
        accent: '#74C3A3',
        bands: ['#1F3A31', '#1B3029', '#182823', '#15211D', '#131C19'],
        bandText: '#A9BCB3',
      }
    : {
        dark: false,
        background: '#F6F8F7',
        grid: '#EEF2F0',
        gridStrong: '#E7ECE9',
        card: '#FFFFFF',
        cardRing: '#1E6B52',
        text: '#17211D',
        muted: '#56645E',
        shadow: '#8d929a',
        ambient: '#ffffff',
        keyLight: '#ffffff',
        fillLight: '#dceaff',
        male: '#4B7FC6',
        maleDeep: '#2F5C9A',
        female: '#C35580',
        femaleDeep: '#96365C',
        unknown: '#7B888F',
        unknownDeep: '#5B676D',
        ancestorLine: '#b4a13b',
        descendantLine: '#d62b92',
        partnerLine: '#9c8a64',
        connector: '#8FA59B',
        accent: '#1E6B52',
        bands: ['#D3E6DD', '#DEEBE5', '#E6EFEB', '#EBF2EF', '#EFF4F2'],
        bandText: '#4A5D55',
      };
  if (lightingMode === 'flat') {
    return { ...base, ambient: '#ffffff', keyLight: '#ffffff', fillLight: '#ffffff' };
  }
  if (lightingMode === 'sunset') {
    return { ...base, keyLight: '#ffb25d', fillLight: '#d36a9f', ambient: dark ? '#ffd2b8' : '#fff0dc' };
  }
  if (lightingMode === 'blue') {
    return { ...base, keyLight: '#d8e8ff', fillLight: '#8fbfff', ambient: dark ? '#dbe9ff' : '#ffffff' };
  }
  if (lightingMode === 'green') {
    return { ...base, keyLight: '#e2ffd7', fillLight: '#9adfbd', ambient: dark ? '#e6ffe4' : '#ffffff' };
  }
  if (lightingMode === 'violet') {
    return { ...base, keyLight: '#f1deff', fillLight: '#c8a1ff', ambient: dark ? '#f2e2ff' : '#ffffff' };
  }
  return base;
}
