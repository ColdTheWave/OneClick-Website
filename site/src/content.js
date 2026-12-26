'use strict';

/**
 * 后台内容类型定义。表单、列表、增删改都由这份 schema 驱动，
 * 以后加新的内容类型只需要在这里加一项。
 */
const CONTENT_TYPES = {
  posts: {
    label: '文章',
    singular: '文章',
    preview: (item) => `/posts/${encodeURIComponent(item.id)}`,
    fields: [
      { name: 'title', label: '标题', type: 'text', required: true, placeholder: '文章标题' },
      {
        name: 'body',
        label: '正文',
        type: 'textarea',
        rows: 10,
        hint: '空行分段，## 小标题，- 列表，**加粗**，反引号包住行内代码，三个反引号包裹多行代码块，[文字](链接)',
      },
    ],
  },
  announcements: {
    label: '公告',
    singular: '公告',
    preview: (item) => `/announcements/${encodeURIComponent(item.id)}`,
    fields: [
      { name: 'title', label: '标题', type: 'text', required: true, placeholder: '例如：网站恢复更新' },
      { name: 'body', label: '内容', type: 'textarea', rows: 6, placeholder: '像写文章一样写下公告内容' },
    ],
  },
  moments: {
    label: '动态',
    singular: '动态',
    preview: () => '/moments',
    fields: [
      { name: 'text', label: '内容', type: 'textarea', rows: 4, required: true, placeholder: '此刻的想法…' },
      { name: 'images', label: '配图', type: 'images', hint: '可一次选多张，会上传到服务器并自动压缩' },
    ],
  },
  gallery: {
    label: '相册',
    singular: '照片',
    preview: () => '/gallery',
    fields: [
      { name: 'image', label: '图片', type: 'image', required: true, hint: '建议单张照片，超过 1600px 会自动压缩' },
      { name: 'caption', label: '说明', type: 'text', placeholder: '拍于某个下午' },
    ],
  },
  radio: {
    label: '电台',
    singular: '音频',
    preview: () => '/radio',
    fields: [
      { name: 'title', label: '标题', type: 'text', required: true, placeholder: '第 1 期：……' },
      {
        name: 'audio',
        label: '音频文件',
        type: 'audio',
        required: true,
        hint: '支持 MP3 / M4A / AAC / OGG / WAV，25MB 以内',
      },
      { name: 'description', label: '介绍', type: 'textarea', rows: 3 },
    ],
  },
  books: {
    label: '书库',
    singular: '书',
    preview: () => '/books',
    fields: [
      { name: 'title', label: '书名', type: 'text', required: true },
      { name: 'author', label: '作者', type: 'text' },
      { name: 'note', label: '读书笔记', type: 'textarea', rows: 5, hint: '支持和文章一样的简单排版' },
      {
        name: 'file',
        label: '电子书文件',
        type: 'file',
        hint: '支持 EPUB / MOBI / AZW3 / PDF / TXT，40MB 以内',
      },
      { name: 'link', label: '链接', type: 'url', placeholder: 'https://…' },
    ],
  },
  links: {
    label: '友链',
    singular: '友链',
    preview: () => '/links',
    fields: [
      { name: 'name', label: '网站名称', type: 'text', required: true },
      { name: 'url', label: '网址', type: 'url', required: true, placeholder: 'https://example.com' },
      { name: 'description', label: '简介', type: 'text' },
    ],
  },
  movies: {
    label: '影视',
    singular: '影视',
    preview: () => '/movies',
    fields: [
      { name: 'title', label: '片名', type: 'text', required: true },
      { name: 'year', label: '年份', type: 'number', placeholder: '2026' },
      { name: 'kind', label: '类型', type: 'select', options: ['电影', '剧集', '纪录片', '动画', '其他'] },
      { name: 'rating', label: '评分', type: 'number', step: '0.1', placeholder: '8.5' },
      { name: 'note', label: '短评', type: 'textarea', rows: 4 },
      {
        name: 'video',
        label: '视频文件',
        type: 'video',
        hint: '支持 MP4 / M4V / WebM / MOV / OGV，80MB 以内，上传后可在网站直接播放',
      },
      { name: 'link', label: '链接', type: 'url', placeholder: 'https://…' },
    ],
  },
  files: {
    label: '文件',
    singular: '文件',
    preview: () => '/files',
    fields: [
      { name: 'name', label: '显示名称', type: 'text', required: true, placeholder: '例如：我的简历.pdf' },
      {
        name: 'file',
        label: '文件',
        type: 'file',
        required: true,
        hint: '支持 PDF、压缩包、Office 文档、文本与音视频，40MB 以内',
      },
      { name: 'description', label: '说明', type: 'text', placeholder: '简单介绍这个文件' },
    ],
  },
  messages: {
    label: '留言',
    singular: '留言',
    readonly: true,
    fields: [
      { name: 'email', label: '邮箱', type: 'text' },
      { name: 'content', label: '内容', type: 'textarea' },
    ],
  },
};

function getType(key) {
  return CONTENT_TYPES[key] || null;
}

module.exports = { CONTENT_TYPES, getType };
