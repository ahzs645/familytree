/**
 * Files opened with the installed app from the desktop's file manager ("Open
 * with"). They can arrive before any page is ready to import them, so the last
 * one waits here until a page asks.
 */
let waiting = null;
let receive = null;

export function listenForOpenedFiles(target = globalThis) {
  target.launchQueue?.setConsumer(async ({ files = [] }) => {
    if (!files.length) return;
    const file = await files[0].getFile();
    if (receive) receive(file);
    else waiting = file;
  });
}

/** Get files as they are opened, one already waiting included. Returns a stop function. */
export function onOpenedFile(handler) {
  receive = handler;
  if (waiting) {
    const file = waiting;
    waiting = null;
    handler(file);
  }
  return () => { if (receive === handler) receive = null; };
}
