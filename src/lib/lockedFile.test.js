import { describe, expect, it } from 'vitest';
import { WrongPasswordError, isLockedFile, lockFile, unlockFile } from './lockedFile.js';

const bytes = new Uint8Array(5000).map((_, index) => index % 251);
const lock = (password) => lockFile(bytes, password, { name: 'عائلة.mftpkg', iterations: 1000 });

describe('locked tree files', () => {
  it('gives back the file and its name', async () => {
    const file = await lock('كلمة السر 1');
    expect(isLockedFile(file)).toBe(true);
    expect(isLockedFile(bytes)).toBe(false);
    const opened = await unlockFile(file, 'كلمة السر 1');
    expect(opened.name).toBe('عائلة.mftpkg');
    expect(opened.bytes).toEqual(bytes);
  });

  it('says nothing about the contents without the password', async () => {
    const file = await lock('correct horse');
    await expect(unlockFile(file, 'correct hors')).rejects.toBeInstanceOf(WrongPasswordError);
    expect(new TextDecoder().decode(file)).not.toContain('mftpkg');
  });

  it('refuses a file that was changed, its settings included', async () => {
    for (const at of [11, 20, 200]) {
      const file = await lock('correct horse');
      file[at] ^= 1;
      await expect(unlockFile(file, 'correct horse')).rejects.toBeInstanceOf(WrongPasswordError);
    }
  });

  it('never encrypts the same tree to the same bytes', async () => {
    expect(await lock('correct horse')).not.toEqual(await lock('correct horse'));
  });

  it('accepts the same password composed another way', async () => {
    const file = await lock('caf\u00e9 2000');
    expect((await unlockFile(file, 'cafe\u0301 2000')).bytes.length).toBe(bytes.length);
  });
});
