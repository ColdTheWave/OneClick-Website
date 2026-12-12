'use strict';

const pages = require('./views/pages');
const { send, sendHtml, sendJson, redirect } = require('./http');
const { featureEnabled, fallbackPath } = require('./features');

const guestCooldown = new Map();

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function guarded(id, handler) {
  return (ctx) => {
    if (!featureEnabled(ctx.config, id)) return sendHtml(ctx.res, pages.notFound(ctx), 404);
    return handler(ctx);
  };
}

function register(router) {
  router.get('/healthz', (ctx) => {
    sendJson(ctx.res, { ok: true, app: 'webby' });
  });

  router.get('/', (ctx) => {
    if (!featureEnabled(ctx.config, 'home')) {
      const target = fallbackPath(ctx.config);
      if (target) return redirect(ctx.res, target);
      return sendHtml(ctx.res, pages.placeholder(ctx));
    }
    return sendHtml(ctx.res, pages.home(ctx));
  });

  router.get('/posts', guarded('posts', (ctx) => sendHtml(ctx.res, pages.postsArchive(ctx))));

  router.get('/announcements/:id', (ctx) => {
    if (!featureEnabled(ctx.config, 'home')) return sendHtml(ctx.res, pages.notFound(ctx), 404);
    const item = ctx.stores.announcements.get(ctx.params.id);
    if (!item) return sendHtml(ctx.res, pages.notFound(ctx), 404);
    return sendHtml(ctx.res, pages.announcement({ ...ctx, announcement: item }));
  });

  router.get('/posts/:id', (ctx) => {
    if (!featureEnabled(ctx.config, 'posts')) return sendHtml(ctx.res, pages.notFound(ctx), 404);
    const post = ctx.stores.posts.get(ctx.params.id);
    if (!post) return sendHtml(ctx.res, pages.notFound(ctx), 404);
    return sendHtml(ctx.res, pages.post({ ...ctx, post }));
  });

  router.get('/about', guarded('about', (ctx) => sendHtml(ctx.res, pages.about(ctx))));
  router.get('/moments', guarded('moments', (ctx) => sendHtml(ctx.res, pages.moments(ctx))));
  router.get('/radio', guarded('radio', (ctx) => sendHtml(ctx.res, pages.radio(ctx))));
  router.get('/books', guarded('books', (ctx) => sendHtml(ctx.res, pages.books(ctx))));
  router.get('/gallery', guarded('gallery', (ctx) => sendHtml(ctx.res, pages.gallery(ctx))));
  router.get('/links', guarded('links', (ctx) => sendHtml(ctx.res, pages.links(ctx))));
  router.get('/movies', guarded('movies', (ctx) => sendHtml(ctx.res, pages.movies(ctx))));
  router.get('/files', guarded('files', (ctx) => sendHtml(ctx.res, pages.files(ctx))));
  router.get('/search', guarded('search', (ctx) => sendHtml(ctx.res, pages.search(ctx))));

  router.get('/guestbook', guarded('guestbook', (ctx) => sendHtml(ctx.res, pages.guestbook(ctx))));

  router.post('/guestbook', (ctx) => {
    if (!featureEnabled(ctx.config, 'guestbook')) return sendHtml(ctx.res, pages.notFound(ctx), 404);
    const fail = (message) =>
      redirect(ctx.res, `/guestbook?write=1&err=${encodeURIComponent(message)}`);

    const trap = String(first(ctx.body.website) || '').trim();
    if (trap) return redirect(ctx.res, '/guestbook?ok=1');

    const email = String(first(ctx.body.email) || '').trim().toLowerCase().slice(0, 120);
    if (!email) return fail('请填写邮箱');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('邮箱格式不正确');

    const content = String(first(ctx.body.content) || '').trim();
    if (!content) return fail('留言内容不能为空');
    if (content.length > 500) return fail('留言最多 500 个字');

    const captchaA = Number(first(ctx.body.captchaA));
    const captchaB = Number(first(ctx.body.captchaB));
    const captcha = Number(first(ctx.body.captcha));
    if (
      !Number.isInteger(captchaA) ||
      !Number.isInteger(captchaB) ||
      captchaA < 1 ||
      captchaB < 1 ||
      captchaA > 20 ||
      captchaB > 20 ||
      !Number.isInteger(captcha)
    ) {
      return fail('请完成人机验证');
    }
    if (captcha !== captchaA + captchaB) return fail('人机验证答案不正确');

    const ip = ctx.req.socket.remoteAddress || 'unknown';
    if (guestCooldown.size > 2000) {
      const cutoff = Date.now() - 10 * 60 * 1000;
      for (const [key, time] of guestCooldown) {
        if (time < cutoff) guestCooldown.delete(key);
      }
    }
    const last = guestCooldown.get(ip) || 0;
    if (Date.now() - last < 30000) {
      return fail('留言太频繁，请 30 秒后再试');
    }

    ctx.stores.messages.create({ email, content });
    guestCooldown.set(ip, Date.now());
    return redirect(ctx.res, '/guestbook?ok=1');
  });

  router.get(
    '/rss.xml',
    guarded('rss', (ctx) => {
      send(
        ctx.res,
        200,
        { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'no-store' },
        pages.rss(ctx)
      );
    })
  );
}

module.exports = { register };
