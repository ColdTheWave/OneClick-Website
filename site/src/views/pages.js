'use strict';

const { escapeHtml, renderBody, renderInline } = require('../markdown');
const { publicLayout, assetUrl } = require('./layout');
const { featureEnabled } = require('../features');
const { getTheme } = require('../themes');

const MEDIA_PATTERN = /^\/uploads\/[a-f0-9-]+\.[a-z0-9]+$/i;
const DOWNLOAD_PATTERN = /^\/downloads\/[a-f0-9-]+\.[a-z0-9]+$/i;
const VIDEO_PATTERN = /^\/media\/[a-f0-9-]+\.[a-z0-9]+$/i;

function mediaPath(value) {
  return MEDIA_PATTERN.test(String(value || '')) ? value : '';
}

function downloadPath(value) {
  return DOWNLOAD_PATTERN.test(String(value || '')) ? value : '';
}

function videoPath(value) {
  return VIDEO_PATTERN.test(String(value || '')) ? value : '';
}

function safeUrl(value) {
  return /^https?:\/\/[^\s]+$/i.test(String(value || '')) ? value : '';
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

function formatDateTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function excerptOf(text, length = 110) {
  const firstBlock =
    String(text || '')
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .find(Boolean) || '';
  const plain = firstBlock
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/^[-*]\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[`*_]/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > length ? `${plain.slice(0, length)}…` : plain;
}

function maskEmail(value) {
  const email = String(value || '').trim();
  const at = email.indexOf('@');
  if (at < 1) return '';
  const user = email.slice(0, at);
  const domain = email.slice(at + 1);
  return `${user.slice(0, Math.min(2, user.length))}***@${domain}`;
}

function pageHead(title, subtitle) {
  return `<section class="page-head">
  <h1>${escapeHtml(title)}</h1>
  ${subtitle ? `<p class="page-subtitle">${escapeHtml(subtitle)}</p>` : ''}
</section>`;
}

function pageOf(ctx) {
  const raw = Number(ctx.query.get('page'));
  return Number.isInteger(raw) && raw > 0 ? raw : 1;
}

function paginate(items, page, perPage) {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * perPage;
  return { items: items.slice(start, start + perPage), page: current, pages, total };
}

function pager(path, state) {
  if (state.pages <= 1) return '';
  const href = (n) => (n === 1 ? path : `${path}?page=${n}`);
  const links = [];
  for (let n = 1; n <= state.pages; n += 1) {
    if (n === 1 || n === state.pages || Math.abs(n - state.page) <= 2) {
      links.push(
        n === state.page
          ? `<span class="page-num is-current">${n}</span>`
          : `<a class="page-num" href="${href(n)}">${n}</a>`
      );
    } else if (links[links.length - 1] !== '<span class="page-ellipsis">…</span>') {
      links.push('<span class="page-ellipsis">…</span>');
    }
  }
  return `<nav class="pagination" aria-label="分页">
  ${state.page > 1 ? `<a class="page-step" href="${href(state.page - 1)}">← 上一页</a>` : '<span class="page-step is-disabled">← 上一页</span>'}
  <span class="page-numbers">${links.join('')}</span>
  ${state.page < state.pages ? `<a class="page-step" href="${href(state.page + 1)}">下一页 →</a>` : '<span class="page-step is-disabled">下一页 →</span>'}
  <span class="page-total">共 ${state.total} 条</span>
</nav>`;
}

function emptyState(text) {
  return `<p class="empty-state">${text}</p>`;
}

function renderPostList(posts) {
  return posts
    .map((post) => {
      const excerpt = excerptOf(post.body);
      return `<article class="post-item">
  <time datetime="${escapeHtml(post.createdAt)}">${formatDate(post.createdAt)}</time>
  <h2><a href="/posts/${encodeURIComponent(post.id)}">${escapeHtml(post.title)}</a></h2>
  ${excerpt ? `<p class="post-excerpt">${escapeHtml(excerpt)}</p>` : ''}
  <a class="read-more" href="/posts/${encodeURIComponent(post.id)}">阅读全文 <span aria-hidden="true">→</span></a>
</article>`;
    })
    .join('\n');
}

function home(ctx) {
  const site = ctx.config.site;
  const announcements = ctx.stores.announcements.list().slice(0, 3);
  const recent = collectRecent(ctx, 10);
  const latest = (recent[0] && recent[0].time) || (announcements[0] && announcements[0].createdAt) || '';

  const hero = `<section class="home-hero">
  <div class="home-hero-text">
    <p class="home-eyebrow">✳ 欢迎光临</p>
    <h1>${escapeHtml(site.title)}</h1>
    ${site.subtitle ? `<p class="home-subtitle">${escapeHtml(site.subtitle)}</p>` : ''}
  </div>
  <div class="home-hero-meta">
    ${announcements.length ? `<span class="home-meta-chip">公告 ${announcements.length} 条</span>` : ''}
    ${latest ? `<span class="home-meta-chip">最近更新 ${formatDate(latest)}</span>` : ''}
  </div>
</section>`;

  const announcementList = announcements
    .map(
      (item) => `<article class="announcement">
  <time datetime="${escapeHtml(item.createdAt)}">${formatDate(item.createdAt)}</time>
  <h3><a href="/announcements/${encodeURIComponent(item.id)}">${escapeHtml(item.title)}</a></h3>
  ${excerptOf(item.body) ? `<p>${escapeHtml(excerptOf(item.body))}</p>` : ''}
</article>`
    )
    .join('\n');

  const recentList = recent
    .map(
      (item) => `<li class="recent-item">
  <a href="${item.href}">
    <span class="recent-type">${escapeHtml(item.label)}</span>
    <span class="recent-title">${escapeHtml(item.title)}</span>
    <time datetime="${escapeHtml(item.time)}">${formatDateTime(item.time)}</time>
  </a>
</li>`
    )
    .join('\n');

  const body = `${hero}
<div class="home-grid">
  <section class="home-card">
    <div class="home-card-head">
      <h2>公告</h2>
      ${announcements.length ? `<span class="home-card-count">${announcements.length} 条</span>` : ''}
    </div>
    <div class="announcement-list">
      ${announcements.length ? announcementList : emptyState('还没有公告。')}
    </div>
  </section>
  <section class="home-card">
    <div class="home-card-head">
      <h2>最近改动</h2>
      <span class="home-card-count">最新 ${recent.length} 条</span>
    </div>
    ${
      recent.length
        ? `<ul class="recent-list">${recentList}</ul>`
        : emptyState('网站还没有内容更新。')
    }
  </section>
</div>`;

  return publicLayout(ctx, { title: '', active: 'home', body, wide: true });
}

function collectRecent(ctx, limit) {
  const items = [];
  const add = (feature, label, entries, describe, hrefOf) => {
    if (!featureEnabled(ctx.config, feature)) return;
    for (const entry of entries) {
      const title = describe(entry);
      if (!title) continue;
      items.push({
        label,
        title,
        href: hrefOf(entry),
        time: entry.updatedAt || entry.createdAt,
      });
    }
  };

  add('posts', '文章', ctx.stores.posts.list(), (item) => item.title, (item) => `/posts/${encodeURIComponent(item.id)}`);
  add('moments', '动态', ctx.stores.moments.list(), (item) => excerptOf(item.text, 36), () => '/moments');
  add('gallery', '相册', ctx.stores.gallery.list(), (item) => item.caption || '照片', () => '/gallery');
  add('radio', '电台', ctx.stores.radio.list(), (item) => item.title, () => '/radio');
  add('books', '书库', ctx.stores.books.list(), (item) => item.title, () => '/books');
  add('links', '友链', ctx.stores.links.list(), (item) => item.name, () => '/links');
  add('movies', '影视', ctx.stores.movies.list(), (item) => item.title, () => '/movies');
  add('files', '文件', ctx.stores.files.list(), (item) => item.name, () => '/files');

  return items
    .filter((item) => item.time)
    .sort((a, b) => String(b.time).localeCompare(String(a.time)))
    .slice(0, limit);
}

function announcement(ctx) {
  const item = ctx.announcement;
  const body = `<article class="article announcement-article">
  <header class="article-header">
    <time datetime="${escapeHtml(item.createdAt)}">${formatDate(item.createdAt)}</time>
    <h1>${escapeHtml(item.title)}</h1>
  </header>
  <div class="prose">${renderBody(item.body)}</div>
  <nav class="article-back"><a href="/">← 返回首页</a></nav>
</article>`;
  return publicLayout(ctx, { title: item.title, description: excerptOf(item.body), active: 'home', body });
}

function postsArchive(ctx) {
  const all = ctx.stores.posts.list();
  const state = paginate(all, pageOf(ctx), 10);
  const body = `${pageHead('文章', '所有写过的内容。')}
<section class="post-list">
  ${state.items.length ? renderPostList(state.items) : emptyState('还没有文章。')}
</section>
${pager('/posts', state)}`;
  return publicLayout(ctx, { title: '文章', active: 'posts', body });
}

function post(ctx) {
  const article = ctx.post;
  const body = `<article class="article">
  <header class="article-header">
    <time datetime="${escapeHtml(article.createdAt)}">${formatDate(article.createdAt)}</time>
    <h1>${escapeHtml(article.title)}</h1>
  </header>
  <div class="prose">${renderBody(article.body)}</div>
  <nav class="article-back"><a href="/posts">← 更多文章</a></nav>
</article>`;
  return publicLayout(ctx, { title: article.title, description: excerptOf(article.body), active: 'posts', body });
}

function about(ctx) {
  const site = ctx.config.site;
  const body = `<section class="about">
  <h1>关于</h1>
  <div class="prose">${renderBody(site.about)}</div>
</section>`;
  return publicLayout(ctx, { title: '关于', active: 'about', body });
}

function moments(ctx) {
  const state = paginate(ctx.stores.moments.list(), pageOf(ctx), 10);
  const items = state.items;

  const list = items
    .map((item) => {
      const images = (item.images || []).map(mediaPath).filter(Boolean);
      const text = escapeHtml(item.text).replace(/\n/g, '<br>');
      return `<article class="moment-card">
  <time datetime="${escapeHtml(item.createdAt)}" class="moment-time">${formatDateTime(item.createdAt)}</time>
  <div class="moment-text">${text}</div>
  ${
    images.length
      ? `<div class="moment-images${images.length > 1 ? ' is-grid' : ''}${images.length === 2 ? ' is-two' : ''}">
    ${images
      .map(
        (src) =>
          `<a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="" loading="lazy"></a>`
      )
      .join('\n    ')}
  </div>`
      : ''
  }
</article>`;
    })
    .join('\n');

  const body = `${pageHead('动态', '像朋友圈一样，记录此刻。')}
<div class="timeline">
  ${items.length ? list : emptyState('还没有动态。')}
</div>
${pager('/moments', state)}`;
  return publicLayout(ctx, { title: '动态', active: 'moments', body });
}

function radio(ctx) {
  const state = paginate(ctx.stores.radio.list(), pageOf(ctx), 10);
  const items = state.items;

  const list = items
    .map((item) => {
      const audio = mediaPath(item.audio);
      return `<article class="radio-item">
  <div class="radio-head">
    <h2>${escapeHtml(item.title)}</h2>
    <time datetime="${escapeHtml(item.createdAt)}">${formatDate(item.createdAt)}</time>
  </div>
  ${item.description ? `<p class="radio-desc">${renderInline(item.description).replace(/\n/g, '<br>')}</p>` : ''}
  ${audio ? `<audio class="radio-player" controls preload="metadata" src="${audio}"></audio>` : ''}
</article>`;
    })
    .join('\n');

  const body = `${pageHead('电台', '一些声音记录。')}
<div class="radio-list">
  ${items.length ? list : emptyState('还没有音频。')}
</div>
${pager('/radio', state)}`;
  return publicLayout(ctx, { title: '电台', active: 'radio', body });
}

function books(ctx) {
  const state = paginate(ctx.stores.books.list(), pageOf(ctx), 9);
  const items = state.items;

  const list = items
    .map((item) => {
      const link = safeUrl(item.link);
      const file = downloadPath(item.file);
      const format = String(item.filename || item.file || '')
        .split('.')
        .pop()
        .toUpperCase()
        .slice(0, 6);
      return `<article class="book-card">
  <h2>${escapeHtml(item.title)}</h2>
  ${item.author ? `<p class="book-author">${escapeHtml(item.author)}</p>` : ''}
  ${item.note ? `<div class="prose book-note">${renderBody(item.note)}</div>` : ''}
  ${link ? `<a class="text-link" href="${link}" target="_blank" rel="noopener noreferrer">相关链接 ↗</a>` : ''}
  ${file ? `<a class="text-link book-download" href="${file}" download>下载 ${escapeHtml(format || '电子书')} ↓</a>` : ''}
</article>`;
    })
    .join('\n');

  const body = `${pageHead('书库', '读过的书，和当时记下的话。')}
<div class="book-list">
  ${items.length ? list : emptyState('还没有记录书。')}
</div>
${pager('/books', state)}`;
  return publicLayout(ctx, { title: '书库', active: 'books', body });
}

function gallery(ctx) {
  const all = ctx.stores.gallery.list().filter((item) => mediaPath(item.image));
  const state = paginate(all, pageOf(ctx), 12);
  const items = state.items;

  const figures = items
    .map((item) => {
      const src = mediaPath(item.image);
      const caption = item.caption ? escapeHtml(item.caption) : '';
      return `<figure class="gallery-item">
  <a class="gallery-link" href="#photo-${item.id}" aria-label="${caption || '查看大图'}">
    <img src="${src}" alt="${caption}" loading="lazy">
  </a>
  ${caption ? `<figcaption>${caption}</figcaption>` : ''}
</figure>`;
    })
    .join('\n');

  const lightboxes = items
    .map((item) => {
      const src = mediaPath(item.image);
      return `<div class="lightbox" id="photo-${item.id}">
  <a class="lightbox-backdrop" href="#gallery" aria-label="关闭"></a>
  <img src="${src}" alt="${item.caption ? escapeHtml(item.caption) : ''}">
  <a class="lightbox-close" href="#gallery" aria-label="关闭">×</a>
</div>`;
    })
    .join('\n');

  const body = `${pageHead('相册', '一些值得留住的画面。')}
<div class="gallery-grid" id="gallery">
  ${items.length ? figures : emptyState('还没有照片。')}
</div>
${lightboxes}
${pager('/gallery', state)}`;
  return publicLayout(ctx, { title: '相册', active: 'gallery', body });
}

function links(ctx) {
  const state = paginate(ctx.stores.links.list(), pageOf(ctx), 12);
  const items = state.items;

  const list = items
    .map((item) => {
      const url = safeUrl(item.url);
      if (!url) return '';
      let host = url;
      try {
        host = new URL(url).host;
      } catch {
        /* 保留原样 */
      }
      return `<a class="link-card" href="${url}" target="_blank" rel="noopener noreferrer">
  <span class="link-name">${escapeHtml(item.name)} <span aria-hidden="true">↗</span></span>
  ${item.description ? `<span class="link-desc">${escapeHtml(item.description)}</span>` : ''}
  <span class="link-host">${escapeHtml(host)}</span>
</a>`;
    })
    .filter(Boolean)
    .join('\n');

  const body = `${pageHead('友链', '朋友和喜欢的网站。')}
<div class="link-grid">
  ${items.length ? list : emptyState('还没有添加友链。')}
</div>
${pager('/links', state)}`;
  return publicLayout(ctx, { title: '友链', active: 'links', body });
}

function movies(ctx) {
  const state = paginate(ctx.stores.movies.list(), pageOf(ctx), 9);
  const items = state.items;

  const list = items
    .map((item) => {
      const link = safeUrl(item.link);
      const video = videoPath(item.video);
      const meta = [item.year, item.kind, item.rating ? `评分 ${item.rating}` : ''].filter(Boolean).join(' · ');
      return `<article class="movie-item">
  <div class="movie-main">
    <h2>${escapeHtml(item.title)}</h2>
    ${meta ? `<p class="movie-meta">${escapeHtml(meta)}</p>` : ''}
    ${item.note ? `<p class="movie-note">${escapeHtml(item.note).replace(/\n/g, '<br>')}</p>` : ''}
    ${video ? `<video class="movie-player" controls preload="metadata" src="${video}"></video>` : ''}
  </div>
  ${link ? `<a class="text-link" href="${link}" target="_blank" rel="noopener noreferrer">查看 ↗</a>` : ''}
</article>`;
    })
    .join('\n');

  const body = `${pageHead('影视', '看过的电影和剧集。')}
<div class="movie-list">
  ${items.length ? list : emptyState('还没有记录影视。')}
</div>
${pager('/movies', state)}`;
  return publicLayout(ctx, { title: '影视', active: 'movies', body });
}

function snippetOf(text, needle, length = 120) {
  const plain = String(text || '')
    .replace(/[#>*`_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const index = plain.toLowerCase().indexOf(needle.toLowerCase());
  if (index < 0) return plain.slice(0, length);
  const start = Math.max(0, index - 30);
  const piece = plain.slice(start, start + length);
  return `${start > 0 ? '…' : ''}${piece}${start + length < plain.length ? '…' : ''}`;
}

function formatBytes(bytes) {
  const size = Number(bytes) || 0;
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

function files(ctx) {
  const all = ctx.stores.files.list().filter((item) => downloadPath(item.file));
  const state = paginate(all, pageOf(ctx), 12);
  const items = state.items;

  const list = items
    .map((item) => {
      const url = downloadPath(item.file);
      const extension = (String(item.filename || item.file || '').split('.').pop() || 'file').toLowerCase();
      return `<a class="file-item" href="${url}" download>
  <span class="file-badge">${escapeHtml(extension)}</span>
  <span class="file-main">
    <span class="file-name">${escapeHtml(item.name)}</span>
    ${item.description ? `<span class="file-desc">${escapeHtml(item.description)}</span>` : ''}
  </span>
  <span class="file-size">${formatBytes(item.size)}</span>
  <span class="file-download" aria-hidden="true">↓</span>
</a>`;
    })
    .join('\n');

  const body = `${pageHead('文件', '一些可以下载的文件。')}
<div class="file-list">
  ${items.length ? list : emptyState('还没有上传文件。')}
</div>
${pager('/files', state)}`;
  return publicLayout(ctx, { title: '文件', active: 'files', body });
}

function maintenance(ctx) {
  const site = ctx.config.site;
  const theme = getTheme(site.theme);
  const message = (site.maintenance && site.maintenance.message) || '站点正在整理中，请稍后回来。';
  const title = '网站维护中';

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>${escapeHtml(title)} · ${escapeHtml(site.title)}</title>
  <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='88'>✳</text></svg>">
  <link rel="stylesheet" href="${assetUrl('site.css')}">
  <link rel="stylesheet" href="${assetUrl(`themes/${theme.id}.css`)}">
</head>
<body>
  <main class="maintenance-page">
    <p class="maintenance-mark">✳</p>
    <h1>${escapeHtml(title)}</h1>
    <p class="maintenance-text">${escapeHtml(message)}</p>
    <p class="maintenance-brand">${escapeHtml(site.title)}</p>
  </main>
</body>
</html>`;
}

function search(ctx) {
  const query = (ctx.query.get('q') || '').trim().slice(0, 60);

  const groups = [];
  if (query) {
    const needle = query.toLowerCase();
    const hit = (...values) => values.some((value) => String(value || '').toLowerCase().includes(needle));

    const posts = ctx.stores.posts.list().filter((item) => hit(item.title, item.body));
    if (posts.length) {
      groups.push({
        label: '文章',
        items: posts.map((item) => ({
          title: item.title,
          href: `/posts/${encodeURIComponent(item.id)}`,
          snippet: snippetOf(item.body, query),
        })),
      });
    }

    const announcements = ctx.stores.announcements.list().filter((item) => hit(item.title, item.body));
    if (announcements.length) {
      groups.push({
        label: '公告',
        items: announcements.map((item) => ({
          title: item.title,
          href: `/announcements/${encodeURIComponent(item.id)}`,
          snippet: snippetOf(item.body, query),
        })),
      });
    }

    const moments = ctx.stores.moments.list().filter((item) => hit(item.text));
    if (moments.length) {
      groups.push({
        label: '动态',
        items: moments.slice(0, 10).map((item) => ({
          title: formatDateTime(item.createdAt),
          href: '/moments',
          snippet: snippetOf(item.text, query),
        })),
      });
    }

    const books = ctx.stores.books.list().filter((item) => hit(item.title, item.author, item.note));
    if (books.length) {
      groups.push({
        label: '书库',
        items: books.map((item) => ({
          title: item.title,
          href: '/books',
          snippet: snippetOf(item.note || item.author || '', query),
        })),
      });
    }

    const movies = ctx.stores.movies.list().filter((item) => hit(item.title, item.note));
    if (movies.length) {
      groups.push({
        label: '影视',
        items: movies.map((item) => ({
          title: item.title,
          href: '/movies',
          snippet: snippetOf(item.note || '', query),
        })),
      });
    }

    const radio = ctx.stores.radio.list().filter((item) => hit(item.title, item.description));
    if (radio.length) {
      groups.push({
        label: '电台',
        items: radio.map((item) => ({
          title: item.title,
          href: '/radio',
          snippet: snippetOf(item.description || '', query),
        })),
      });
    }

    const links = ctx.stores.links.list().filter((item) => hit(item.name, item.description, item.url));
    if (links.length) {
      groups.push({
        label: '友链',
        items: links.map((item) => ({
          title: item.name,
          href: '/links',
          snippet: snippetOf(item.description || item.url, query),
        })),
      });
    }

    const photos = ctx.stores.gallery.list().filter((item) => hit(item.caption));
    if (photos.length) {
      groups.push({
        label: '相册',
        items: photos.map((item) => ({
          title: item.caption || '照片',
          href: '/gallery',
          snippet: '',
        })),
      });
    }

    const files = ctx.stores.files.list().filter((item) => hit(item.name, item.description, item.filename));
    if (files.length) {
      groups.push({
        label: '文件',
        items: files.map((item) => ({
          title: item.name,
          href: '/files',
          snippet: item.description || formatBytes(item.size),
        })),
      });
    }
  }

  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const results = groups
    .map(
      (group) => `<section class="search-group">
  <h2>${escapeHtml(group.label)} <span class="result-count">${group.items.length}</span></h2>
  <ul class="search-list">
    ${group.items
      .map(
        (item) => `<li>
      <a href="${item.href}">${escapeHtml(item.title)}</a>
      ${item.snippet ? `<p>${escapeHtml(item.snippet)}</p>` : ''}
    </li>`
      )
      .join('\n    ')}
  </ul>
</section>`
    )
    .join('\n');

  const body = `${pageHead('搜索', '在文章、动态、书库等内容里查找。')}
<form class="search-form" method="get" action="/search">
  <input type="search" name="q" value="${escapeHtml(query)}" placeholder="输入关键词…" aria-label="搜索关键词">
  <button type="submit">搜索</button>
</form>
${
  query
    ? total
      ? `<p class="search-summary">“${escapeHtml(query)}” 找到 ${total} 条结果</p>${results}`
      : emptyState(`没有找到与“${escapeHtml(query)}”相关的内容。`)
    : ''
}`;
  return publicLayout(ctx, { title: '搜索', active: 'search', body });
}

function guestbook(ctx) {
  const state = paginate(ctx.stores.messages.list(), pageOf(ctx), 12);
  const messages = state.items;
  const ok = ctx.query.get('ok');
  const err = ctx.query.get('err');
  const openWrite = ctx.query.get('write') === '1' || Boolean(err);
  const captchaA = Math.floor(Math.random() * 8) + 2;
  const captchaB = Math.floor(Math.random() * 8) + 2;

  const list = messages
    .map((item) => {
      const name = String(item.name || '').trim();
      const email = String(item.email || '').trim();
      const who = name && name !== '访客' ? name : email ? maskEmail(email) : '访客';
      const emailLine = name && email ? `<span class="guest-email">${escapeHtml(maskEmail(email))}</span>` : '';
      return `<article class="guest-message">
  <span class="guest-avatar" aria-hidden="true">${escapeHtml((who[0] || '访').toUpperCase())}</span>
  <div class="guest-body">
    <div class="guest-head">
      <div class="guest-who">
        <strong>${escapeHtml(who)}</strong>
        ${emailLine}
      </div>
      <time datetime="${escapeHtml(item.createdAt)}">${formatDateTime(item.createdAt)}</time>
    </div>
    <p>${escapeHtml(item.content).replace(/\n/g, '<br>')}</p>
  </div>
</article>`;
    })
    .join('\n');

  const body = `${pageHead('留言', '想说点什么就写下来吧。')}
${ok ? '<p class="alert alert-ok">留言已发布，谢谢！</p>' : ''}
${err ? `<p class="alert alert-error">${escapeHtml(err)}</p>` : ''}
<div class="guest-toolbar">
  <p>留下邮箱方便联系你，邮箱不会完整公开。</p>
  <a class="guest-write" href="/guestbook?write=1">写留言</a>
</div>
<div class="guest-modal${openWrite ? ' is-open' : ''}" id="write">
  <a class="guest-modal-backdrop" href="/guestbook" aria-label="关闭"></a>
  <section class="guest-modal-card" role="dialog" aria-modal="true" aria-label="写留言">
    <a class="guest-modal-close" href="/guestbook" aria-label="关闭">×</a>
    <h2>写留言</h2>
    <form class="guest-form" method="post" action="/guestbook">
      <input type="text" name="website" class="hp-field" tabindex="-1" autocomplete="off" aria-hidden="true">
      <label class="guest-field">
        <span>邮箱</span>
        <input type="email" name="email" maxlength="120" placeholder="name@example.com" required autocomplete="email">
      </label>
      <label class="guest-field">
        <span>留言内容</span>
        <textarea name="content" rows="5" maxlength="500" placeholder="说点什么…" required></textarea>
      </label>
      <label class="guest-field">
        <span>人机验证</span>
        <span class="captcha-row">
          <strong>${captchaA} + ${captchaB} = ?</strong>
          <input type="number" name="captcha" min="0" max="99" inputmode="numeric" placeholder="答案" required>
        </span>
        <input type="hidden" name="captchaA" value="${captchaA}">
        <input type="hidden" name="captchaB" value="${captchaB}">
      </label>
      <button type="submit" class="btn-primary">发布留言</button>
    </form>
  </section>
</div>
<div class="guest-list">
  ${messages.length ? list : emptyState('还没有留言，来做第一个吧。')}
</div>
${pager('/guestbook', state)}`;
  return publicLayout(ctx, { title: '留言', active: 'guestbook', body });
}

function rss(ctx) {
  const host = ctx.req.headers.host || 'localhost';
  const base = `http://${host}`;
  const site = ctx.config.site;
  const posts = ctx.stores.posts.list().slice(0, 50);
  const xmlEscape = (value) =>
    String(value || '').replace(/[<>&'"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[char]));

  const items = posts
    .map(
      (post) => `    <item>
      <title>${xmlEscape(post.title)}</title>
      <link>${base}/posts/${post.id}</link>
      <guid isPermaLink="true">${base}/posts/${post.id}</guid>
      <pubDate>${new Date(post.createdAt).toUTCString()}</pubDate>
      <description>${xmlEscape(excerptOf(post.body, 220))}</description>
    </item>`
    )
    .join('\n');

  const lastBuild = posts.length ? new Date(posts[0].createdAt).toUTCString() : new Date().toUTCString();

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${xmlEscape(site.title)}</title>
    <link>${base}/</link>
    <description>${xmlEscape(site.subtitle)}</description>
    <language>zh-CN</language>
    <lastBuildDate>${lastBuild}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

function placeholder(ctx) {
  const body = `<section class="placeholder-page">
  <p class="placeholder-mark">✳</p>
  <h1>还没有开启任何页面</h1>
  <p>登录后台，在「功能开关」里打开想展示的页面。</p>
  <a class="read-more" href="${ctx.adminBase}">进入后台 →</a>
</section>`;
  return publicLayout(ctx, { title: '空站点', body });
}

function notFound(ctx) {
  const body = `<section class="not-found">
  <p class="not-found-code">404</p>
  <h1>页面走丢了</h1>
  <p>这个地址不存在，或者内容已经被删除。</p>
  <a class="read-more" href="/">回到首页 →</a>
</section>`;
  return publicLayout(ctx, { title: '页面不存在', body });
}

module.exports = {
  home,
  postsArchive,
  post,
  announcement,
  about,
  moments,
  radio,
  books,
  gallery,
  links,
  movies,
  files,
  search,
  guestbook,
  rss,
  maintenance,
  placeholder,
  notFound,
  formatDate,
  formatDateTime,
  excerptOf,
  mediaPath,
  downloadPath,
  videoPath,
  safeUrl,
};
