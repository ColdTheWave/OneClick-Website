'use strict';

/**
 * 5 套主题。每套主题对应 public/themes/<id>.css，只覆盖 CSS 变量。
 * colors 用于后台主题选择卡的色块预览：[背景, 强调色, 文字色]
 */
const THEMES = [
  {
    id: 'paper',
    name: '纸间',
    description: '米白纸感与暖棕点缀，衬线标题，适合长文阅读',
    colors: ['#f6f1e8', '#a9502b', '#221e18'],
  },
  {
    id: 'ink',
    name: '墨白',
    description: '纯白留白、黑白灰，无衬线排版，干净克制',
    colors: ['#ffffff', '#111111', '#6f6f6f'],
  },
  {
    id: 'midnight',
    name: '夜航',
    description: '深色背景配暖金强调色，夜里读写更舒服',
    colors: ['#14161a', '#d8a657', '#ece7dd'],
  },
  {
    id: 'forest',
    name: '森野',
    description: '米色纸张配墨绿，安静自然，适合随笔与照片',
    colors: ['#f1f0e4', '#3f6b4a', '#1f2a1c'],
  },
];

function getTheme(id) {
  return THEMES.find((theme) => theme.id === id) || THEMES[0];
}

module.exports = { THEMES, getTheme };
