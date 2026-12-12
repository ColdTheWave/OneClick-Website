'use strict';

const { escapeHtml } = require('../markdown');
const { adminLayout, authLayout } = require('./layout');
const { THEMES, getTheme } = require('../themes');
const { FEATURES, featureEnabled } = require('../features');
const { formatDateTime, mediaPath, downloadPath } = require('./pages');

const SITE_VERSION = (() => {
  try {
    return String(require('../../webby-site.json').version || '').trim();
  } catch {
    return '';
  }
})();

const VIDEO_PATTERN = /^\/media\/[a-f0-9-]+\.[a-z0-9]+$/i;

function videoPath(value) {
  return VIDEO_PATTERN.test(String(value || '')) ? value : '';
}

const STAT_ITEMS = [
  { feature: 'posts', label: '文章', collection: 'posts', path: '/posts' },
  { feature: 'home', label: '公告', collection: 'announcements', path: '/announcements' },
  { feature: 'moments', label: '动态', collection: 'moments', path: '/moments' },
  { feature: 'gallery', label: '照片', collection: 'gallery', path: '/gallery' },
  { feature: 'radio', label: '音频', collection: 'radio', path: '/radio' },
  { feature: 'books', label: '书库', collection: 'books', path: '/books' },
  { feature: 'movies', label: '影视', collection: 'movies', path: '/movies' },
  { feature: 'files', label: '文件', collection: 'files', path: '/files' },
  { feature: 'guestbook', label: '留言', collection: 'messages', path: '/messages' },
];

function panel(title, body, { note = '', className = '', action = '' } = {}) {
  return `<section class="panel ${className}">
  <div class="panel-heading">
    <h2>${escapeHtml(title)}</h2>
    <span class="panel-heading-side">
      ${note ? `<span class="panel-note">${escapeHtml(note)}</span>` : ''}
      ${action}
    </span>
  </div>
  ${body}
</section>`;
}

function alertBox({ ok = '', err = '' }) {
  if (ok) return `<p class="alert alert-ok">${escapeHtml(ok)}</p>`;
  if (err) return `<p class="alert alert-error">${escapeHtml(err)}</p>`;
  return '';
}

function hint(text) {
  return text ? `<em class="field-hint">${escapeHtml(text)}</em>` : '';
}

function login(ctx, { error = '' } = {}) {
  const base = ctx.adminBase;
  const body = `<div class="auth-wrap">
  <form class="auth-card" method="post" action="${base}/login">
    <h1>登录后台</h1>
    <p class="auth-hint">管理内容、主题与功能</p>
    ${error ? `<p class="alert alert-error">${escapeHtml(error)}</p>` : ''}
    <label class="field">
      <span>账号</span>
      <input type="text" name="username" value="${escapeHtml(ctx.config.admin.username)}" autocomplete="username" required>
    </label>
    <label class="field">
      <span>密码</span>
      <input type="password" name="password" autocomplete="current-password" required autofocus>
    </label>
    <button type="submit" class="btn btn-primary btn-block">登录</button>
    <a class="auth-back" href="/">← 返回网站</a>
  </form>
</div>`;
  return authLayout(ctx, { body });
}

