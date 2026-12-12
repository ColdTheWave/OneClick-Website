'use strict';

const { escapeHtml, renderInline } = require('../markdown');
const { navItems, featureEnabled } = require('../features');
const { getTheme } = require('../themes');

const FAVICON =
  "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='88'>✳</text></svg>";

const ASSET_VERSION = (() => {
  try {
    return String(require('../../webby-site.json').version || '').trim() || '1';
  } catch {
    return '1';
  }
})();

function assetUrl(pathname) {
  return `/assets/${pathname}?v=${encodeURIComponent(ASSET_VERSION)}`;
}

const ADMIN_CONTENT_NAV = [
  { id: 'posts', label: '文章', path: '/posts', feature: 'posts' },
  { id: 'announcements', label: '公告', path: '/announcements', feature: 'home' },
  { id: 'moments', label: '动态', path: '/moments', feature: 'moments' },
  { id: 'gallery', label: '相册', path: '/gallery', feature: 'gallery' },
  { id: 'radio', label: '电台', path: '/radio', feature: 'radio' },
  { id: 'books', label: '书库', path: '/books', feature: 'books' },
  { id: 'links', label: '友链', path: '/links', feature: 'links' },
  { id: 'movies', label: '影视', path: '/movies', feature: 'movies' },
  { id: 'messages', label: '留言', path: '/messages', feature: 'guestbook' },
  { id: 'files', label: '文件', path: '/files', feature: 'files' },
];

const ADMIN_SETTINGS_NAV = [
  { id: 'settings', label: '站点信息', path: '/settings' },
  { id: 'themes', label: '主题外观', path: '/themes' },
  { id: 'features', label: '功能开关', path: '/features' },
  { id: 'backup', label: '备份恢复', path: '/backup' },
  { id: 'account', label: '账号与入口', path: '/account' },
];

function head({ title, description = '', stylesheet, extra = '' }) {
  return `<meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="icon" href="${FAVICON}">
  <link rel="stylesheet" href="${assetUrl(stylesheet)}">
${extra}`;
}

function publicLayout(ctx, { title, description, active, body, wide = false }) {
  const site = ctx.config.site;
  const theme = getTheme(site.theme);
  const nav = navItems(ctx.config);
  const homeLink = featureEnabled(ctx.config, 'home') ? '/' : nav[0]?.path || '/';

  const navHtml = nav
    .map(
      (item) =>
        `<a href="${item.path}"${active === item.id ? ' aria-current="page"' : ''}>${escapeHtml(item.label)}</a>`
    )
    .join('\n        ');

  const footerText = site.footer
    ? renderInline(site.footer)
    : `© ${new Date().getFullYear()} ${escapeHtml(site.title)} · 由 Node.js 驱动`;
  const rssLink = featureEnabled(ctx.config, 'rss')
    ? '<a class="footer-link" href="/rss.xml">RSS 订阅</a>'
    : '';

  const pageTitle = title ? `${title} · ${site.title}` : site.title;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  ${head({
    title: pageTitle,
    description: description || site.subtitle,
    stylesheet: 'site.css',
    extra: `  <link rel="stylesheet" href="${assetUrl(`themes/${theme.id}.css`)}">
  <meta name="theme-color" content="${theme.colors[0]}">
`,
  })}
</head>
<body>
  <header class="site-header">
    <div class="wrap header-inner">
      <a class="brand" href="${homeLink}">${escapeHtml(site.title)}</a>
      <nav class="site-nav">
        ${navHtml}
      </nav>
    </div>
  </header>
  <main class="main${wide ? ' main-wide' : ''}">
${body}
  </main>
  <footer class="site-footer">
    <div class="wrap footer-inner">
      <span>${footerText}</span>
      ${rssLink}
    </div>
  </footer>
</body>
</html>`;
}

function adminLayout(ctx, { title, active, body }) {
  const site = ctx.config.site;
  const base = ctx.adminBase;
  const link = (item) =>
    `<a class="side-link${active === item.id ? ' is-active' : ''}" href="${base}${item.path}">${escapeHtml(item.label)}</a>`;
  const contentNav = ADMIN_CONTENT_NAV.filter((item) => featureEnabled(ctx.config, item.feature));

  return `<!doctype html>
<html lang="zh-CN">
<head>
  ${head({ title: `${title} · 后台`, stylesheet: 'admin.css' })}
</head>
<body class="admin-body">
  <div class="admin-shell">
    <header class="admin-header">
      <div class="admin-header-inner">
        <a class="admin-brand" href="${base}">${escapeHtml(site.title)} <span class="admin-brand-tag">后台</span></a>
        <nav class="admin-nav">
          <a href="/" target="_blank" rel="noopener">查看网站 ↗</a>
          <form method="post" action="${base}/logout"><button type="submit" class="link-button">退出登录</button></form>
        </nav>
      </div>
    </header>
    <div class="admin-body-inner">
      <aside class="admin-sidebar">
        <p class="side-heading">内容</p>
        ${contentNav.map(link).join('\n        ')}
        <p class="side-heading">站点</p>
        ${ADMIN_SETTINGS_NAV.map(link).join('\n        ')}
      </aside>
      <main class="admin-content">
        <div class="admin-content-head">
          <h1>${escapeHtml(title)}</h1>
        </div>
${body}
      </main>
    </div>
  </div>
  <script src="${assetUrl('admin.js')}" defer></script>
</body>
</html>`;
}

function authLayout(ctx, { body }) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  ${head({ title: '登录后台', stylesheet: 'admin.css' })}
</head>
<body class="admin-body">
${body}
</body>
</html>`;
}

module.exports = { publicLayout, adminLayout, authLayout, assetUrl };
