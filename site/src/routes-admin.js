'use strict';

const auth = require('./auth');
const {
  saveConfig,
  hashPassword,
  verifyPassword,
  isValidEntry,
} = require('./config');
const { sendHtml, sendJson, redirect } = require('./http');
const views = require('./views/admin');
const { getType } = require('./content');
const { THEMES } = require('./themes');
const { FEATURES } = require('./features');
const {
  saveUpload,
  removeUpload,
  saveDocument,
  removeDocument,
  saveVideo,
  removeVideo,
} = require('./uploads');
const { createBackup, restoreBackup } = require('./backup');

function flash(ctx) {
  return { ok: ctx.query.get('ok') || '', err: ctx.query.get('err') || '' };
}

function requireLogin(ctx) {
  if (ctx.session) return true;
  redirect(ctx.res, `${ctx.adminBase}/login`);
  return false;
}

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function collectFields(ctx, type, existing = null) {
  const data = {};

  for (const field of type.fields) {
    const raw = first(ctx.body[field.name]);

    if (field.type === 'image' || field.type === 'audio') {
      if (raw) {
        const saved = saveUpload({
          dataUrl: raw,
          uploadsDir: ctx.uploadsDir,
          kind: field.type === 'audio' ? 'audio' : 'image',
        });
        if (existing && existing[field.name]) removeUpload(existing[field.name], ctx.uploadsDir);
        data[field.name] = saved;
      } else {
        data[field.name] = existing ? existing[field.name] || '' : '';
      }
    } else if (field.type === 'file') {
      if (raw) {
        const originalName = String(first(ctx.body[`${field.name}__filename`]) || 'file');
        const saved = saveDocument({ dataUrl: raw, filename: originalName, filesDir: ctx.filesDir });
        if (existing && existing[field.name]) removeDocument(existing[field.name], ctx.filesDir);
        data[field.name] = saved.url;
        data.size = saved.size;
        data.filename = saved.filename;
      } else {
        data[field.name] = existing ? existing[field.name] || '' : '';
        if (existing) {
          data.size = existing.size;
          data.filename = existing.filename;
        }
      }
    } else if (field.type === 'video') {
      if (raw) {
        const originalName = String(first(ctx.body[`${field.name}__filename`]) || 'video.mp4');
        const saved = saveVideo({ dataUrl: raw, filename: originalName, mediaDir: ctx.mediaDir });
        if (existing && existing[field.name]) removeVideo(existing[field.name], ctx.mediaDir);
        data[field.name] = saved.url;
        data.videoSize = saved.size;
        data.videoFilename = saved.filename;
      } else {
        data[field.name] = existing ? existing[field.name] || '' : '';
        if (existing) {
          data.videoSize = existing.videoSize;
          data.videoFilename = existing.videoFilename;
        }
      }
    } else if (field.type === 'images') {
      const previous = existing ? existing.images || [] : [];
      const removals = [].concat(ctx.body.removeImages || []).map(String);
      const kept = previous.filter((url) => !removals.includes(url));
      for (const url of previous) if (removals.includes(url)) removeUpload(url, ctx.uploadsDir);

      const additions = [].concat(ctx.body[field.name] || [])
        .filter(Boolean)
        .map((dataUrl) => saveUpload({ dataUrl, uploadsDir: ctx.uploadsDir, kind: 'image' }));

      data[field.name] = [...kept, ...additions].slice(0, 9);
    } else if (field.type === 'select') {
      const value = String(raw || '');
      const options = field.options || [];
      data[field.name] = options.includes(value) ? value : options[0] || '';
    } else {
      data[field.name] = String(raw || '').trim();
    }

    if (field.required && !data[field.name]) {
      throw new Error(`请填写${field.label}`);
    }
  }

  return data;
}

function removeItemFiles(ctx, type, item) {
  for (const field of type.fields) {
    if (field.type === 'image' || field.type === 'audio') {
      removeUpload(item[field.name], ctx.uploadsDir);
    } else if (field.type === 'file') {
      removeDocument(item[field.name], ctx.filesDir);
    } else if (field.type === 'video') {
      removeVideo(item[field.name], ctx.mediaDir);
    } else if (field.type === 'images') {
      for (const url of item[field.name] || []) removeUpload(url, ctx.uploadsDir);
    }
  }
}