function overview(ctx) {
  const site = ctx.config.site;
  const base = ctx.adminBase;
  const theme = getTheme(site.theme);
  const enabled = FEATURES.filter((feature) => featureEnabled(ctx.config, feature.id));
  const disabledCount = FEATURES.length - enabled.length;

  const stats = STAT_ITEMS.filter((item) => featureEnabled(ctx.config, item.feature));

  const statCards = stats
    .map(
      (item) => `<a class="stat-card" href="${base}${item.path}">
  <span class="stat-value">${ctx.stores[item.collection].count()}</span>
  <span class="stat-label">${item.label}</span>
</a>`
    )
    .join('\n');

  const featureChips = enabled
    .map((feature) => `<span class="chip">${escapeHtml(feature.label)}</span>`)
    .join('');

  const maintenance = site.maintenance && site.maintenance.enabled
    ? '<span class="chip chip-warn">维护模式已开启</span>'
    : '';

  const body = `<div class="stat-grid">
${statCards || '<p class="empty-state">还没有开启任何内容功能，先去「功能开关」打开需要的页面。</p>'}
</div>
${panel(
    '站点状态',
    `<div class="overview-grid">
  <div class="overview-item">
    <span class="overview-label">当前主题</span>
    <span class="overview-value">${escapeHtml(theme.name)}</span>
    <a class="text-link" href="${base}/themes">更换主题 →</a>
  </div>
  <div class="overview-item">
    <span class="overview-label">已开启功能</span>
    <span class="overview-value">${enabled.length} / ${FEATURES.length}</span>
    <a class="text-link" href="${base}/features">调整功能 →</a>
  </div>
  <div class="overview-item">
    <span class="overview-label">网站版本</span>
    <span class="overview-value">${SITE_VERSION ? `v${escapeHtml(SITE_VERSION)}` : '未知'}</span>
    <span class="muted small">内置网站包</span>
  </div>
  <div class="overview-item overview-item-wide">
    <span class="overview-label">导航预览</span>
    <div class="chip-row">${featureChips || '<span class="muted">未开启任何页面</span>'}${maintenance}</div>
    ${disabledCount ? `<span class="muted small">还有 ${disabledCount} 个功能处于关闭状态</span>` : ''}
  </div>
</div>`,
    { className: 'panel-wide' }
  )}
${panel(
    '开始使用',
    `<ol class="tips-list">
  <li>在左侧「内容」里写文章、发动态、传照片，内容可以随时编辑或删除。</li>
  <li>到「功能开关」打开想展示的页面，关掉的页面不会出现在导航与后台标签里。</li>
  <li>到「主题外观」挑一套喜欢的配色，保存后刷新网站即可看到效果。</li>
  <li>更新网站或导入数据前，先到「备份恢复」导出一份全站数据。</li>
</ol>`
  )}`;

  return adminLayout(ctx, { title: '概览', active: 'overview', body });
}

function summaryOf(type, item) {
  for (const field of type.fields) {
    if (
      field.type === 'image' ||
      field.type === 'images' ||
      field.type === 'audio' ||
      field.type === 'file' ||
      field.type === 'video'
    ) {
      continue;
    }
    const value = String(item[field.name] || '').replace(/\s+/g, ' ').trim();
    if (value) return value.slice(0, 60);
  }
  if (type.label === '相册') return item.caption || '照片';
  if (type.label === '电台') return item.title || '音频';
  if (type.label === '文件') return item.name || item.filename || '文件';
  return '(未命名)';
}

function thumbOf(item) {
  const image = mediaPath(item.image) || mediaPath((item.images || [])[0]);
  if (image) return `<img class="row-thumb" src="${image}" alt="">`;
  if (item.audio) return '<span class="row-icon" aria-hidden="true">♪</span>';
  if (item.video) return '<span class="row-icon" aria-hidden="true">▶</span>';
  if (item.file) return '<span class="row-icon" aria-hidden="true">▤</span>';
  return '';
}

function fieldsHtml(type, item = null) {
  return type.fields
    .map((field) => fieldControl(field, item ? item[field.name] : ''))
    .join('\n');
}

function fieldControl(field, value = '') {
  const id = `field-${field.name}`;
  const required = field.required ? ' required' : '';
  const placeholder = field.placeholder ? ` placeholder="${escapeHtml(field.placeholder)}"` : '';

  if (field.type === 'textarea') {
    return `<label class="field" for="${id}">
  <span>${escapeHtml(field.label)}</span>
  <textarea id="${id}" name="${field.name}" rows="${field.rows || 5}"${required}${placeholder}>${escapeHtml(value || '')}</textarea>
  ${hint(field.hint)}
</label>`;
  }

  if (field.type === 'select') {
    const options = (field.options || [])
      .map((option) => `<option value="${escapeHtml(option)}"${option === value ? ' selected' : ''}>${escapeHtml(option)}</option>`)
      .join('');
    return `<label class="field" for="${id}">
  <span>${escapeHtml(field.label)}</span>
  <select id="${id}" name="${field.name}">${options}</select>
  ${hint(field.hint)}
</label>`;
  }

  if (field.type === 'image' || field.type === 'images' || field.type === 'audio' || field.type === 'file' || field.type === 'video') {
    return mediaField(field, value);
  }

  const inputType = field.type === 'url' ? 'url' : field.type === 'number' ? 'number' : 'text';
  const step = field.step ? ` step="${escapeHtml(field.step)}"` : '';
  return `<label class="field" for="${id}">
  <span>${escapeHtml(field.label)}</span>
  <input id="${id}" type="${inputType}" name="${field.name}" value="${escapeHtml(value || '')}"${placeholder}${step}${required}>
  ${hint(field.hint)}
</label>`;
}

