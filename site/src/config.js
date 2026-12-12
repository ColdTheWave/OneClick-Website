'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { DEFAULT_FEATURES } = require('./features');
const { getTheme } = require('./themes');

const CONFIG_PATH = process.env.WEBAPP_CONFIG || path.join(__dirname, '..', 'config.json');

const DEFAULT_SITE = {
  title: '我的个人网站',
  subtitle: '记录想法、作品与日常',
  about:
    '你好，我是网站的主人。\n\n' +
    '这里可以写一段自我介绍：你是谁、在做什么、喜欢什么。\n\n' +
    '## 联系方式\n\n' +
    '- 邮箱：hello@example.com',
  footer: '',
  theme: 'paper',
  features: { ...DEFAULT_FEATURES },
  maintenance: { enabled: false, message: '' },
};

const ENTRY_PATTERN = /^admin(\/[A-Za-z0-9_-]{1,40}){0,3}$/;

function isValidEntry(value) {
  return ENTRY_PATTERN.test(String(value || ''));
}

function normalizeEntry(value) {
  const raw = String(value || 'admin')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  return ENTRY_PATTERN.test(raw) ? raw : 'admin';
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hash] = parts;
  const expected = Buffer.from(hash, 'hex');
  const actual = crypto.scryptSync(String(password), salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function generatePassword(length = 12) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[crypto.randomInt(alphabet.length)];
  return out;
}

function defaultConfig(password) {
  return {
    port: Number(process.env.PORT) || 8080,
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    admin: { username: 'admin', passwordHash: hashPassword(password), entry: 'admin' },
    site: {
      ...DEFAULT_SITE,
      features: { ...DEFAULT_FEATURES },
      maintenance: { ...DEFAULT_SITE.maintenance },
    },
  };
}

function normalize(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const sourceSite = source.site || {};
  const features = { ...DEFAULT_FEATURES };
  for (const key of Object.keys(DEFAULT_FEATURES)) {
    if (typeof sourceSite.features?.[key] === 'boolean') features[key] = sourceSite.features[key];
  }
  const maintenance = sourceSite.maintenance || {};

  return {
    port: Number(source.port) || Number(process.env.PORT) || 8080,
    sessionSecret: source.sessionSecret || crypto.randomBytes(32).toString('hex'),
    admin: {
      username: (source.admin && source.admin.username) || 'admin',
      passwordHash: (source.admin && source.admin.passwordHash) || '',
      entry: normalizeEntry(source.admin && source.admin.entry),
    },
    site: {
      ...DEFAULT_SITE,
      ...sourceSite,
      theme: getTheme(sourceSite.theme).id,
      features,
      maintenance: {
        enabled: Boolean(maintenance.enabled),
        message: String(maintenance.message || '').slice(0, 300),
      },
    },
  };
}

function saveConfig(config) {
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  const tmp = `${CONFIG_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, CONFIG_PATH);
  try {
    fs.chmodSync(CONFIG_PATH, 0o600);
  } catch {
    /* 某些文件系统不支持 chmod，忽略 */
  }
}

function loadConfig() {
  if (!fs.existsSync(CONFIG_PATH)) {
    const password = process.env.ADMIN_PASSWORD || generatePassword();
    const config = defaultConfig(password);
    saveConfig(config);
    return { config, initialPassword: password };
  }

  const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const config = normalize(raw);
  let initialPassword = null;

  if (!config.admin.passwordHash) {
    initialPassword = process.env.ADMIN_PASSWORD || generatePassword();
    config.admin.passwordHash = hashPassword(initialPassword);
    saveConfig(config);
  }

  return { config, initialPassword };
}

module.exports = {
  CONFIG_PATH,
  DEFAULT_SITE,
  loadConfig,
  saveConfig,
  hashPassword,
  verifyPassword,
  generatePassword,
  isValidEntry,
  normalizeEntry,
};
