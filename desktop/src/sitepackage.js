'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const MANIFEST_FILE = 'webby-site.json';
const FORMAT = 'webby-site';
const FORMAT_VERSION = 1;
const MAX_ARCHIVE_BYTES = 150 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 400 * 1024 * 1024;
const MAX_ENTRIES = 5000;

function fail(message) {
  throw new Error(message);
}

function parseOctal(buffer) {
  const text = buffer.toString('ascii').replace(/\0.*$/, '').trim();
  if (!text) return 0;
  const value = parseInt(text, 8);
  return Number.isFinite(value) ? value : 0;
}

function cleanName(name) {
  return name.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/');
}

function readEntryName(header, longName, paxPath) {
  let name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
  const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
  if (prefix) name = `${prefix}/${name}`;
  if (paxPath) name = paxPath;
  else if (longName) name = longName;
  return cleanName(name);
}

function parsePaxPath(data) {
  const text = data.toString('utf8');
  for (const line of text.split('\n')) {
    const match = /^\d+ path=([\s\S]+)$/.exec(line);
    if (match) return match[1];
  }
  return '';
}

function readEntries(buffer) {
  const entries = [];
  let offset = 0;
  let longName = '';
  let paxPath = '';

  while (offset + 512 <= buffer.length) {
    const header = buffer.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    if (header[124] & 0x80) fail('网站包使用了不支持的 tar 大文件格式');

    const size = parseOctal(header.subarray(124, 136));
    const type = String.fromCharCode(header[156] || 48);
    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if (dataEnd > buffer.length) fail('网站包已损坏：tar 数据截断');

    if (type === 'L') {
      longName = buffer.subarray(dataStart, dataEnd).toString('utf8').replace(/\0.*$/, '');
    } else if (type === 'x') {
      paxPath = parsePaxPath(buffer.subarray(dataStart, dataEnd)) || paxPath;
    } else if (type !== 'g') {
      const name = readEntryName(header, longName, paxPath);
      if (name) {
        entries.push({
          name,
          type,
          size,
          dataStart,
        });
      }
      longName = '';
      paxPath = '';
    }

    offset = dataStart + Math.ceil(size / 512) * 512;
  }

  return entries;
}

function validateEntryPath(name) {
  if (!name) fail('网站包包含空文件名');
  if (name.startsWith('/')) fail(`网站包包含绝对路径：${name}`);
  if (/^[A-Za-z]:/.test(name)) fail(`网站包包含 Windows 绝对路径：${name}`);
  const parts = name.split('/');
  if (parts.includes('..')) fail(`网站包包含非法路径：${name}`);
  return name;
}

function parseManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') fail('网站包缺少 webby-site.json 或格式不正确');
  if (manifest.format !== FORMAT) fail(`webby-site.json 的 format 必须是 "${FORMAT}"`);
  if (Number(manifest.formatVersion) !== FORMAT_VERSION) {
    fail(`webby-site.json 的 formatVersion 必须是 ${FORMAT_VERSION}`);
  }
  if (!/^[a-z0-9][a-z0-9-]{1,31}$/.test(String(manifest.id || ''))) {
    fail('网站包 id 需为 2–32 位小写字母、数字或短横线，且以字母或数字开头');
  }
  const name = String(manifest.name || '').trim();
  if (!name || name.length > 40) fail('网站包 name 必填，且不超过 40 个字');
  const version = String(manifest.version || '').trim();
  if (!/^\d+\.\d+\.\d+/.test(version)) fail('网站包 version 必须是 1.0.0 形式');
  const entry = String(manifest.entry || '').trim();
  if (!/^(?:[A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+\.js$/.test(entry)) {
    fail('网站包 entry 必须是 .js 文件的相对路径，例如 server.js');
  }
  if (entry.split('/').includes('..')) fail('网站包 entry 不能包含 ..');
  const healthPath = String(manifest.healthPath || '/healthz').trim();
  if (!/^\/[A-Za-z0-9/_-]{0,80}$/.test(healthPath)) fail('网站包 healthPath 必须是以 / 开头的路径');
  const adminPath = String(manifest.adminPath || '/admin').trim();
  if (!/^\/[A-Za-z0-9/_-]{0,80}$/.test(adminPath)) fail('网站包 adminPath 必须是以 / 开头的路径');

  return {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    id: manifest.id,
    name,
    version,
    entry,
    healthPath,
    adminPath,
    description: String(manifest.description || '').slice(0, 200),
    author: String(manifest.author || '').slice(0, 40),
    homepage: String(manifest.homepage || '').slice(0, 200),
    minNode: Number(manifest.minNode) || 18,
  };
}

function readArchive(filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    fail(`找不到网站包文件：${filePath}`);
  }
  if (!stat.isFile()) fail('选择的网站包不是文件');
  if (stat.size > MAX_ARCHIVE_BYTES) fail('网站包超过 150MB，无法部署');

  const raw = fs.readFileSync(filePath);
  let buffer;
  try {
    buffer = zlib.gunzipSync(raw, { maxOutputLength: MAX_UNPACKED_BYTES });
  } catch (error) {
    if (/maxOutputLength/i.test(String(error && error.message))) {
      fail('网站包解压后超过 400MB，无法部署');
    }
    fail('网站包不是有效的 .tar.gz 压缩包');
  }

  const entries = readEntries(buffer);
  if (!entries.length) fail('网站包是空的');
  if (entries.length > MAX_ENTRIES) fail(`网站包文件数超过 ${MAX_ENTRIES} 个`);

  let unpacked = 0;
  const files = new Set();
  for (const entry of entries) {
    validateEntryPath(entry.name);
    if (entry.type === '1' || entry.type === '2') fail(`网站包不能包含符号链接或硬链接：${entry.name}`);
    if (!['0', '5', ''].includes(entry.type)) fail(`网站包包含不支持的文件类型：${entry.name}`);
    if (entry.type === '0' || entry.type === '') {
      unpacked += entry.size;
      const normalized = entry.name.replace(/\/$/, '');
      if (files.has(normalized)) fail(`网站包包含重复文件：${normalized}`);
      files.add(normalized);
    }
  }
  if (unpacked > MAX_UNPACKED_BYTES) fail('网站包解压后超过 400MB，无法部署');

  const manifestEntry = entries.find(
    (entry) => entry.name === MANIFEST_FILE && (entry.type === '0' || entry.type === '')
  );
  if (!manifestEntry) {
    fail('网站包根目录必须包含 webby-site.json，请参考《网站包开发文档》');
  }

  let manifestRaw;
  try {
    manifestRaw = JSON.parse(
      buffer.subarray(manifestEntry.dataStart, manifestEntry.dataStart + manifestEntry.size).toString('utf8')
    );
  } catch {
    fail('webby-site.json 不是有效的 JSON');
  }
  const manifest = parseManifest(manifestRaw);

  if (!files.has(manifest.entry)) fail(`网站包缺少入口文件：${manifest.entry}`);

  return {
    path: path.resolve(filePath),
    manifest,
    fileCount: files.size,
    bytes: stat.size,
  };
}

function officialPackagePath() {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'site-package.tar.gz') : null,
    path.join(__dirname, '..', 'resources', 'site-package.tar.gz'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  fail('内置官方网站包缺失，请重新安装应用或运行 npm run pack:site');
}

function inspectOfficial() {
  return readArchive(officialPackagePath());
}

function displayName(manifest) {
  return manifest.id === 'webby-official' ? '内置网站包' : manifest.name;
}

function resolvePackage(customPath) {
  const target = String(customPath || '').trim();
  return target ? readArchive(target) : inspectOfficial();
}

module.exports = {
  FORMAT,
  FORMAT_VERSION,
  MANIFEST_FILE,
  readArchive,
  inspectOfficial,
  displayName,
  officialPackagePath,
  resolvePackage,
};