function mediaField(field, value) {
  if (field.type === 'audio') {
    const audio = mediaPath(value);
    return `<div class="field media-field" data-media-field data-kind="audio">
  <span>${escapeHtml(field.label)}</span>
  ${audio ? `<div class="media-existing"><audio controls preload="metadata" src="${audio}"></audio><span class="media-note">当前音频</span></div>` : ''}
  <input type="file" accept="audio/*" data-media-input="audio">
  <input type="hidden" name="${field.name}" value="">
  <div class="media-preview" data-preview></div>
  ${hint(field.hint || '选择文件后会自动上传')}
</div>`;
  }

  if (field.type === 'video') {
    const video = videoPath(value);
    return `<div class="field media-field" data-media-field data-kind="video">
  <span>${escapeHtml(field.label)}</span>
  ${video ? `<div class="media-existing"><video class="media-video" controls preload="metadata" src="${video}"></video></div>` : ''}
  <input type="file" accept="video/*" data-media-input="video">
  <input type="hidden" name="${field.name}" value="">
  <input type="hidden" name="${field.name}__filename" value="">
  <div class="media-preview" data-preview></div>
  ${hint(field.hint || '选择视频后上传，网站会用原生播放器播放')}
</div>`;
  }

  if (field.type === 'images') {
    const images = (Array.isArray(value) ? value : []).map(mediaPath).filter(Boolean);
    return `<div class="field media-field" data-media-field data-kind="images">
  <span>${escapeHtml(field.label)}</span>
  ${
    images.length
      ? `<div class="media-existing media-thumbs">
    ${images
      .map(
        (src) => `<label class="thumb-item">
      <img src="${src}" alt="">
      <input type="checkbox" name="removeImages" value="${src}">
      <span>删除</span>
    </label>`
      )
      .join('\n    ')}
  </div>`
      : ''
  }
  <input type="file" accept="image/*" multiple data-media-input="images" data-name="${field.name}">
  <div class="media-preview" data-preview></div>
  ${hint('新选图片会追加到已有图片后面；勾选上方缩略图可删除旧图')}
</div>`;
  }

  if (field.type === 'file') {
    const file = downloadPath(value);
    return `<div class="field media-field" data-media-field data-kind="file">
  <span>${escapeHtml(field.label)}</span>
  ${file ? `<div class="media-existing"><a class="text-link" href="${file}" download>当前文件 ↓</a></div>` : ''}
  <input type="file" data-media-input="file">
  <input type="hidden" name="${field.name}" value="">
  <input type="hidden" name="${field.name}__filename" value="">
  <div class="media-preview" data-preview></div>
  ${hint(field.hint || '支持 PDF、压缩包、Office 文档、文本与音视频，40MB 以内')}
</div>`;
  }

  const image = mediaPath(value);
  return `<div class="field media-field" data-media-field data-kind="image">
  <span>${escapeHtml(field.label)}</span>
  ${image ? `<div class="media-existing"><img class="media-image" src="${image}" alt=""><span class="media-note">当前图片</span></div>` : ''}
  <input type="file" accept="image/*" data-media-input="image">
  <input type="hidden" name="${field.name}" value="">
  <div class="media-preview" data-preview></div>
  ${hint(field.hint || '选择图片后会自动压缩上传')}
</div>`;
}

