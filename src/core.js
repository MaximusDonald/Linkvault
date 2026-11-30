export function normalizeUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) throw new Error('URL obligatoire.');
  const hasHttpProtocol = raw.toLowerCase().startsWith('http://') || raw.toLowerCase().startsWith('https://');
  const candidate = hasHttpProtocol ? raw : `https://${raw}`;
  const parsed = new URL(candidate);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Seules les URL HTTP et HTTPS sont acceptées.');
  return parsed.href;
}

export function filterAndSortBookmarks(bookmarks, { query = '', category = 'Toutes', tag = 'Tous les tags', favoritesOnly = false, sort = 'newest' } = {}) {
  const needle = query.trim().toLocaleLowerCase('fr');
  const filtered = bookmarks.filter((item) => {
    const haystack = [item.title, item.url, item.description, item.category, ...(item.tags ?? [])].join(' ').toLocaleLowerCase('fr');
    return (!needle || haystack.includes(needle))
      && (category === 'Toutes' || item.category === category)
      && (tag === 'Tous les tags' || (item.tags ?? []).includes(tag))
      && (!favoritesOnly || item.is_favorite);
  });
  const date = (item) => new Date(item.created_at ?? 0).getTime();
  return filtered.sort((a, b) => {
    if (sort === 'oldest') return date(a) - date(b);
    if (sort === 'title-asc') return a.title.localeCompare(b.title, 'fr', { sensitivity: 'base' });
    if (sort === 'title-desc') return b.title.localeCompare(a.title, 'fr', { sensitivity: 'base' });
    if (sort === 'domain') return new URL(a.url).hostname.localeCompare(new URL(b.url).hostname);
    return date(b) - date(a);
  });
}

export function getDomain(value) {
  try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return value; }
}
