'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.weba': 'audio/webm',
};

function send(res, status, headers, body) {
  res.writeHead(status, headers);
  res.end(body);
}

function sendHtml(res, html, status = 200, headers = {}) {
  send(res, status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers }, html);
}

function sendText(res, text, status = 200) {
  send(res, status, { 'Content-Type': 'text/plain; charset=utf-8' }, text);
}

function sendJson(res, data, status = 200) {
  send(res, status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, JSON.stringify(data));
}

function redirect(res, location, headers = {}) {
  send(res, 302, { Location: location, 'Cache-Control': 'no-store', ...headers }, '');
}

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      cookies[key] = part.slice(index + 1).trim();
    }
  }
  return cookies;
}

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('请求内容过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseForm(raw) {
  const params = new URLSearchParams(raw);
  const fields = {};
  for (const [key, value] of params) {
    if (key in fields) fields[key] = [].concat(fields[key], value);
    else fields[key] = value;
  }
  return fields;
}

function serveStaticFile(res, rootDir, relativePath, { cache = 'public, max-age=3600' } = {}) {
  const root = path.resolve(rootDir);
  const target = path.resolve(root, relativePath);
  if (target !== root && !target.startsWith(root + path.sep)) {
    return sendText(res, '403 Forbidden', 403);
  }
  fs.readFile(target, (err, data) => {
    if (err) return sendText(res, '404 Not Found', 404);
    const type = MIME_TYPES[path.extname(target).toLowerCase()] || 'application/octet-stream';
    send(res, 200, { 'Content-Type': type, 'Cache-Control': cache }, data);
  });
}

module.exports = {
  send,
  sendHtml,
  sendText,
  sendJson,
  redirect,
  parseCookies,
  readBody,
  parseForm,
  serveStaticFile,
};
