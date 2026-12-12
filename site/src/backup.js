'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { saveConfig } = require('./config');
const { DEFAULT_FEATURES } = require('./features');
const { getTheme } = require('./themes');
const { UPLOAD_NAME_PATTERN } = require('./uploads');

const COLLECTIONS = [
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
];
const MAX_MEDIA_BYTES = 150 * 1024 * 1024;
const MEDIA_URL_PATTERN = /^\/(uploads|downloads|media)\/([a-f0-9-]+\.[a-z0-9]+)$/i;

function createBackup(config, stores, { uploadsDir, filesDir, mediaDir }) {
  const collections = {};
  for (const name of COLLECTIONS) collections[name] = stores[name].list();

  const media = {};
  let totalBytes = 0;
  for (const [dir, prefix] of [
    [uploadsDir, '/uploads/'],
    [filesDir, '/downloads/'],
    [mediaDir, '/media/'],
  ]) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!UPLOAD_NAME_PATTERN.test(name)) continue;
      const buffer = fs.readFileSync(path.join(dir, name));
      totalBytes += buffer.length;
      if (totalBytes > MAX_MEDIA_BYTES) {
        throw new Error('全站媒体文件超过 150MB，请先在后台删除部分图片、音频、视频或文件后再导出');
      }
      media[`${prefix}${name}`] = buffer.toString('base64');
    }
  }

  return {
    format: 'webby-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    site: config.site,
    collections,
    media,
  };
}

function restoreBackup(payload, ctx) {
  if (!payload || typeof payload !== 'object' || payload.format !== 'webby-backup') {
    throw new Error('不是有效的网站备份文件');
  }
  if (!payload.collections || typeof payload.collections !== 'object') {
    throw new Error('备份文件缺少内容数据');
  }

  const current = ctx.config.site;
  const incoming = payload.site && typeof payload.site === 'object' ? payload.site : {};

  const features = { ...DEFAULT_FEATURES };
  for (const key of Object.keys(DEFAULT_FEATURES)) {
    if (typeof incoming.features?.[key] === 'boolean') features[key] = incoming.features[key];
  }

  const nextSite = {
    ...current,
    title: String(incoming.title || current.title).slice(0, 100),
    subtitle: String(incoming.subtitle || '').slice(0, 200),
    about: String(incoming.about || ''),
    footer: String(incoming.footer || '').slice(0, 300),
    theme: getTheme(incoming.theme).id,
    features,
    maintenance: {
      enabled: Boolean(incoming.maintenance && incoming.maintenance.enabled),
      message: String((incoming.maintenance && incoming.maintenance.message) || '').slice(0, 300),
    },
  };

  const mediaTargets = [];
  let mediaBytes = 0;
  const media = payload.media && typeof payload.media === 'object' ? payload.media : {};
  for (const [url, base64] of Object.entries(media)) {
    const match = MEDIA_URL_PATTERN.exec(url);
    if (!match) continue;
    const buffer = Buffer.from(String(base64 || ''), 'base64');
    mediaBytes += buffer.length;
    if (mediaBytes > MAX_MEDIA_BYTES) throw new Error('备份中的媒体文件总大小超出限制');
    mediaTargets.push({
      dir: match[1] === 'uploads' ? ctx.uploadsDir : match[1] === 'media' ? ctx.mediaDir : ctx.filesDir,
      name: match[2],
      buffer,
    });
  }

  // 内容数据
  for (const name of COLLECTIONS) {
    const items = payload.collections[name];
    if (!Array.isArray(items)) continue;
    ctx.stores[name].replace(items.slice(0, 100000));
  }

  // 先清理旧媒体，再写入备份中的媒体
  for (const dir of [ctx.uploadsDir, ctx.filesDir, ctx.mediaDir]) {
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (UPLOAD_NAME_PATTERN.test(name)) {
        try {
          fs.unlinkSync(path.join(dir, name));
        } catch {
          /* 忽略单个文件删除失败 */
        }
      }
    }
  }
  for (const target of mediaTargets) {
    fs.mkdirSync(target.dir, { recursive: true });
    fs.writeFileSync(path.join(target.dir, target.name), target.buffer);
  }

  ctx.config.site = nextSite;
  saveConfig(ctx.config);

  return { media: mediaTargets.length };
}

module.exports = { COLLECTIONS, createBackup, restoreBackup };