function register(router) {
  router.get('/admin/login', (ctx) => {
    if (ctx.session) return redirect(ctx.res, ctx.adminBase);
    return sendHtml(ctx.res, views.login(ctx, { error: ctx.query.get('err') || '' }));
  });

  router.post('/admin/login', (ctx) => {
    const username = String(first(ctx.body.username) || '');
    const password = String(first(ctx.body.password) || '');
    const admin = ctx.config.admin;

    if (username === admin.username && verifyPassword(password, admin.passwordHash)) {
      const token = auth.createSession(admin.username);
      return redirect(ctx.res, ctx.adminBase, { 'Set-Cookie': auth.sessionCookie(token) });
    }
    return redirect(ctx.res, `${ctx.adminBase}/login?err=${encodeURIComponent('账号或密码不正确')}`);
  });

  router.post('/admin/logout', (ctx) => {
    auth.destroySession(ctx.token);
    return redirect(ctx.res, '/', { 'Set-Cookie': auth.clearCookie() });
  });

  router.get('/admin', (ctx) => {
    if (!requireLogin(ctx)) return;
    return sendHtml(ctx.res, views.overview(ctx));
  });

  router.get('/admin/settings', (ctx) => {
    if (!requireLogin(ctx)) return;
    return sendHtml(ctx.res, views.settings(ctx, flash(ctx)));
  });

  router.post('/admin/settings', (ctx) => {
    if (!requireLogin(ctx)) return;
    const title = String(first(ctx.body.title) || '').trim();
    ctx.config.site = {
      ...ctx.config.site,
      title: title || ctx.config.site.title,
      subtitle: String(first(ctx.body.subtitle) || '').trim(),
      about: String(first(ctx.body.about) || ''),
      footer: String(first(ctx.body.footer) || '').trim(),
      maintenance: {
        enabled: first(ctx.body.maintenance) === 'on',
        message: String(first(ctx.body.maintenanceMessage) || '').trim().slice(0, 300),
      },
    };
    saveConfig(ctx.config);
    return redirect(ctx.res, `${ctx.adminBase}/settings?ok=${encodeURIComponent('站点信息已保存')}`);
  });

  router.get('/admin/themes', (ctx) => {
    if (!requireLogin(ctx)) return;
    return sendHtml(ctx.res, views.themes(ctx, flash(ctx)));
  });

  router.post('/admin/themes', (ctx) => {
    if (!requireLogin(ctx)) return;
    const themeId = String(first(ctx.body.theme) || '');
    if (!THEMES.some((theme) => theme.id === themeId)) {
      return redirect(ctx.res, `${ctx.adminBase}/themes?err=${encodeURIComponent('请选择一个有效的主题')}`);
    }
    ctx.config.site = { ...ctx.config.site, theme: themeId };
    saveConfig(ctx.config);
    return redirect(ctx.res, `${ctx.adminBase}/themes?ok=${encodeURIComponent('主题已更新，打开网站即可看到效果')}`);
  });

  router.get('/admin/features', (ctx) => {
    if (!requireLogin(ctx)) return;
    return sendHtml(ctx.res, views.features(ctx, flash(ctx)));
  });

  router.post('/admin/features', (ctx) => {
    if (!requireLogin(ctx)) return;
    const features = { ...ctx.config.site.features };
    for (const feature of FEATURES) {
      features[feature.id] = ctx.body[`feature_${feature.id}`] === 'on';
    }
    ctx.config.site = { ...ctx.config.site, features };
    saveConfig(ctx.config);
    return redirect(ctx.res, `${ctx.adminBase}/features?ok=${encodeURIComponent('功能开关已保存')}`);
  });

  router.get('/admin/backup', (ctx) => {
    if (!requireLogin(ctx)) return;
    return sendHtml(ctx.res, views.backup(ctx, flash(ctx)));
  });

  router.get('/admin/backup/export', (ctx) => {
    if (!requireLogin(ctx)) return;
    try {
      const backup = createBackup(ctx.config, ctx.stores, ctx);
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12);
      ctx.res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="webby-backup-${stamp}.json"`,
        'Cache-Control': 'no-store',
      });
      ctx.res.end(JSON.stringify(backup, null, 2));
    } catch (error) {
      return sendHtml(
        ctx.res,
        `<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;padding:40px"><h1>导出失败</h1><p>${error.message}</p><p><a href="${ctx.adminBase}/backup">返回备份页</a></p></body>`,
        500
      );
    }
  });

  router.post('/admin/backup/import', (ctx) => {
    if (!requireLogin(ctx)) return;
    try {
      const result = restoreBackup(ctx.body, ctx);
      return sendJson(ctx.res, { ok: true, media: result.media });
    } catch (error) {
      return sendJson(ctx.res, { ok: false, error: error.message }, 400);
    }
  });

  router.get('/admin/account', (ctx) => {
    if (!requireLogin(ctx)) return;
    return sendHtml(ctx.res, views.account(ctx, flash(ctx)));
  });

  router.post('/admin/account', (ctx) => {
    if (!requireLogin(ctx)) return;
    const current = String(first(ctx.body.current) || '');
    if (!verifyPassword(current, ctx.config.admin.passwordHash)) {
      return redirect(ctx.res, `${ctx.adminBase}/account?err=${encodeURIComponent('当前密码不正确')}`);
    }

    const username = String(first(ctx.body.username) || '').trim();
    if (!/^[A-Za-z0-9_-]{3,32}$/.test(username)) {
      return redirect(
        ctx.res,
        `${ctx.adminBase}/account?err=${encodeURIComponent('账号需为 3–32 位字母、数字、下划线或短横线')}`
      );
    }

    const entryRaw = String(first(ctx.body.entry) || '')
      .trim()
      .replace(/^\/+|\/+$/g, '');
    if (!isValidEntry(entryRaw)) {
      return redirect(
        ctx.res,
        `${ctx.adminBase}/account?err=${encodeURIComponent('安全入口必须以 admin 开头，可加 1–3 段字母数字，例如 admin/nevergonnagiveyouup')}`
      );
    }

    const next = String(first(ctx.body.next) || '');
    const confirm = String(first(ctx.body.confirm) || '');
    if (next || confirm) {
      if (next.length < 6) {
        return redirect(ctx.res, `${ctx.adminBase}/account?err=${encodeURIComponent('新密码至少 6 位')}`);
      }
      if (next !== confirm) {
        return redirect(ctx.res, `${ctx.adminBase}/account?err=${encodeURIComponent('两次输入的新密码不一致')}`);
      }
    }

    ctx.config.admin.username = username;
    ctx.config.admin.entry = entryRaw;
    if (next) ctx.config.admin.passwordHash = hashPassword(next);
    saveConfig(ctx.config);

    const newBase = `/${entryRaw}`;
    return redirect(ctx.res, `${newBase}/account?ok=${encodeURIComponent('账号设置已保存，请记好新的后台入口')}`);
  });

  router.get('/admin/password', (ctx) => {
    if (!requireLogin(ctx)) return;
    return redirect(ctx.res, `${ctx.adminBase}/account`);
  });

  router.get('/admin/:type', (ctx) => {
    if (!requireLogin(ctx)) return;
    const type = getType(ctx.params.type);
    if (!type) return redirect(ctx.res, ctx.adminBase);
    const page = Math.max(1, Number(ctx.query.get('page')) || 1);
    return sendHtml(
      ctx.res,
      views.contentList(ctx, {
        key: ctx.params.type,
        type,
        items: ctx.stores[ctx.params.type].list(),
        page,
        ...flash(ctx),
      })
    );
  });

  router.get('/admin/:type/new', (ctx) => {
    if (!requireLogin(ctx)) return;
    const type = getType(ctx.params.type);
    if (!type || type.readonly) return redirect(ctx.res, `${ctx.adminBase}/${ctx.params.type}`);
    return sendHtml(
      ctx.res,
      views.contentNew(ctx, {
        key: ctx.params.type,
        type,
        err: ctx.query.get('err') || '',
      })
    );
  });

  router.get('/admin/:type/:id/edit', (ctx) => {
    if (!requireLogin(ctx)) return;
    const type = getType(ctx.params.type);
    if (!type || type.readonly) return redirect(ctx.res, `${ctx.adminBase}/${ctx.params.type}`);
    const item = ctx.stores[ctx.params.type].get(ctx.params.id);
    if (!item) {
      return redirect(ctx.res, `${ctx.adminBase}/${ctx.params.type}?err=${encodeURIComponent('内容不存在')}`);
    }
    return sendHtml(
      ctx.res,
      views.contentEdit(ctx, {
        key: ctx.params.type,
        type,
        item,
        err: ctx.query.get('err') || '',
      })
    );
  });

  router.post('/admin/:type', (ctx) => {
    if (!requireLogin(ctx)) return;
    const type = getType(ctx.params.type);
    if (!type || type.readonly) return redirect(ctx.res, ctx.adminBase);
    try {
      const data = collectFields(ctx, type);
      ctx.stores[ctx.params.type].create(data);
      return redirect(
        ctx.res,
        `${ctx.adminBase}/${ctx.params.type}?ok=${encodeURIComponent(`${type.singular}已发布`)}`
      );
    } catch (error) {
      return redirect(
        ctx.res,
        `${ctx.adminBase}/${ctx.params.type}/new?err=${encodeURIComponent(error.message)}`
      );
    }
  });

  router.post('/admin/:type/:id', (ctx) => {
    if (!requireLogin(ctx)) return;
    const type = getType(ctx.params.type);
    if (!type || type.readonly) return redirect(ctx.res, ctx.adminBase);
    const existing = ctx.stores[ctx.params.type].get(ctx.params.id);
    if (!existing) {
      return redirect(ctx.res, `${ctx.adminBase}/${ctx.params.type}?err=${encodeURIComponent('内容不存在')}`);
    }

    const back = `${ctx.adminBase}/${ctx.params.type}/${ctx.params.id}/edit`;
    try {
      const data = collectFields(ctx, type, existing);
      ctx.stores[ctx.params.type].update(ctx.params.id, data);
      return redirect(
        ctx.res,
        `${ctx.adminBase}/${ctx.params.type}?ok=${encodeURIComponent(`${type.singular}已更新`)}`
      );
    } catch (error) {
      return redirect(ctx.res, `${back}?err=${encodeURIComponent(error.message)}`);
    }
  });

  router.post('/admin/:type/:id/delete', (ctx) => {
    if (!requireLogin(ctx)) return;
    const type = getType(ctx.params.type);
    if (!type) return redirect(ctx.res, ctx.adminBase);
    const removed = ctx.stores[ctx.params.type].remove(ctx.params.id);
    if (removed) removeItemFiles(ctx, type, removed);
    return redirect(
      ctx.res,
      `${ctx.adminBase}/${ctx.params.type}?ok=${encodeURIComponent(`${type.singular}已删除`)}`
    );
  });
}

module.exports = { register };
