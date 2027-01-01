# Sunny Read · 桑葚阅读

一款使用 **Tauri 2 + Vue 3** 构建的跨平台桌面电子书阅读器，轻量、快速、注重阅读体验。

当前完成度、已修复问题、待办优先级与回归步骤见 [项目检查与优化清单](docs/quality-checklist.md)。

## ✨ 功能特性

### 📚 书架管理
- 支持单文件与文件夹批量导入书籍
- 按阅读状态筛选，网格、列表和卡片三种视图
- 书籍详情、封面展示

### 📖 阅读器
- 支持 **EPUB**、**AZW3**、**TXT**，**Markdown** 按纯文本显示
- 拟真纸张翻页动画
- 5 种阅读主题：明亮、深色、羊皮纸、护眼、墨水屏
- 8 种字体选择，字号（12–32px）与行高自由调节
- 目录导航、书内全文搜索
- 自动保存阅读进度，下次打开无缝续读

### 🔖 书签与笔记
- 一键添加书签（工具栏 / 面板 / 快捷键）
- 集中管理书签和已有笔记，笔记支持 Markdown、TXT 和 JSON 导出
- 阅读器内选区划线和新增笔记仍待接入

### 📊 阅读统计
- 阅读日历：直观查看每日阅读打卡情况
- 时长分布与阅读趋势图表

### 🌐 其他
- 界面支持简体中文和部分英文翻译
- 记住窗口大小与位置
- 本地 SQLite 存储，数据完全留在本机

## ⌨️ 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `←` / `→` | 上一页 / 下一页（滚动模式为上一章 / 下一章） |
| `Ctrl + T` | 打开 / 关闭目录 |
| `Ctrl + B` | 打开 / 关闭书签面板 |
| `Ctrl + F` | 打开书内搜索 |
| `Ctrl + Shift + F` | 在书架等非阅读页面搜索书名或作者 |
| `Ctrl + D` | 添加书签 |
| `Esc` | 关闭侧边面板 |

## 🛠️ 技术栈

- 前端使用 Vue 3、TypeScript、Vite、Pinia、Vue Router、Naive UI、Vue I18n 和 DOMPurify
- 后端使用 Rust、Tauri 2 和 SQLx（SQLite），插件包括 dialog、fs 和 window-state
- **解析器**：Rust 实现的 EPUB / AZW3 / TXT 原生解析（zip、quick-xml、chardetng 自动编码检测）

## 本地数据与阅读限制

书库保存在应用配置目录的 `sunny-read.db`。升级前建议退出应用，备份整个配置目录并另存原书。导出阅读设置只包含偏好。旧版升级若提示存在 `books_new` 或外键异常，请先保留数据库副本，检查旧数据后重试，避免手工删表。

导入通过文件选择器或拖放授权。重启后按书库登记路径读取原文件，移动原书可能影响续读。正常关窗会等待进度和计时写入，写入失败时可以重试或继续阅读。强制终止进程仍可能丢失最近一次尚未保存的变更。

默认资源上限见 [limits.rs](src-tauri/src/parsers/limits.rs)。超限时会停止当前导入或章节读取，部分大型图册或未分章长文可能需要拆分。

| 资源 | 上限 |
| --- | --- |
| 原文件与正文 | 单文件 256 MiB，TXT 文件、解码后 TXT 和 AZW3 正文各 64 MiB |
| EPUB | 30,000 个条目，声明解压总量 512 MiB，单条目 16 MiB |
| 章节 | 20,000 章，单章渲染 16 MiB，纯文本换行符或 HTML 的 `<` 最多 100,000 个 |
| 图片 | 支持 JPEG、PNG、GIF、WebP，单图 8 MiB，最长边 8,192 像素，最多 2,000 万像素 |
| 图片累计 | 单章 128 张、24 MiB、4,800 万像素，AZW3 图片记录合计 64 MiB |

## 🚀 快速开始

### 环境要求

- [Node.js](https://nodejs.org/) 推荐 22.13+ 的 22.x 或 24.x，以满足当前 ESLint 工具链的版本要求
- [Rust](https://www.rust-lang.org/tools/install) stable
- Windows：Microsoft Visual Studio C++ Build Tools 与 [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)（Win11 一般已内置）
- 其他平台依赖请参考 [Tauri 官方文档](https://v2.tauri.app/start/prerequisites/)

### 开发运行

```bash
# 安装依赖
npm install

# 启动开发模式（自动唤起桌面窗口）
npm run tauri dev
```

### 构建安装包

```bash
npm run tauri build
```

构建产物位于 `src-tauri/target/release/bundle/`，Windows 下同时生成 NSIS 安装包与 MSI 安装包。

### 仅构建前端 / 代码检查

```bash
npm run build   # 前端构建（vite build）
npm run typecheck # Vue 和 TypeScript 类型检查
npm test        # Vitest 回归测试
npm run lint    # ESLint 检查
cargo test --locked --manifest-path src-tauri/Cargo.toml  # 后端测试
```

## 📁 项目结构

```
├── src/                     # Vue 前端源码
│   ├── components/          # 组件（书架 / 阅读器 / 书签 / 笔记 / 统计等）
│   ├── composables/         # 组合式函数（快捷键、翻页、计时、主题等）
│   ├── db/                  # 书库命令调用与字段映射
│   ├── i18n/                # 国际化文案（zh-CN / en）
│   ├── layouts/             # 页面布局
│   ├── pages/               # 页面（书架 / 阅读 / 书签 / 笔记 / 统计 / 设置）
│   ├── stores/              # Pinia 状态管理
│   ├── styles/              # 全局样式与阅读主题
│   ├── types/               # TypeScript 类型定义
│   └── utils/               # 工具函数
├── src-tauri/               # Rust 后端
│   └── src/
│       ├── commands/        # Tauri 命令（解析书籍、章节、搜索、封面）
│       ├── db/              # SQLite 迁移、事务和参数化查询
│       ├── parsers/         # EPUB / AZW3 / TXT 解析器
│       └── models/          # 数据模型
└── tauri.conf.json          # Tauri 应用配置
```

## 📄 许可证

本项目基于 [MIT License](LICENSE) 开源发布。
