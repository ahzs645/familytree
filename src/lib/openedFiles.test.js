import { describe, expect, it } from 'vitest';
import { listenForOpenedFiles, onOpenedFile } from './openedFiles.js';

describe('files opened with the installed app', () => {
  it('hands over a file that came before the page, then later ones', async () => {
    let open;
    listenForOpenedFiles({ launchQueue: { setConsumer: (consumer) => { open = consumer; } } });
    const handle = (name) => ({ files: [{ getFile: async () => ({ name }) }] });
    await open(handle('early.ged'));
    const seen = [];
    const stop = onOpenedFile((file) => seen.push(file.name));
    await open({ files: [] });
    await open(handle('later.mftpkg'));
    stop();
    await open(handle('waiting.ged'));
    expect(seen).toEqual(['early.ged', 'later.mftpkg']);
    onOpenedFile((file) => seen.push(file.name))();
    expect(seen[2]).toBe('waiting.ged');
  });

  it('does nothing where the browser cannot open files', () => {
    expect(() => listenForOpenedFiles({})).not.toThrow();
  });
});
