function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// Inline formatting on already-escaped text. Code spans are pulled out first so `*` inside
// them stays literal.
function inline(text) {
  const codes = [];
  const out = text
    .replace(/`(.+?)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const LIST_ITEM = /^(\s*)([-*]|\d+[.)])\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

// Split a table row on unescaped pipes; leading/trailing pipes are optional.
function splitRow(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map(c => c.trim().replaceAll('\\|', '|'));
}

const alignOf = (cell) => {
  const c = cell.trim();
  if (c.startsWith(':') && c.endsWith(':')) return 'center';
  if (c.endsWith(':')) return 'right';
  if (c.startsWith(':')) return 'left';
  return null;
};

function renderTable(headerLine, sepLine, bodyLines) {
  const header = splitRow(headerLine);
  const aligns = splitRow(sepLine).map(alignOf);
  const cell = (tag, text, i) => {
    const a = aligns[i];
    return `<${tag}${a ? ` style="text-align:${a}"` : ''}>${inline(text ?? '')}</${tag}>`;
  };
  const rows = bodyLines.map(l => {
    const cells = splitRow(l);
    return `<tr>${header.map((_, i) => cell('td', cells[i], i)).join('')}</tr>`;
  });
  return [
    '<div class="markdown-table-wrap"><table>',
    `<thead><tr>${header.map((h, i) => cell('th', h, i)).join('')}</tr></thead>`,
    `<tbody>${rows.join('')}</tbody>`,
    '</table></div>',
  ].join('\n');
}

/**
 * Tiny, safe Markdown → HTML. Input is HTML-escaped first, so typed text can never inject markup.
 * Supports: # headings, - / * bullets, 1. / 1) numbered lists, nesting by indentation,
 * | pipe | tables | (with :--: alignment), --- rules, **bold**, *italic*, `code`.
 */
export function renderMarkdown(markdown, emptyText = 'Nothing here yet.') {
  if (!markdown?.trim()) return `<p class="markdown-empty">${escapeHtml(emptyText)}</p>`;

  const lines = escapeHtml(markdown).replace(/\r\n/g, '\n').split('\n');
  const parts = [];
  const lists = []; // stack of { indent, tag }

  const closeItem = () => {
    const last = parts.length - 1;
    if (parts[last].startsWith('<li>') && !parts[last].endsWith('</li>')) parts[last] += '</li>';
    else parts.push('</li>');
  };
  const closeList = () => { closeItem(); parts.push(`</${lists.pop().tag}>`); };
  const closeAllLists = () => { while (lists.length) closeList(); };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const item = line.match(LIST_ITEM);
    if (item && !RULE.test(line)) {
      const indent = item[1].replace(/\t/g, '    ').length;
      const tag = /\d/.test(item[2]) ? 'ol' : 'ul';
      while (lists.length && lists.at(-1).indent > indent) closeList();
      const top = lists.at(-1);
      if (top && top.indent === indent && top.tag !== tag) closeList();
      const cur = lists.at(-1);
      if (cur && cur.indent >= indent) {
        closeItem(); // sibling
      } else {
        // new list (top level, or nested inside the open <li>)
        const start = tag === 'ol' ? parseInt(item[2], 10) : 1;
        parts.push(tag === 'ol' && start !== 1 ? `<ol start="${start}">` : `<${tag}>`);
        lists.push({ indent, tag });
      }
      parts.push(`<li>${inline(item[3])}`);
      continue;
    }

    closeAllLists();
    if (line.trim() === '') continue;

    if (RULE.test(line)) { parts.push('<hr>'); continue; }

    const heading = line.match(HEADING);
    if (heading) {
      const level = heading[1].length;
      parts.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]) && lines[i + 1].includes('|')) {
      const body = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim() !== '' && lines[j].includes('|')) body.push(lines[j++]);
      parts.push(renderTable(line, lines[i + 1], body));
      i = j - 1;
      continue;
    }

    parts.push(`<p>${inline(line)}</p>`);
  }
  closeAllLists();
  return parts.join('\n');
}
