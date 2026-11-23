// Company size lookup helpers used by the dev server's /api/company-size endpoint (vite.config.js).
// Node-side only (uses fetch to call Wikidata).

export function sizeBucket(n) {
  if (n < 50) return 'Startup (<50)';
  if (n < 200) return 'Small (50-200)';
  if (n < 1000) return 'Mid (200-1000)';
  if (n < 5000) return 'Large (1000-5000)';
  return 'Enterprise (5000+)';
}

// Name variants to try against the table: exact, minus "(…)", minus "via …", minus ".ai"/" ai"
export function nameVariants(name) {
  const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const base = norm(name);
  const noParen = norm(base.replace(/\(.*?\)/g, ''));
  const noVia = norm(noParen.replace(/\bvia\b.*$/, ''));
  const noAi = norm(noVia.replace(/(\.ai|\s+ai)$/, ''));
  return [...new Set([base, noParen, noVia, noAi])].filter(Boolean);
}

// `fetchImpl` is injectable for tests.
export async function wikidataEmployees(name, fetchImpl = fetch) {
  const headers = { 'User-Agent': 'Metrix/1.0 (local dev tool)' };
  const api = 'https://www.wikidata.org/w/api.php';
  const search = await fetchImpl(`${api}?action=wbsearchentities&format=json&language=en&type=item&limit=5&search=${encodeURIComponent(name)}`, { headers }).then(r => r.json());
  const ids = (search.search || []).map(s => s.id);
  if (!ids.length) return null;
  const ents = await fetchImpl(`${api}?action=wbgetentities&format=json&props=claims|labels&languages=en&ids=${ids.join('|')}`, { headers }).then(r => r.json());
  // Search order is relevance order; take the first entity that has an employee count
  for (const id of ids) {
    const claims = ents.entities?.[id]?.claims?.P1128;
    if (!claims?.length) continue;
    // Prefer the most recent "point in time" (P585) value
    const dated = claims.map(c => ({
      n: Math.abs(Number(c.mainsnak?.datavalue?.value?.amount)),
      t: c.qualifiers?.P585?.[0]?.datavalue?.value?.time ?? '',
      preferred: c.rank === 'preferred',
    })).filter(c => Number.isFinite(c.n));
    if (!dated.length) continue;
    dated.sort((a, b) => (b.preferred - a.preferred) || b.t.localeCompare(a.t));
    return { n: dated[0].n, label: ents.entities[id].labels?.en?.value ?? name, id, year: dated[0].t.slice(1, 5) };
  }
  return null;
}
