import { describe, it, expect, vi } from 'vitest';
import { sizeBucket, nameVariants, wikidataEmployees } from '../server/companyLookup.js';

describe('sizeBucket', () => {
  it('maps employee counts to buckets at the boundaries', () => {
    expect(sizeBucket(0)).toBe('Startup (<50)');
    expect(sizeBucket(49)).toBe('Startup (<50)');
    expect(sizeBucket(50)).toBe('Small (50-200)');
    expect(sizeBucket(199)).toBe('Small (50-200)');
    expect(sizeBucket(200)).toBe('Mid (200-1000)');
    expect(sizeBucket(999)).toBe('Mid (200-1000)');
    expect(sizeBucket(1000)).toBe('Large (1000-5000)');
    expect(sizeBucket(4999)).toBe('Large (1000-5000)');
    expect(sizeBucket(5000)).toBe('Enterprise (5000+)');
  });
});

describe('nameVariants', () => {
  it('normalizes case and whitespace', () => {
    expect(nameVariants('  Initech   LP ')).toEqual(['initech lp']);
  });
  it('strips parentheticals, "via …", and a trailing .ai / ai, de-duplicated', () => {
    expect(nameVariants('Globex (Cypress Creek)')).toEqual(['globex (cypress creek)', 'globex']);
    expect(nameVariants('Acme via Recruiter Inc')).toEqual(['acme via recruiter inc', 'acme']);
    expect(nameVariants('Hooli.ai')).toEqual(['hooli.ai', 'hooli']);
    expect(nameVariants('Pied Piper AI')).toEqual(['pied piper ai', 'pied piper']);
  });
  it('drops empty variants', () => {
    expect(nameVariants('(stealth)')).toEqual(['(stealth)']);
  });
});

// Builds a fake fetch that answers the two Wikidata calls in order.
const fakeFetch = (search, entities) => vi.fn()
  .mockResolvedValueOnce({ json: async () => search })
  .mockResolvedValueOnce({ json: async () => ({ entities }) });

const claim = (amount, time, rank = 'normal') => ({
  rank,
  mainsnak: { datavalue: { value: { amount } } },
  qualifiers: time ? { P585: [{ datavalue: { value: { time } } }] } : undefined,
});

describe('wikidataEmployees', () => {
  it('returns null when the search finds nothing (one request only)', async () => {
    const f = vi.fn().mockResolvedValueOnce({ json: async () => ({ search: [] }) });
    expect(await wikidataEmployees('Nobody', f)).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toContain('search=Nobody');
  });

  it('takes the first entity with an employee count, preferring the most recent value', async () => {
    const f = fakeFetch({ search: [{ id: 'Q1' }, { id: 'Q2' }] }, {
      Q1: { claims: {} },
      Q2: {
        labels: { en: { value: 'Acme Corp' } },
        claims: { P1128: [claim('+120', '+2019-01-01T00:00:00Z'), claim('+340', '+2023-01-01T00:00:00Z')] },
      },
    });
    expect(await wikidataEmployees('Acme', f)).toEqual({ n: 340, label: 'Acme Corp', id: 'Q2', year: '2023' });
    expect(f.mock.calls[1][0]).toContain('ids=Q1|Q2');
  });

  it('prefers a "preferred"-rank claim over a newer normal one', async () => {
    const f = fakeFetch({ search: [{ id: 'Q9' }] }, {
      Q9: { claims: { P1128: [claim('+5000', '+2024-01-01T00:00:00Z'), claim('+4000', '+2020-01-01T00:00:00Z', 'preferred')] } },
    });
    const hit = await wikidataEmployees('X', f);
    expect(hit.n).toBe(4000);
    expect(hit.label).toBe('X'); // falls back to the query name when there is no label
  });

  it('ignores non-numeric amounts and returns null if nothing usable remains', async () => {
    const f = fakeFetch({ search: [{ id: 'Q1' }] }, { Q1: { claims: { P1128: [claim('n/a')] } } });
    expect(await wikidataEmployees('X', f)).toBeNull();
  });

  it('handles a claim without a date (empty year)', async () => {
    const f = fakeFetch({ search: [{ id: 'Q1' }] }, { Q1: { claims: { P1128: [claim('-75')] } } });
    expect(await wikidataEmployees('X', f)).toMatchObject({ n: 75, year: '' });
  });
});
