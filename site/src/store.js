'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

/**
 * 通用集合存储：一个 JSON 文件 + 内存缓存，写入先写临时文件再原子替换。
 * 文章、动态、相册、电台、书库、友链、影视、留言都基于它。
 */
class Collection {
  constructor(dataDir, name) {
    this.name = name;
    this.dataDir = dataDir;
    this.file = path.join(dataDir, `${name}.json`);
    this.items = this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  persist() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.items, null, 2));
    fs.renameSync(tmp, this.file);
  }

  list() {
    return this.items
      .map((item, index) => ({ item, index }))
      .sort((a, b) => {
        const byTime = String(b.item.createdAt).localeCompare(String(a.item.createdAt));
        return byTime !== 0 ? byTime : b.index - a.index;
      })
      .map(({ item }) => item);
  }

  count() {
    return this.items.length;
  }

  get(id) {
    return this.items.find((item) => item.id === id) || null;
  }

  create(fields) {
    const now = new Date().toISOString();
    const item = { id: crypto.randomUUID(), ...fields, createdAt: now, updatedAt: now };
    this.items.push(item);
    this.persist();
    return item;
  }

  update(id, fields) {
    const item = this.get(id);
    if (!item) return null;
    Object.assign(item, fields, { updatedAt: new Date().toISOString() });
    this.persist();
    return item;
  }

  remove(id) {
    const item = this.get(id);
    if (!item) return null;
    this.items = this.items.filter((entry) => entry.id !== id);
    this.persist();
    return item;
  }

  replace(items) {
    this.items = Array.isArray(items) ? items : [];
    this.persist();
  }
}

module.exports = { Collection };
