/** Report and book themes as the colours of a printed document, hex without `#`. */

const PLAIN = { paper: '', ink: '1a1d27', heading: '1a1d27', accent: '1f6b4a', muted: '5b6270', line: 'c9cdd6', tableHead: 'f1f3f5', stripe: 'f6f7f8' };

const THEMES = {
  plain: PLAIN,
  soft: { ...PLAIN, paper: 'f7f8fb', tableHead: 'e9ecf2', stripe: 'eff1f6' },
  sepia: { paper: 'fbf6e8', ink: '3a2a14', heading: '3a2a14', accent: '7a4f1d', muted: '75624a', line: 'd6c7a8', tableHead: 'f1e7cd', stripe: 'f6eeda' },
  BlackAndWhite: { ...PLAIN, ink: '111111', heading: '111111', accent: '111111', line: '111111' },
  Forest: { paper: 'f3f0df', ink: '203b2c', heading: '294d37', accent: '52734d', muted: '56695a', line: '78946f', tableHead: 'e2e4cb', stripe: 'ebebd6' },
  PictureWithWhiteText: { paper: 'f6f7f9', ink: '172033', heading: '24364b', accent: '496987', muted: '58657a', line: '9eb2ca', tableHead: 'e3e9f0', stripe: 'edf0f5' },
  Modern: { paper: 'f7f9fc', ink: '172033', heading: '285d91', accent: '356aa0', muted: '58657a', line: '7ca4ca', tableHead: 'e4edf6', stripe: 'eef3f9' },
  Magenta: { paper: 'fff4fb', ink: '481037', heading: '8f145f', accent: 'b11978', muted: '7a4c6b', line: 'd46aa8', tableHead: 'fbdff0', stripe: 'fdebf6' },
  Pure: { ...PLAIN, ink: '252525', heading: '252525', accent: '5f5f5f', line: 'bbbbbb' },
};

/** Covers printed on a page of colour; the other themes keep theirs plain. */
const COVERS = { Forest: '294d37', PictureWithWhiteText: '24364b', Modern: '285d91', Magenta: '8f145f' };

/** The theme's colours, with the page background chosen beside it laid over its own. */
export function documentLook(theme, pageStyle = {}) {
  const look = {
    ...(THEMES[theme?.id] || PLAIN),
    ...(COVERS[theme?.id] ? { cover: { paper: COVERS[theme.id], ink: 'ffffff' } } : {}),
  };
  const background = pageStyle.background === 'sepia' ? 'fbf6e8' : pageStyle.background === 'soft' ? 'f7f8fb' : '';
  return background && !look.paper ? { ...look, paper: background } : look;
}
