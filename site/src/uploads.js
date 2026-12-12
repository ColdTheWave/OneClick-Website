'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const IMAGE_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const AUDIO_TYPES = {
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/ogg': '.ogg',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/webm': '.weba',
};

const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const AUDIO_MAX_BYTES = 25 * 1024 * 1024;
const FILE_MAX_BYTES = 40 * 1024 * 1024;

/** 「文件」功能允许的扩展名与下载时的 Content-Type */
const DOCUMENT_TYPES = {
  pdf: 'application/pdf',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  json: 'application/json; charset=utf-8',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  epub: 'application/epub+zip',
  mobi: 'application/x-mobipocket-ebook',
  azw: 'application/vnd.amazon.ebook',
  azw3: 'application/vnd.amazon.ebook',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
};

/** 「影视」功能允许的视频格式与大小 */
const VIDEO_TYPES = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogv: 'video/ogg',
};

const VIDEO_MAX_BYTES = 80 * 1024 * 1024;

function decodeDataUrl(value) {
  const match = /^data:([\w/+.-]+);base64,(.+)$/s.exec(String(value || ''));
  if (!match) return null;
  try {
    return { mime: match[1].toLowerCase(), buffer: Buffer.from(match[2], 'base64') };
  } catch {
    return null;
  }
}

