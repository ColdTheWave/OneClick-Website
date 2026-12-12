'use strict';

/**
 * 网站功能清单：后台「功能开关」页据此渲染，导航、后台标签与路由守卫也据此判断。
 */
const FEATURES = [
  { id: 'home', label: '主页', path: '/', description: '站点介绍与最新文章，作为落地页' },
  { id: 'posts', label: '文章', path: '/posts', description: '文章列表、详情与管理' },
  { id: 'about', label: '关于', path: '/about', description: '介绍你自己' },
  { id: 'moments', label: '动态', path: '/moments', description: '像朋友圈一样记录碎片生活' },
  { id: 'radio', label: '电台', path: '/radio', description: '上传音频，做成个人电台' },
  { id: 'books', label: '书库', path: '/books', description: '记录读过的书和读书笔记' },
  { id: 'gallery', label: '相册', path: '/gallery', description: '放照片，自动排成网格' },
  { id: 'links', label: '友链', path: '/links', description: '收藏朋友和喜欢的网站' },
  { id: 'movies', label: '影视', path: '/movies', description: '记录看过的电影和剧集' },
  { id: 'files', label: '文件', path: '/files', description: '上传文档、压缩包等供访客下载' },
  { id: 'search', label: '搜索', path: '/search', description: '站内搜索文章与内容' },
  { id: 'guestbook', label: '留言', path: '/guestbook', description: '让访客留下几句话' },
  { id: 'rss', label: 'RSS 订阅', path: '/rss.xml', description: '提供文章订阅源' },
];

const DEFAULT_FEATURES = {
  home: true,
  posts: true,
  about: true,
  moments: false,
  radio: false,
  books: false,
  gallery: false,
  links: false,
  movies: false,
  files: false,
  search: false,
  guestbook: false,
  rss: false,
};

/** 主页关闭时，按这个顺序找第一个开启的页面作为落地页 */
const FALLBACK_ORDER = ['posts', 'about', 'moments', 'radio', 'books', 'gallery', 'links', 'movies', 'files', 'guestbook', 'search'];

function featureEnabled(config, id) {
  const features = (config && config.site && config.site.features) || {};
  return Boolean(features[id]);
}

function navItems(config) {
  const items = [];
  for (const feature of FEATURES) {
    if (feature.id === 'rss') continue;
    if (featureEnabled(config, feature.id)) {
      items.push({ id: feature.id, label: feature.label, path: feature.path });
    }
  }
  return items;
}

function fallbackPath(config) {
  for (const id of FALLBACK_ORDER) {
    if (!featureEnabled(config, id)) continue;
    const feature = FEATURES.find((item) => item.id === id);
    if (feature) return feature.path;
  }
  return null;
}

module.exports = { FEATURES, DEFAULT_FEATURES, featureEnabled, navItems, fallbackPath };
