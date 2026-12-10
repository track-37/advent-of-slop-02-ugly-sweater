// Image search for the sweater: no server, so no Google — instead the two
// open image sources that speak CORS to a browser: Wikimedia Commons and
// Openverse. Anything that cannot be fetched as a blob is refused, because a
// tainted canvas cannot be knitted.

export interface SearchResult {
  id: string;
  title: string;
  thumb: string;
  page: string;
  source: 'wikimedia' | 'openverse';
}

async function commonsSearch(q: string): Promise<SearchResult[]> {
  const url =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search' +
    '&gsrsearch=' +
    encodeURIComponent(q) +
    '&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=320';
  const res = await fetch(url);
  if (!res.ok) throw new Error(`commons ${res.status}`);
  const data = (await res.json()) as {
    query?: {
      pages?: Record<string, { title?: string; imageinfo?: Array<{ thumburl?: string; mime?: string }> }>;
    };
  };
  const pages = data.query?.pages ?? {};
  const out: SearchResult[] = [];
  for (const [pid, page] of Object.entries(pages)) {
    const info = page.imageinfo?.[0];
    const thumb = info?.thumburl;
    const mime = info?.mime ?? '';
    if (thumb === undefined || !mime.startsWith('image/')) continue;
    out.push({
      id: `wm-${pid}`,
      title: (page.title ?? pid).replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, ''),
      thumb,
      page: `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(page.title ?? '')}`,
      source: 'wikimedia',
    });
  }
  return out;
}

async function openverseSearch(q: string): Promise<SearchResult[]> {
  const res = await fetch(
    'https://api.openverse.org/v1/images/?q=' + encodeURIComponent(q) + '&page_size=12',
  );
  if (!res.ok) throw new Error(`openverse ${res.status}`);
  const data = (await res.json()) as {
    results?: Array<{
      id: string;
      title?: string;
      thumbnail?: string;
      foreign_landing_url?: string;
    }>;
  };
  const out: SearchResult[] = [];
  for (const r of data.results ?? []) {
    if (r.thumbnail === undefined) continue;
    out.push({
      id: `ov-${r.id}`,
      title: r.title ?? '(untitled)',
      thumb: r.thumbnail,
      page: r.foreign_landing_url ?? '',
      source: 'openverse',
    });
  }
  return out;
}

/** Both sources at once; a dead source costs nothing but its share of the grid. */
export async function searchImages(q: string): Promise<SearchResult[]> {
  const settled = await Promise.allSettled([commonsSearch(q), openverseSearch(q)]);
  const out: SearchResult[] = [];
  for (const s of settled) {
    if (s.status === 'fulfilled') out.push(...s.value);
  }
  return out;
}

/**
 * Fetch an image as a blob, so the canvas never gets tainted and the knit
 * renderer can still read its pixels. Null means "this host says no".
 */
export async function fetchAsBlobUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/')) return null;
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