function isImageBuffer(buffer, mime) {
  if (!buffer || buffer.length < 12) return false;
  if (mime === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8;
  if (mime === 'image/png') {
    return buffer.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (mime === 'image/gif') return buffer.slice(0, 4).toString('latin1') === 'GIF8';
  if (mime === 'image/webp') {
    return buffer.slice(0, 4).toString('latin1') === 'RIFF' && buffer.slice(8, 12).toString('latin1') === 'WEBP';
  }
  return false;
}

function isAudioBuffer(buffer, mime) {
  if (!buffer || buffer.length < 12) return false;
  const head = buffer.slice(0, 4).toString('latin1');
  if (mime === 'audio/mpeg') {
    return head.startsWith('ID3') || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
  }
  if (mime === 'audio/mp4' || mime === 'audio/x-m4a') return buffer.slice(4, 8).toString('latin1') === 'ftyp';
  if (mime === 'audio/ogg') return head === 'OggS';
  if (mime === 'audio/wav' || mime === 'audio/x-wav') {
    return head === 'RIFF' && buffer.slice(8, 12).toString('latin1') === 'WAVE';
  }
  if (mime === 'audio/aac') return buffer[0] === 0xff && (buffer[1] & 0xf0) === 0xf0;
  if (mime === 'audio/webm') return buffer.slice(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  return false;
}

/**
 * 把前端传来的 base64 dataURL 落盘，返回可直接访问的 /uploads/xxx 路径。
 */
function saveUpload({ dataUrl, uploadsDir, kind = 'image' }) {
  const isAudio = kind === 'audio';
  const parsed = decodeDataUrl(dataUrl);
  if (!parsed) throw new Error('文件读取失败，请重新选择');

  const maxBytes = isAudio ? AUDIO_MAX_BYTES : IMAGE_MAX_BYTES;
  if (parsed.buffer.length > maxBytes) {
    throw new Error(`文件太大，请控制在 ${Math.round(maxBytes / 1024 / 1024)}MB 以内`);
  }

  const extension = isAudio ? AUDIO_TYPES[parsed.mime] : IMAGE_TYPES[parsed.mime];
  if (!extension) {
    throw new Error(isAudio ? '只支持 MP3 / M4A / AAC / OGG / WAV 音频' : '只支持 JPG / PNG / WebP / GIF 图片');
  }

  const valid = isAudio ? isAudioBuffer(parsed.buffer, parsed.mime) : isImageBuffer(parsed.buffer, parsed.mime);
  if (!valid) throw new Error('文件内容与格式不符，请重新选择');

  fs.mkdirSync(uploadsDir, { recursive: true });
  const filename = `${crypto.randomUUID()}${extension}`;
  fs.writeFileSync(path.join(uploadsDir, filename), parsed.buffer);
  return `/uploads/${filename}`;
}

function removeUpload(url, uploadsDir) {
  const match = /^\/uploads\/([a-f0-9-]+\.[a-z0-9]+)$/i.exec(String(url || ''));
  if (!match) return;
  try {
    fs.unlinkSync(path.join(uploadsDir, match[1]));
  } catch {
    /* 文件可能已被删除，忽略 */
  }
}

/**
 * 「文件」功能：允许上传常见文档 / 压缩包，返回 /downloads/xxx 路径。
 * 扩展名从原文件名取，避免依赖浏览器给的 MIME。
 */
function saveDocument({ dataUrl, filename, filesDir }) {
  const parsed = decodeDataUrl(dataUrl);
  if (!parsed) throw new Error('文件读取失败，请重新选择');
  if (parsed.buffer.length > FILE_MAX_BYTES) {
    throw new Error(`文件太大，请控制在 ${Math.round(FILE_MAX_BYTES / 1024 / 1024)}MB 以内`);
  }

  const extension = String(filename || '')
    .split('.')
    .pop()
    .toLowerCase();
  if (!extension || !DOCUMENT_TYPES[extension] || extension.length > 6) {
    throw new Error('暂不支持这种文件类型，请上传 PDF、压缩包、Office 文档、文本或音视频');
  }

  fs.mkdirSync(filesDir, { recursive: true });
  const storedName = `${crypto.randomUUID()}.${extension}`;
  fs.writeFileSync(path.join(filesDir, storedName), parsed.buffer);
  return { url: `/downloads/${storedName}`, size: parsed.buffer.length, filename: String(filename || '') };
}

function removeDocument(url, filesDir) {
  const match = /^\/downloads\/([a-f0-9-]+\.[a-z0-9]+)$/i.exec(String(url || ''));
  if (!match) return;
  try {
    fs.unlinkSync(path.join(filesDir, match[1]));
  } catch {
    /* 文件可能已被删除，忽略 */
  }
}

/**
 * 「影视」功能：视频单独存放在 data/media，走 /media/ 路由并支持 Range 播放。
 */
function saveVideo({ dataUrl, filename, mediaDir }) {
  const parsed = decodeDataUrl(dataUrl);
  if (!parsed) throw new Error('视频读取失败，请重新选择');
  if (parsed.buffer.length > VIDEO_MAX_BYTES) {
    throw new Error(`视频太大，请控制在 ${Math.round(VIDEO_MAX_BYTES / 1024 / 1024)}MB 以内`);
  }

  const extension = String(filename || '')
    .split('.')
    .pop()
    .toLowerCase();
  if (!extension || !VIDEO_TYPES[extension]) {
    throw new Error('只支持 MP4 / M4V / WebM / MOV / OGV 视频');
  }

  fs.mkdirSync(mediaDir, { recursive: true });
  const storedName = `${crypto.randomUUID()}.${extension}`;
  fs.writeFileSync(path.join(mediaDir, storedName), parsed.buffer);
  return {
    url: `/media/${storedName}`,
    size: parsed.buffer.length,
    filename: String(filename || ''),
  };
}

function removeVideo(url, mediaDir) {
  const match = /^\/media\/([a-f0-9-]+\.[a-z0-9]+)$/i.exec(String(url || ''));
  if (!match) return;
  try {
    fs.unlinkSync(path.join(mediaDir, match[1]));
  } catch {
    /* 文件可能已被删除，忽略 */
  }
}

const UPLOAD_NAME_PATTERN = /^[a-f0-9-]+\.[a-z0-9]{2,5}$/i;

module.exports = {
  IMAGE_MAX_BYTES,
  AUDIO_MAX_BYTES,
  FILE_MAX_BYTES,
  VIDEO_MAX_BYTES,
  DOCUMENT_TYPES,
  VIDEO_TYPES,
  saveUpload,
  removeUpload,
  saveDocument,
  removeDocument,
  saveVideo,
  removeVideo,
  UPLOAD_NAME_PATTERN,
};
