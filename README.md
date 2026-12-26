# OneClick-Website · 一键建站

![VibeCoding](https://img.shields.io/badge/built%20with-Vibe%20Coding-8b5cf6)
![Electron](https://img.shields.io/badge/Electron-45-47848f)
![Node](https://img.shields.io/badge/Node.js-%E2%89%A518-339933)
![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Windows-666)

> 一个完全不面向程序员的项目：填服务器 IP、root 密码，就能把自己的动态个人网站部署到 Ubuntu / Debian 云服务器，也能一键更新、一键卸载。

**本项目为 VibeCoding 项目**：需求、架构、界面与代码均在 AI 协作对话中逐步生成、验证与打磨，仓库保留完整可运行的成品。

## 这是什么

OneClick-Website 由两部分组成，彼此「枪弹分离」：

| 部分 | 说明 |
| --- | --- |
| **桌面端**（`desktop/`） | Electron 应用，负责 SSH 连接服务器、上传网站包、安装 Node、配置 systemd、健康检查，支持部署 / 更新 / 卸载 |
| **网站程序**（`site/`） | 零第三方依赖的 Node.js 动态网站 + 管理后台，打包成 `.tar.gz` 网站包分发 |

网站代码解压到服务器 `/opt/webby`，运行数据放在 `/var/lib/webby`，两者分离——重新部署或更新只替换程序，文章、图片、配置与管理员密码都不会丢。

## 功能特性

**桌面端**

- 三步傻瓜式操作：填服务器信息 → 选网站包 → 点「开始部署」
- 7 步部署流程实时可视化，终端日志按类型着色、自动滚动
- 自动安装 Node.js 22 LTS（已有 ≥18 则跳过）、创建运行用户、配置开机自启
- 端口留空自动探测（80 → 8080 → 8081），指定端口被占用直接报错而不是偷偷换端口
- 一键更新保留数据目录，自动识别网站包类型并拒绝第三方包的「一键更新」
- 一键卸载需 5 秒内二次确认，清理服务、目录与系统用户
- 支持自带内置网站包，也可选择第三方 `.tar.gz` 网站包

**网站**

- 13 个可开关功能页：主页、公告、文章、关于、动态、电台、书库、相册、友链、影视、文件、搜索、留言、RSS
- 4 套主题：纸间 paper / 墨白 ink / 夜航 midnight / 森野 forest，只覆盖 CSS 变量
- 后台：schema 驱动的通用 CRUD、图片 Canvas 压缩后上传、站点设置、主题外观、功能开关
- 维护模式、可自定义安全入口（如 `admin/nevergonnagiveyouup`）、全站备份导出与导入
- 邮箱脱敏 + 蜜罐 + IP 冷却的留言板，RSS 2.0 订阅，视频 Range 播放
- 全站文本转义、外链与媒体双白名单、上传 MIME + 魔数校验

## 下载

前往 [Releases](https://github.com/ColdTheWave/OneClick-Website/releases) 下载构建产物：

| 平台 | 文件 |
| --- | --- |
| macOS（Apple Silicon） | `OneClick-Website-1.0.1-arm64.dmg` |
| macOS（Intel） | `OneClick-Website-1.0.1.dmg` |
| Windows（x64） | `OneClick-Website-Setup-1.0.1.exe` |
| 网站包 | `site-package.tar.gz`（v1.0.1） |

> macOS 为 ad-hoc 签名，首次打开如被拦截请在「系统设置 → 隐私与安全性」中允许；Windows 未签名会触发 SmartScreen 提示。

## 快速开始

### 使用桌面端部署

1. 打开应用，保持顶部「一键部署」
2. 填写服务器 IP / 域名、SSH 端口（默认 22）、账号（默认 root）、密码
3. 确认使用内置网站包，或点「更换」选择第三方 `.tar.gz`
4. 可选填写网站标题、端口、后台管理员密码（留空自动生成）
5. 点「开始部署」，等待 7 个步骤完成，弹窗会给出网站地址、后台地址与管理员密码

首次部署约 1–3 分钟。网站默认跑在 80 端口，非 80 端口需要在云服务器安全组放行。

### 本地开发

```bash
# 网站（零依赖，Node >= 18）
cd site
PORT=8080 ADMIN_PASSWORD=test123456 node server.js
# 打开 http://127.0.0.1:8080 ，后台 /admin

# 桌面端
cd desktop
npm install
npm start
```

### 重新打包

```bash
cd desktop
npm run pack:site   # 只重新生成 resources/site-package.tar.gz
npm run dist:mac    # 生成 arm64 / x64 dmg
npm run dist:win    # 生成 Windows x64 NSIS 安装包
```

产物输出到 `desktop/release/`。国内网络可设置 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 加速。

## 目录结构

```
OneClick-Website/
├── desktop/                  # Electron 桌面应用
│   ├── main.js               # 主进程：窗口、IPC、任务互斥
│   ├── preload.js            # contextBridge 白名单 API
│   ├── renderer/             # 界面：表单、步骤、终端、结果卡片
│   ├── src/deployer.js       # SSH 部署 / 更新 / 卸载编排
│   ├── src/sitepackage.js    # 网站包解析与清单校验
│   ├── scripts/pack-site.js  # 把 site/ 打成官方网站包
│   └── resources/            # 内置网站包
├── site/                     # 零依赖 Node.js 个人网站
│   ├── server.js             # HTTP 入口：静态资源、路由、上下文
│   ├── src/                  # 配置、存储、路由、视图、备份、上传
│   ├── public/               # 前台/后台样式与 4 套主题
│   └── webby-site.json       # 网站包清单（id / 版本 / 入口 / 健康检查）
├── docs/                     # 说明文档、网站包开发文档
└── demo/                     # 全功能测试数据（备份 JSON）
```

## 文档

- [说明文档](docs/说明文档.md)：完整的使用说明、桌面端与网站的技术细节、安全设计
- [网站包开发文档](docs/网站包开发文档.md)：网站包格式、清单字段与第三方包开发要求

## 技术栈

Electron 45 · ssh2 1.17 · electron-builder 26 · 原生 Node.js（`http` / `fs` / `crypto`）· scrypt 密码哈希 · 无前端框架、无构建步骤

## 已知取舍

- 主机指纹不做校验，面向小白的便利性取舍；密码只存在于内存，不落盘、不写日志
- 未实现 CSRF token、登录失败限流、多管理员与审计日志
- 会话保存在内存，服务重启后需重新登录
- 公网高访问量场景建议自行叠加 Nginx + HTTPS + 限流

## 声明

本项目为 VibeCoding 实践产物，已完整跑通部署链路。部署到自己的服务器前，请先在后台「备份恢复」导出数据备份；因更新或部署造成的数据问题需自行承担。

## Buy Me a Coffee

如果这个项目对你有帮助，欢迎请我喝杯咖啡 ☕

<p align="center">
  <img src="./qr-code.jpg" alt="收款码" width="420">
</p>
