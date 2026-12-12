'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const { loadConfig, normalizeEntry } = require('./src/config');
const { Collection } = require('./src/store');
const { createRouter } = require('./src/router');
const {
  sendHtml,
  sendText,
  parseCookies,
  readBody,
  parseForm,
  serveStaticFile,
} = require('./src/http');
const { UPLOAD_NAME_PATTERN, DOCUMENT_TYPES, VIDEO_TYPES } = require('./src/uploads');
const auth = require('./src/auth');
const pages = require('./src/views/pages');

const { config, initialPassword } = loadConfig();
const dataDir = process.env.WEBAPP_DATA || path.join(__dirname, 'data');
const uploadsDir = path.join(dataDir, 'uploads');
const filesDir = path.join(dataDir, 'files');
const mediaDir = path.join(dataDir, 'media');

const stores = {};
for (const name of [
  'posts',
  'announcements',
  'moments',
  'gallery',
  'radio',
  'books',
  'links',
  'movies',
  'messages',
  'files',
]) {
  stores[name] = new Collection(dataDir, name);
}

const router = createRouter();
require('./src/routes-site').register(router);
require('./src/routes-admin').register(router);

const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 220 * 1024 * 1024;

function serveDownload(res, dir, name) {
  const extension = path.extname(name).slice(1).toLowerCase();
  const type = DOCUMENT_TYPES[extension] || 'application/octet-stream';
  fs.readFile(path.join(dir, name), (error, data) => {
    if (error) return sendText(res, '404 Not Found', 404);
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Disposition': `attachment; filename="${name}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=3600',
    });
    res.end(data);
  });
}

/** 视频播放：支持 Range 请求，浏览器可拖动进度条 */
function serveMedia(req, res, dir, name) {
  const extension = path.extname(name).slice(1).toLowerCase();
  const type = VIDEO_TYPES[extension] || 'application/octet-stream';
  const filePath = path.join(dir, name);

  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) return sendText(res, '404 Not Found', 404);

    const baseHeaders = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=3600',
    };

    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(range));
      if (match) {
        const total = stats.size;
        let start = match[1] ? Number(match[1]) : 0;
        let end = match[2] ? Number(match[2]) : total - 1;
        if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
          res.writeHead(416, { 'Content-Range': `bytes */${total}` });
          return res.end();
        }
        end = Math.min(end, total - 1);
        res.writeHead(206, {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': end - start + 1,
        });
        return fs.createReadStream(filePath, { start, end }).pipe(res);
      }
    }

    res.writeHead(200, { ...baseHeaders, 'Content-Length': stats.size });
    return fs.createReadStream(filePath).pipe(res);
  });
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);

  const token = parseCookies(req.headers.cookie || '')[auth.COOKIE_NAME] || '';
  const session = auth.getSession(token);
  const adminBase = `/${normalizeEntry(config.admin.entry)}`;

  const baseCtx = {
    config,
    stores,
    uploadsDir,
    filesDir,
    mediaDir,
    req,
    res,
    url,
    query: url.searchParams,
    session,
    token,
    adminBase,
  };

  // 自定义安全入口生效后，除新入口外的所有 /admin 路径一律 404
  const underAdminBase = pathname === adminBase || pathname.startsWith(`${adminBase}/`);
  if (
    adminBase !== '/admin' &&
    !underAdminBase &&
    (pathname === '/admin' || pathname.startsWith('/admin/'))
  ) {
    return sendHtml(res, pages.notFound(baseCtx), 404);
  }

  // 静态资源始终可访问（维护页也需要样式）
  if (req.method === 'GET' && pathname.startsWith('/assets/')) {
    return serveStaticFile(res, PUBLIC_DIR, pathname.slice('/assets/'.length));
  }

  // 维护模式：已登录管理员和后台路径不受影响，其它访客看到维护页
  const isAdminPath = pathname === adminBase || pathname.startsWith(`${adminBase}/`);
  const isHealth = pathname === '/healthz';
  if (!isAdminPath && !isHealth && !session && config.site.maintenance && config.site.maintenance.enabled) {
    res.setHeader('Retry-After', '3600');
    return sendHtml(res, pages.maintenance(baseCtx), 503);
  }

  if (req.method === 'GET' && pathname.startsWith('/uploads/')) {
    const name = pathname.slice('/uploads/'.length);
    if (!UPLOAD_NAME_PATTERN.test(name)) return sendText(res, '404 Not Found', 404);
    return serveStaticFile(res, uploadsDir, name, { cache: 'public, max-age=31536000, immutable' });
  }

  if (req.method === 'GET' && pathname.startsWith('/downloads/')) {
    const name = pathname.slice('/downloads/'.length);
    if (!UPLOAD_NAME_PATTERN.test(name)) return sendText(res, '404 Not Found', 404);
    return serveDownload(res, filesDir, name);
  }

  if (req.method === 'GET' && pathname.startsWith('/media/')) {
    const name = pathname.slice('/media/'.length);
    if (!UPLOAD_NAME_PATTERN.test(name)) return sendText(res, '404 Not Found', 404);
    return serveMedia(req, res, mediaDir, name);
  }

  // 把自定义入口重写回内部 /admin 路由
  let routedPath = pathname;
  if (adminBase !== '/admin') {
    if (pathname === adminBase) routedPath = '/admin';
    else if (pathname.startsWith(`${adminBase}/`)) routedPath = `/admin${pathname.slice(adminBase.length)}`;
  }

  const match = router.match(req.method, routedPath);
  if (!match) {
    return sendHtml(res, pages.notFound(baseCtx), 404);
  }

  let body = {};
  if (req.method === 'POST') {
    const raw = await readBody(req, MAX_BODY_BYTES);
    const contentType = String(req.headers['content-type'] || '');
    if (contentType.includes('application/json')) {
      try {
        body = raw.trim() ? JSON.parse(raw) : {};
      } catch {
        return sendHtml(res, '<!doctype html><meta charset="utf-8"><h1>400 备份文件不是合法的 JSON</h1>', 400);
      }
    } else {
      body = parseForm(raw);
    }
  }

  await match.handler({ ...baseCtx, params: match.params, body });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    console.error('[server error]', err);
    if (!res.headersSent) {
      sendHtml(res, '<!doctype html><meta charset="utf-8"><h1>500 服务器内部错误</h1>', 500);
    }
  });
});

server.listen(config.port, '0.0.0.0', () => {
  const entry = normalizeEntry(config.admin.entry);
  console.log(`网站已启动：http://0.0.0.0:${config.port}`);
  console.log(`管理后台：  http://0.0.0.0:${config.port}/${entry}`);
  if (initialPassword) {
    console.log(`首次启动已生成管理员账号：${config.admin.username} / ${initialPassword}（请登录后台后修改）`);
  }
});