function contentList(ctx, { key, type, items, ok = '', err = '', page = 1 }) {
  const base = ctx.adminBase;
  const perPage = 20;
  const totalPages = Math.max(1, Math.ceil(items.length / perPage));
  const current = Math.min(Math.max(1, page), totalPages);
  const start = (current - 1) * perPage;
  const pageItems = items.slice(start, start + perPage);
  const isMessages = key === 'messages';

  const rows = isMessages
    ? ''
    : pageItems
        .map((item) => {
          const summary = summaryOf(type, item);
          return `<div class="admin-row">
  <div class="admin-row-main">
    <div class="admin-row-title">${thumbOf(item)}<span>${escapeHtml(summary)}</span></div>
    <div class="admin-row-meta">${formatDateTime(item.createdAt)}</div>
  </div>
  <div class="admin-row-actions">
    ${type.preview ? `<a class="btn btn-ghost btn-sm" href="${type.preview(item)}" target="_blank" rel="noopener">查看</a>` : ''}
    ${type.readonly ? '' : `<a class="btn btn-ghost btn-sm" href="${base}/${key}/${item.id}/edit">编辑</a>`}
    <form method="post" action="${base}/${key}/${item.id}/delete" onsubmit="return confirm('确定删除这条${escapeHtml(type.singular)}？此操作不可恢复。');">
      <button type="submit" class="btn btn-danger btn-sm">删除</button>
    </form>
  </div>
</div>`;
        })
        .join('\n');

  const messageCards = isMessages
    ? pageItems
        .map((item) => {
          const email = String(item.email || '').trim();
          const name = String(item.name || '').trim();
          const who = email || name || '匿名访客';
          return `<article class="admin-message-card">
  <div class="admin-message-head">
    <div class="admin-message-who">
      <strong>${escapeHtml(who)}</strong>
      ${email && name ? `<span>${escapeHtml(name)}</span>` : ''}
    </div>
    <time datetime="${escapeHtml(item.createdAt)}">${formatDateTime(item.createdAt)}</time>
  </div>
  <p>${escapeHtml(item.content || '').replace(/\n/g, '<br>')}</p>
  <form method="post" action="${base}/${key}/${item.id}/delete" onsubmit="return confirm('确定删除这条留言？此操作不可恢复。');">
    <button type="submit" class="btn btn-danger btn-sm">删除</button>
  </form>
</article>`;
        })
        .join('\n')
    : '';

  const createAction = type.readonly
    ? ''
    : `<a class="btn btn-primary btn-sm" href="${base}/${key}/new">新建${escapeHtml(type.singular)}</a>`;

  const numberLinks = [];
  for (let index = 1; index <= totalPages; index += 1) {
    if (index === 1 || index === totalPages || Math.abs(index - current) <= 2) {
      numberLinks.push(
        index === current
          ? `<span class="page-num is-current">${index}</span>`
          : `<a class="page-num" href="${base}/${key}?page=${index}">${index}</a>`
      );
    } else if (numberLinks[numberLinks.length - 1] !== '<span class="page-ellipsis">…</span>') {
      numberLinks.push('<span class="page-ellipsis">…</span>');
    }
  }

  const pager =
    totalPages > 1
      ? `<nav class="admin-pagination" aria-label="分页">
  ${current > 1 ? `<a class="btn btn-ghost btn-sm" href="${base}/${key}?page=${current - 1}">上一页</a>` : ''}
  <span class="page-numbers">${numberLinks.join('')}</span>
  ${current < totalPages ? `<a class="btn btn-ghost btn-sm" href="${base}/${key}?page=${current + 1}">下一页</a>` : ''}
</nav>`
      : '';

  const listPanel = panel(
    `${type.label}列表`,
    items.length
      ? isMessages
        ? `<div class="admin-message-list">${messageCards}</div>${pager}`
        : `<div class="admin-list">${rows}</div>${pager}`
      : '<p class="empty-state">还没有内容。</p>',
    { note: `${items.length} 条`, action: createAction }
  );

  const body = `${alertBox({ ok, err })}
${listPanel}`;

  return adminLayout(ctx, { title: type.label, active: key, body });
}

function contentNew(ctx, { key, type, err = '' }) {
  const base = ctx.adminBase;
  const body = `${alertBox({ err })}
${panel(
    `新建${type.singular}`,
    `<form method="post" action="${base}/${key}" class="stack">
${fieldsHtml(type)}
  <div class="form-actions">
    <button type="submit" class="btn btn-primary">发布${escapeHtml(type.singular)}</button>
    <a class="btn btn-ghost" href="${base}/${key}">返回列表</a>
  </div>
</form>`
  )}`;

  return adminLayout(ctx, { title: `新建${type.singular}`, active: key, body });
}

