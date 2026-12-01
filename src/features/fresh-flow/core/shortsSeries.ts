/** Pure helpers for playlist "Part N of M" navigation. No imports so they run under plain node tests. */

export type SeriesPlaylist = { id: string; title: string; shortIds: string[] };
export type SeriesPosition = {
  playlistId: string;
  title: string;
  /** 1-based part number. */
  part: number;
  total: number;
  prevId: string | null;
  nextId: string | null;
};

/** The first playlist with at least two Shorts that contains this Short. Playlists should be in the creator's order. */
export function seriesPosition(playlists: SeriesPlaylist[], shortId: string): SeriesPosition | null {
  for (const playlist of playlists) {
    const ids = playlist.shortIds;
    const index = ids.indexOf(shortId);
    if (index < 0 || ids.length < 2) continue;
    return {
      playlistId: playlist.id,
      title: playlist.title,
      part: index + 1,
      total: ids.length,
      prevId: index > 0 ? ids[index - 1] : null,
      nextId: index < ids.length - 1 ? ids[index + 1] : null,
    };
  }
  return null;
}

export function partLabel(position: SeriesPosition): string {
  return `Part ${position.part} of ${position.total}`;
}

export const SERIES_AUTOPLAY_KEY = "fresh-shorts-series-autoplay";
/** Series autoplay is on unless the person turned it off. */
export function readSeriesAutoplay(storage: Pick<Storage, "getItem"> | null | undefined): boolean {
  try { return storage?.getItem(SERIES_AUTOPLAY_KEY) !== "off"; } catch { return true; }
}
