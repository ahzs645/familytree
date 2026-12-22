/** Upper halves (0x80–0xFF) of the single-byte encodings GEDCOM files use. */
const WINDOWS_1252 = '€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8dŽ\x8f\x90‘’“”•–—˜™š›œ\x9džŸ'
  + Array.from({ length: 96 }, (_, i) => String.fromCharCode(0xa0 + i)).join('');
const MACINTOSH = 'ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»…\u00a0ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔ\uf8ffÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ';

const LABELS: Record<string, 'utf-16le' | 'windows-1252' | 'macintosh'> = {
  'utf-16le': 'utf-16le', 'utf-16': 'utf-16le', 'windows-1252': 'windows-1252', 'iso-8859-1': 'windows-1252', latin1: 'windows-1252', macintosh: 'macintosh',
};

const CHUNK = 8192;

export function decodeLegacy(bytes: Uint8Array, encoding: 'utf-16le' | 'windows-1252' | 'macintosh'): string {
  let out = '';
  if (encoding === 'utf-16le') {
    const start = bytes[0] === 0xff && bytes[1] === 0xfe ? 2 : 0;
    for (let i = start; i + 1 < bytes.length; i += CHUNK * 2) {
      const units: number[] = [];
      for (let j = i; j + 1 < Math.min(bytes.length, i + CHUNK * 2); j += 2) units.push(bytes[j]! | (bytes[j + 1]! << 8));
      out += String.fromCharCode(...units);
    }
    return out;
  }
  const table = encoding === 'macintosh' ? MACINTOSH : WINDOWS_1252;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    let part = '';
    for (const byte of bytes.subarray(i, i + CHUNK)) part += byte < 0x80 ? String.fromCharCode(byte) : table[byte - 0x80];
    out += part;
  }
  return out;
}

/** Adds the missing encodings to a runtime whose TextDecoder rejects them. */
export function installTextDecoder(scope: { TextDecoder?: typeof TextDecoder } = globalThis) {
  const Native = scope.TextDecoder;
  if (!Native) return;
  try {
    for (const label of ['utf-16le', 'windows-1252', 'macintosh']) new Native(label);
    return;
  } catch {
    // Fall through: at least one encoding is missing.
  }
  function Decoder(label = 'utf-8', options?: TextDecoderOptions) {
    const legacy = LABELS[label.toLowerCase()];
    if (!legacy) return new Native!(label, options);
    return {
      encoding: legacy,
      decode: (input: ArrayBuffer | ArrayBufferView = new Uint8Array()) => decodeLegacy(
        ArrayBuffer.isView(input) ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input),
        legacy,
      ),
    };
  }
  scope.TextDecoder = Decoder as unknown as typeof TextDecoder;
}