function contentEdit(ctx, { key, type, item, err = '' }) {
  const base = ctx.adminBase;
  const body = `${alertBox({ err })}
${panel(
    `编辑${type.singular}`,
    `<form method="post" action="${base}/${key}/${item.id}" class="stack">
${fieldsHtml(type, item)}
  <div class="form-actions">
    <button type="submit" class="btn btn-primary">保存修改</button>
    <a class="btn btn-ghost" href="${base}/${key}">返回列表</a>
    ${type.preview ? `<a class="text-link" href="${type.preview(item)}" target="_blank" rel="noopener">在网站查看 →</a>` : ''}
  </div>
</form>`
  )}`;

  return adminLayout(ctx, { title: `编辑${type.singular}`, active: key, body });
}

function settings(ctx, { ok = '', err = '' }) {
  const site = ctx.config.site;
  const base = ctx.adminBase;
  const maintenance = site.maintenance || { enabled: false, message: '' };

  const body = `${alertBox({ ok, err })}
${panel(
    '基本信息',
    `<form method="post" action="${base}/settings" class="stack">
  <div class="field-row">
    <label class="field"><span>网站标题</span><input type="text" name="title" value="${escapeHtml(site.title)}" required></label>
    <label class="field"><span>副标题</span><input type="text" name="subtitle" value="${escapeHtml(site.subtitle)}" placeholder="一句话介绍"></label>
  </div>
  <label class="field"><span>关于页面内容</span><textarea name="about" rows="8">${escapeHtml(site.about)}</textarea>
    ${hint('支持空行分段、## 小标题、- 列表、**加粗**、[文字](链接)')}
  </label>
  <label class="field"><span>页脚文字</span><input type="text" name="footer" value="${escapeHtml(site.footer)}" placeholder="留空则显示默认版权信息">
    ${hint('支持简单排版，例如写邮箱或备案号')}
  </label>
  <div class="panel-divider"></div>
  <label class="switch-row">
    <span class="switch-text">
      <span class="switch-label">维护模式</span>
      <span class="switch-desc">开启后访客只能看到「网站维护中」，已登录的管理员仍可正常浏览和进后台</span>
    </span>
    <span class="switch">
      <input type="checkbox" name="maintenance"${maintenance.enabled ? ' checked' : ''}>
      <span class="switch-track" aria-hidden="true"></span>
    </span>
  </label>
  <label class="field"><span>维护页提示文字（可留空）</span>
    <input type="text" name="maintenanceMessage" value="${escapeHtml(maintenance.message)}" placeholder="站点正在整理中，请稍后回来。" maxlength="300">
  </label>
  <div class="form-actions"><button type="submit" class="btn btn-primary">保存设置</button></div>
</form>`
  )}`;
  return adminLayout(ctx, { title: '站点信息', active: 'settings', body });
}

function themes(ctx, { ok = '', err = '' }) {
  const base = ctx.adminBase;
  const current = getTheme(ctx.config.site.theme);
  const cards = THEMES.map(
    (theme) => `<label class="theme-card${theme.id === current.id ? ' is-active' : ''}" data-theme-card>
  <input type="radio" name="theme" value="${theme.id}"${theme.id === current.id ? ' checked' : ''}>
  <span class="theme-swatches">
    ${theme.colors.map((color) => `<i style="background:${color}"></i>`).join('')}
  </span>
  <span class="theme-name">${escapeHtml(theme.name)}</span>
  <span class="theme-desc">${escapeHtml(theme.description)}</span>
</label>`
  ).join('\n');

  const body = `${alertBox({ ok, err })}
${panel(
    '选择主题',
    `<form method="post" action="${base}/themes">
  <div class="theme-grid">
${cards}
  </div>
  <div class="form-actions">
    <button type="submit" class="btn btn-primary">保存主题</button>
    <a class="text-link" href="/" target="_blank" rel="noopener">预览网站 →</a>
  </div>
</form>`,
    { note: '主题只影响访客看到的网站，不影响后台样式' }
  )}`;
  return adminLayout(ctx, { title: '主题外观', active: 'themes', body });
}

