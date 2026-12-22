import { describe, expect, it } from 'vitest';
import { toCssHexColor } from './labelColors.js';

describe('toCssHexColor', () => {
  it('reads the colour an imported label carries', () => {
    // Every imported label is stored this way. Read as "no colour", all three
    // of a tree's labels were painted the same default blue.
    expect(toCssHexColor('rgb(0 255 0)')).toBe('#00ff00');
    expect(toCssHexColor('rgb(255, 0, 0)')).toBe('#ff0000');
    expect(toCssHexColor('rgb(0 0 255 / 0.5)')).toBe('#0000ff');
  });

  it('reads MacFamilyTree components and plain hex', () => {
    expect(toCssHexColor('0.000000;1.000000;0.000000')).toBe('#00ff00');
    expect(toCssHexColor('0.2 0.4 0.6')).toBe('#336699');
    expect(toCssHexColor('#ABC')).toBe('#aabbcc');
    expect(toCssHexColor('')).toBe('');
    expect(toCssHexColor('tomato')).toBe('');
  });
});
