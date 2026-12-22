/**
 * A tree file locked with a password, so it can be put behind a public link or
 * sent through any app without strangers being able to read it.
 *
 *   magic "CTWLOCK1" · iterations (uint32) · salt (16) · iv (12) · AES-256-GCM
 *
 * The encrypted part holds a small JSON header (the original file name) and
 * the file. Everything before it is authenticated too, so a changed iteration
 * count or a damaged file fails like a wrong password does.
 */
const MAGIC = new TextEncoder().encode('CTWLOCK1');
const SALT = MAGIC.length + 4;
const IV = SALT + 16;
const BODY = IV + 12;
/** OWASP's figure for PBKDF2-HMAC-SHA256. */
const ITERATIONS = 600_000;
/** More than this is a file made to hang the reader, not to protect it. */
const MAX_ITERATIONS = 10_000_000;

export const LOCKED_EXTENSION = '.locked';
export const MIN_PASSWORD_LENGTH = 8;

/** Wrong password, or a damaged file: the cipher cannot tell which. */
export class WrongPasswordError extends Error {
  constructor() {
    super('Wrong password, or the file is damaged.');
    this.name = 'WrongPasswordError';
  }
}

export function isLockedFile(bytes) {
  return bytes.length > BODY && MAGIC.every((byte, index) => bytes[index] === byte);
}

async function deriveKey(password, salt, iterations) {
  const { subtle } = globalThis.crypto;
  // The same password typed on two keyboards can differ in how é or آ is composed.
  const material = await subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function lockFile(bytes, password, { name = 'tree.mftpkg', iterations = ITERATIONS } = {}) {
  const header = new TextEncoder().encode(JSON.stringify({ name }));
  const plain = new Uint8Array(4 + header.length + bytes.length);
  new DataView(plain.buffer).setUint32(0, header.length);
  plain.set(header, 4);
  plain.set(bytes, 4 + header.length);

  const prefix = new Uint8Array(BODY);
  prefix.set(MAGIC);
  new DataView(prefix.buffer).setUint32(MAGIC.length, iterations);
  globalThis.crypto.getRandomValues(prefix.subarray(SALT));
  const key = await deriveKey(password, prefix.slice(SALT, IV), iterations);
  const body = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: prefix.slice(IV), additionalData: prefix }, key, plain);

  const file = new Uint8Array(BODY + body.byteLength);
  file.set(prefix);
  file.set(new Uint8Array(body), BODY);
  return file;
}

/** Resolves to `{ name, bytes }`, or rejects with WrongPasswordError. */
export async function unlockFile(file, password) {
  const prefix = file.slice(0, BODY);
  const iterations = new DataView(prefix.buffer).getUint32(MAGIC.length);
  if (!isLockedFile(file) || !iterations || iterations > MAX_ITERATIONS) throw new WrongPasswordError();
  const key = await deriveKey(password, prefix.slice(SALT, IV), iterations);
  let plain;
  try {
    plain = new Uint8Array(await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: prefix.slice(IV), additionalData: prefix }, key, file.slice(BODY),
    ));
  } catch {
    throw new WrongPasswordError();
  }
  const start = 4 + new DataView(plain.buffer).getUint32(0);
  const { name } = JSON.parse(new TextDecoder().decode(plain.subarray(4, start)));
  return { name, bytes: plain.slice(start) };
}
