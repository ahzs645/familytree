/**
 * Hand a finished file to the browser's downloads, locked first when there is
 * a password. Every tree export ends here, so all of them can be locked.
 */
export async function saveFile(blob, filename, { password = '' } = {}) {
  const file = password ? await lockedCopy(blob, filename, password) : { blob, filename };
  const url = URL.createObjectURL(file.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 200);
}

/** A title as a file name: letters of every script stay, what file systems refuse goes. */
export function fileNameFrom(title, fallback) {
  return String(title || '')
    .replace(/[^\p{L}\p{M}\p{N}-]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || fallback;
}

async function lockedCopy(blob, filename, password) {
  const { LOCKED_EXTENSION, lockFile } = await import('./lockedFile.js');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return {
    blob: new Blob([await lockFile(bytes, password, { name: filename })], { type: 'application/octet-stream' }),
    filename: `${filename}${LOCKED_EXTENSION}`,
  };
}
