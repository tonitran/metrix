import { describe, it, expect, vi, afterEach } from 'vitest';
import { toLocalISODate } from '../src/lib/utils';
import { todayISO, STAGES, STAGE_COLORS, STATUS_OPTIONS } from '../src/lib/constants';
import APPLICATIONS from '../data/data.json';
import { normalizeCategory, parseCategories, needsRevisit, CORE_TOPICS } from '../src/features/practice/practice';
import { renderMarkdown } from '../src/lib/markdown';
import { lookupCompanySize } from '../src/features/jobApps/companySize';
import { walletTotals, canRedeem } from '../src/features/rewards/wallet';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('toLocalISODate', () => {
  it('formats a local date with zero padding', () => {
    expect(toLocalISODate(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(toLocalISODate(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });
  it('uses local time, not UTC, near midnight', () => {
    expect(toLocalISODate(new Date(2026, 5, 1, 0, 5))).toBe('2026-06-01');
  });
  it('defaults to today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 20, 9));
    expect(toLocalISODate()).toBe('2026-11-20');
  });
});

describe('constants & saved applications', () => {
  it('todayISO returns the local date', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 1, 3, 23, 30));
    expect(todayISO()).toBe('2026-02-03');
  });
  it('every stage has colors', () => {
    for (const s of STAGES) expect(STAGE_COLORS[s]).toEqual(expect.objectContaining({ bg: expect.any(String), border: expect.any(String), text: expect.any(String) }));
  });
  it('seed applications use known stages/statuses and ISO dates', () => {
    for (const a of APPLICATIONS) {
      expect(STAGES).toContain(a.stage);
      expect(STATUS_OPTIONS).toContain(a.status);
      expect(a.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

describe('practice.js', () => {
  it('normalizeCategory maps aliases to canonical topics', () => {
    expect(normalizeCategory('dp')).toBe('Dynamic Programming');
    expect(normalizeCategory(' Linked List ')).toBe('Linked List');
    expect(normalizeCategory('priority queue')).toBe('Heap');
  });
  it('normalizeCategory matches core topics case-insensitively', () => {
    expect(normalizeCategory('union find')).toBe('Union Find');
    expect(normalizeCategory('INTERVALS')).toBe('Intervals');
  });
  it('normalizeCategory keeps unknown categories (trimmed) and drops blanks', () => {
    expect(normalizeCategory('  Tries ')).toBe('Tries');
    expect(normalizeCategory('   ')).toBeNull();
  });
  it('parseCategories splits on / and , and dedupes', () => {
    expect(parseCategories('Arrays / Greedy')).toEqual(['Arrays', 'Greedy']);
    expect(parseCategories('dp, Dynamic Programming')).toEqual(['Dynamic Programming']);
    expect(parseCategories('Arrays//,')).toEqual(['Arrays']);
  });
  it('parseCategories handles empty input', () => {
    expect(parseCategories('')).toEqual([]);
    expect(parseCategories(undefined)).toEqual([]);
  });
  it('every alias target is a core topic', () => {
    for (const alias of ['dp', 'bst', 'hash map', 'caching', 'backtracking', 'scheduling', 'databases', 'stack']) {
      expect(CORE_TOPICS).toContain(normalizeCategory(alias));
    }
  });
  it('needsRevisit flags used solutions and revisit-style comments', () => {
    expect(needsRevisit({ usedSolution: 'Yes', comments: '' })).toBe(true);
    expect(needsRevisit({ usedSolution: '', comments: 'Try again later' })).toBe(true);
    expect(needsRevisit({ usedSolution: 'No', comments: 'looked at solution for the edge case' })).toBe(true);
    expect(needsRevisit({ usedSolution: 'No', comments: 'too slow' })).toBe(true);
  });
  it('needsRevisit is false for clean entries', () => {
    expect(needsRevisit({ usedSolution: 'No', comments: 'Clean solve' })).toBe(false);
    expect(needsRevisit({ usedSolution: '' })).toBe(false);
  });
});

describe('renderMarkdown', () => {
  it('renders an escaped placeholder for empty input', () => {
    expect(renderMarkdown('')).toBe('<p class="markdown-empty">Nothing here yet.</p>');
    expect(renderMarkdown('   ', '<none>')).toBe('<p class="markdown-empty">&lt;none&gt;</p>');
    expect(renderMarkdown(null)).toContain('markdown-empty');
  });
  it('renders headings, paragraphs and lists', () => {
    expect(renderMarkdown('## Story\nIntro\n- one\n- two')).toBe(
      '<h2>Story</h2>\n<p>Intro</p>\n<ul>\n<li>one</li>\n<li>two</li>\n</ul>',
    );
  });
  it('closes a list before a heading, paragraph or blank line', () => {
    expect(renderMarkdown('- a\n# H')).toBe('<ul>\n<li>a</li>\n</ul>\n<h1>H</h1>');
    expect(renderMarkdown('- a\ntext')).toBe('<ul>\n<li>a</li>\n</ul>\n<p>text</p>');
    expect(renderMarkdown('- a\n\n- b')).toBe('<ul>\n<li>a</li>\n</ul>\n<ul>\n<li>b</li>\n</ul>');
  });
  it('supports * bullets and CRLF line endings', () => {
    expect(renderMarkdown('* a\r\n* b')).toBe('<ul>\n<li>a</li>\n<li>b</li>\n</ul>');
  });
  it('renders bold, italic and inline code', () => {
    expect(renderMarkdown('**S:** *x* `y`')).toBe('<p><strong>S:</strong> <em>x</em> <code>y</code></p>');
  });
  it('escapes HTML so input cannot inject markup', () => {
    const out = renderMarkdown('<script>alert("x")</script> & \'q\'');
    expect(out).toBe('<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;</p>');
    expect(out).not.toContain('<script>');
  });
  it('renders numbered lists, keeping a non-1 start', () => {
    expect(renderMarkdown('1. one\n2. two')).toBe('<ol>\n<li>one</li>\n<li>two</li>\n</ol>');
    expect(renderMarkdown('3) three')).toBe('<ol start="3">\n<li>three</li>\n</ol>');
  });
  it('switching between bullet and numbered at the same level starts a new list', () => {
    expect(renderMarkdown('- a\n1. b')).toBe('<ul>\n<li>a</li>\n</ul>\n<ol>\n<li>b</li>\n</ol>');
  });
  it('nests lists by indentation', () => {
    expect(renderMarkdown('1. Situation\n   - detail\n   - more\n2. Task')).toBe(
      '<ol>\n<li>Situation\n<ul>\n<li>detail</li>\n<li>more</li>\n</ul>\n</li>\n<li>Task</li>\n</ol>',
    );
    expect(renderMarkdown('- a\n  - b\n    - c\n- d')).toBe(
      '<ul>\n<li>a\n<ul>\n<li>b\n<ul>\n<li>c</li>\n</ul>\n</li>\n</ul>\n</li>\n<li>d</li>\n</ul>',
    );
  });
  it('renders horizontal rules without mistaking them for bullets', () => {
    expect(renderMarkdown('a\n---\nb')).toBe('<p>a</p>\n<hr>\n<p>b</p>');
    expect(renderMarkdown('- - -')).toBe('<hr>');
    expect(renderMarkdown('***')).toBe('<hr>');
  });
  it('renders pipe tables with alignment and inline formatting', () => {
    const out = renderMarkdown('| Metric | Value |\n|:--|--:|\n| **p99** | `40ms` |\n| errors | 0.1% |');
    expect(out).toBe([
      '<div class="markdown-table-wrap"><table>',
      '<thead><tr><th style="text-align:left">Metric</th><th style="text-align:right">Value</th></tr></thead>',
      '<tbody><tr><td style="text-align:left"><strong>p99</strong></td><td style="text-align:right"><code>40ms</code></td></tr>'
        + '<tr><td style="text-align:left">errors</td><td style="text-align:right">0.1%</td></tr></tbody>',
      '</table></div>',
    ].join('\n'));
  });
  it('tables: optional outer pipes, escaped pipes, short rows padded, ends at blank line', () => {
    const out = renderMarkdown('a | b\n--- | ---\nx \\| y | z\nonly\n\nafter');
    expect(out).toContain('<td>x | y</td><td>z</td>');
    expect(out).toContain('</table></div>\n<p>only</p>'); // a row needs a pipe
    expect(renderMarkdown('a | b\n--- | ---\nonly')).toContain('<p>only</p>');
    expect(out).toContain('<p>after</p>');
    expect(renderMarkdown('| a | b |\n|---|---|\n| 1 |')).toContain('<tr><td>1</td><td></td></tr>');
  });
  it('a pipe line without a separator row stays a paragraph', () => {
    expect(renderMarkdown('a | b\nc')).toBe('<p>a | b</p>\n<p>c</p>');
  });
  it('keeps * inside inline code literal and still escapes table cells', () => {
    expect(renderMarkdown('`a*b*c`')).toBe('<p><code>a*b*c</code></p>');
    expect(renderMarkdown('| h |\n|---|\n| <b>x</b> |')).toContain('<td>&lt;b&gt;x&lt;/b&gt;</td>');
  });
});

describe('lookupCompanySize', () => {
  it('requests the encoded company name and returns the JSON body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ json: () => Promise.resolve({ size: 'Mid (200-1000)' }) });
    vi.stubGlobal('fetch', fetchMock);
    await expect(lookupCompanySize('AT&T Labs')).resolves.toEqual({ size: 'Mid (200-1000)' });
    expect(fetchMock).toHaveBeenCalledWith('/api/company-size?name=AT%26T%20Labs');
  });
  it('returns an error object when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(lookupCompanySize('Acme')).resolves.toEqual({ size: null, error: 'offline' });
  });
});

describe('wallet helpers', () => {
  const wallet = {
    goalAmount: 100,
    prizes: [],
    ledger: [
      { type: 'earn', points: 120 },
      { type: 'earn', points: 30 },
      { type: 'spend', points: 100 },
      { type: 'note', points: 999 }, // unknown types are ignored
    ],
  };
  it('walletTotals derives all-time, spent and balance from the ledger', () => {
    expect(walletTotals(wallet)).toEqual({ totalPoints: 150, spent: 100, balance: 50 });
  });
  it('walletTotals is all zeros for an empty ledger', () => {
    expect(walletTotals({ ledger: [] })).toEqual({ totalPoints: 0, spent: 0, balance: 0 });
  });
  it('canRedeem requires reaching the goal and affording the cost', () => {
    expect(canRedeem(100, 100, 0)).toBe(true);
    expect(canRedeem(150, 100, 150)).toBe(true);
    expect(canRedeem(99, 100, 0)).toBe(false);   // goal not reached, even for a free prize
    expect(canRedeem(150, 100, 300)).toBe(false); // can't afford
  });
});

describe('practice inline edits', async () => {
  const { applyPracticeEdit, fieldText, EDITABLE_FIELDS } = await import('../src/features/practice/practice');
  const e = { id: 7, type: 'LeetCode', date: '2024-01-02', problem: '1', description: 'Two Sum', categories: ['Arrays', 'Hashing'], points: 2, rating: '', usedSolution: '', comments: '' };

  it('never allows editing the id', () => {
    expect('id' in EDITABLE_FIELDS).toBe(false);
    expect(applyPracticeEdit(e, 'id', '99')).toBe(e);
  });
  it('edits text fields with trimming', () => {
    expect(applyPracticeEdit(e, 'description', '  Three Sum ')).toEqual({ ...e, description: 'Three Sum' });
    expect(applyPracticeEdit(e, 'comments', ' redo ')).toMatchObject({ comments: 'redo' });
  });
  it('rejects an empty description', () => {
    expect(applyPracticeEdit(e, 'description', '  ')).toBe(e);
  });
  it('parses categories and round-trips via fieldText', () => {
    expect(fieldText(e, 'categories')).toBe('Arrays / Hashing');
    expect(applyPracticeEdit(e, 'categories', 'greedy, Arrays').categories).toContain('Greedy');
    expect(applyPracticeEdit(e, 'categories', fieldText(e, 'categories'))).toBe(e);
  });
  it('validates points and dates', () => {
    expect(applyPracticeEdit(e, 'points', '5').points).toBe(5);
    expect(applyPracticeEdit(e, 'points', '').points).toBeNull();
    expect(applyPracticeEdit(e, 'points', '-1')).toBe(e);
    expect(applyPracticeEdit(e, 'points', 'abc')).toBe(e);
    expect(applyPracticeEdit(e, 'date', '2024-02-03').date).toBe('2024-02-03');
    expect(applyPracticeEdit(e, 'date', '')).toBe(e);
  });
  it('returns the same object when unchanged', () => {
    expect(applyPracticeEdit(e, 'points', '2')).toBe(e);
    expect(applyPracticeEdit(e, 'type', 'LeetCode')).toBe(e);
  });
});
