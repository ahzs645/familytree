/**
 * Packs many small pictures (names, titles, photos) into a few large ones, so
 * that hundreds of them are drawn in a handful of calls. Works in pixels.
 */
export class Atlas {
  constructor(size = 2048, gap = 4) {
    this.size = size;
    this.gap = gap;
    this.pages = [];
  }

  /** Reserve `width` × `height`; returns { page, x, y, width, height }. */
  add(width, height) {
    const w = Math.min(this.size, Math.ceil(width));
    const h = Math.min(this.size, Math.ceil(height));
    let page = this.pages.at(-1);
    let shelf = page?.shelves.find((candidate) => candidate.height >= h && candidate.height <= h * 1.35 + 8 && candidate.x + w <= this.size);
    if (!shelf) {
      if (!page || page.y + h > this.size) {
        page = { index: this.pages.length, shelves: [], y: 0 };
        this.pages.push(page);
      }
      shelf = { x: 0, y: page.y, height: h };
      page.shelves.push(shelf);
      page.y += h + this.gap;
    }
    const place = { page: page.index, x: shelf.x, y: shelf.y, width: w, height: h };
    shelf.x += w + this.gap;
    return place;
  }

  /** Height really used by a page, rounded up to a power of two. */
  heightOf(index) {
    const used = this.pages[index].y;
    let height = 64;
    while (height < used) height *= 2;
    return Math.min(this.size, height);
  }
}