function features(ctx, { ok = '', err = '' }) {
  const base = ctx.adminBase;
  const rows = FEATURES.map((feature) => {
    const enabled = featureEnabled(ctx.config, feature.id);
    return `<label class="switch-row">
  <span class="switch-text">
    <span class="switch-label">${escapeHtml(feature.label)}</span>
    <span class="switch-desc">${escapeHtml(feature.description)}</span>
  </span>
  <span class="switch">
    <input type="checkbox" name="feature_${feature.id}"${enabled ? ' checked' : ''}>
    <span class="switch-track" aria-hidden="true"></span>
  </span>
</label>`;
  }).join('\n');

  const body = `${alertBox({ ok, err })}
${panel(
    '页面开关',
    `<form method="post" action="${base}/features">
  <div class="switch-list">
${rows}
  </div>
  <div class="form-actions"><button type="submit" class="btn btn-primary">保存开关</button></div>
  <p class="field-hint">关闭的功能会从导航和后台标签中隐藏，对应页面返回 404；内容不会被删除，重新打开即可恢复。</p>
</form>`,
    { note: '按需开启，站点更轻' }
  )}`;
  return adminLayout(ctx, { title: '功能开关', active: 'features', body });
}

function backup(ctx, { ok = '', err = '' }) {
  const base = ctx.adminBase;
  const body = `${alertBox({ ok, err })}
${panel(
    '导出全站数据',
    `<p class="backup-text">导出内容、站点设置、主题、功能开关与维护模式，并包含全部图片、音频与文件。管理员账号、密码和安全入口不会写入备份。</p>
<div class="form-actions">
  <a class="btn btn-primary" href="${base}/backup/export">下载备份 JSON</a>
</div>`
  )}
${panel(
    '导入备份',
    `<p class="backup-text backup-warning">导入会用备份内容覆盖当前的文章、动态、相册、电台、书库、友链、影视、文件、留言与站点设置，且不可撤销。请先导出一份当前数据。</p>
<div class="backup-import" data-import-url="${base}/backup/import">
  <input type="file" id="backup-file" accept=".json,application/json">
  <button type="button" class="btn btn-danger-solid" id="backup-import-btn">选择并导入备份</button>
  <p class="field-hint" id="backup-status">导入过程可能需要几十秒，请勿关闭页面。</p>
</div>`
  )}`;
  return adminLayout(ctx, { title: '备份恢复', active: 'backup', body });
}

function account(ctx, { ok = '', err = '' }) {
  const base = ctx.adminBase;
  const admin = ctx.config.admin;
  const body = `${alertBox({ ok, err })}
${panel(
    '账号信息',
    `<form method="post" action="${base}/account" class="stack">
  <div class="field-row">
    <label class="field"><span>管理员账号</span>
      <input type="text" name="username" value="${escapeHtml(admin.username)}" autocomplete="username" pattern="[A-Za-z0-9_-]{3,32}" required>
      ${hint('3–32 位，仅限字母、数字、下划线、短横线')}
    </label>
    <label class="field"><span>安全入口</span>
      <input type="text" name="entry" value="${escapeHtml(admin.entry || 'admin')}" spellcheck="false" required>
      ${hint('例如 admin/nevergonnagiveyouup；改完后原 /admin 会返回 404')}
    </label>
  </div>
  <div class="panel-divider"></div>
  <label class="field"><span>当前密码（必填）</span>
    <input type="password" name="current" autocomplete="current-password" required>
  </label>
  <div class="field-row">
    <label class="field"><span>新密码（留空则不修改）</span>
      <input type="password" name="next" autocomplete="new-password" minlength="6">
    </label>
    <label class="field"><span>确认新密码</span>
      <input type="password" name="confirm" autocomplete="new-password" minlength="6">
    </label>
  </div>
  <div class="form-actions"><button type="submit" class="btn btn-primary">保存账号设置</button></div>
  <p class="field-hint">修改安全入口后，后台地址会立即变化，请先记下新地址再保存。</p>
</form>`
  )}`;
  return adminLayout(ctx, { title: '账号与入口', active: 'account', body });
}

module.exports = {
  login,
  overview,
  contentList,
  contentNew,
  contentEdit,
  settings,
  themes,
  features,
  backup,
  account,
};
