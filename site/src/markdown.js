'use strict';

/**
 * 极简 Markdown：空行分段、##/### 标题、- 列表、> 引用、--- 分隔线、
 * ``` 或 ~~~ 围栏代码块，行内支持 **加粗**、*斜体*、`代码`、[文字](链接)。
 * 转换时先转义 HTML，避免注入。
 */

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function renderInline(text) {
  let html = escapeHtml(text);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  html = html.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  return html;
}

function renderBlock(block) {
  const trimmed = block.trim();
  if (!trimmed) return '';
  if (/^###\s+/.test(trimmed)) return `<h3>${renderInline(trimmed.replace(/^###\s+/, ''))}</h3>`;
  if (/^##\s+/.test(trimmed)) return `<h2>${renderInline(trimmed.replace(/^##\s+/, ''))}</h2>`;
  if (/^#\s+/.test(trimmed)) return `<h2>${renderInline(trimmed.replace(/^#\s+/, ''))}</h2>`;
  if (/^(-{3,}|\*{3,})$/.test(trimmed)) return '<hr>';

  const lines = trimmed.split('\n');
  if (lines.every((line) => /^-\s+/.test(line.trim()))) {
    const items = lines
      .map((line) => `<li>${renderInline(line.trim().replace(/^-\s+/, ''))}</li>`)
      .join('');
    return `<ul>${items}</ul>`;
  }

  if (trimmed.startsWith('>')) {
    return `<blockquote>${renderInline(trimmed.replace(/^>\s?/gm, ''))}</blockquote>`;
  }

  return `<p>${renderInline(trimmed).replace(/\n/g, '<br>')}</p>`;
}

function renderBody(text) {
  const lines = String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n');

  const out = [];
  let buffer = [];

  const flush = () => {
    if (!buffer.length) return;
    const blocks = buffer.join('\n').split(/\n{2,}/);
    for (const block of blocks) {
      const html = renderBlock(block);
      if (html) out.push(html);
    }
    buffer = [];
  };

  let i = 0;
  while (i < lines.length) {
    const fence = lines[i].match(/^\s*(`{3,}|~{3,})\s*([\w+-]*)\s*$/);
    if (fence) {
      flush();
      const marker = fence[1];
      const lang = fence[2];
      const code = [];
      i += 1;
      while (i < lines.length) {
        const close = lines[i].match(/^\s*(`{3,}|~{3,})\s*$/);
        if (close && close[1][0] === marker[0] && close[1].length >= marker.length) {
          i += 1;
          break;
        }
        code.push(lines[i]);
        i += 1;
      }
      const cls = lang ? ` class="language-${escapeHtml(lang.toLowerCase())}"` : '';
      out.push(`<pre><code${cls}>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }
    buffer.push(lines[i]);
    i += 1;
  }

  flush();
  return out.join('\n');
}

module.exports = { escapeHtml, renderInline, renderBody };
