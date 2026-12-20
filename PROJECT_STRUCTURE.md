# 项目目录说明（PROJECT_STRUCTURE）

本仓库是金铲铲之战策略推荐项目，包含**两条并行开发线**：

| 开发线 | 目录 | 技术栈 | 说明 |
| --- | --- | --- | --- |
| 网页端（默认线） | `jcc-hezou/` | Vite + React + TypeScript | 接手网页端开发，直接在 `jcc-hezou/` 里提交 |
| AI Agent | `agent-server/` + `agent-client/` | Python + FastAPI / Node.js CLI | 后端与命令行客户端 |

> 约定：两条线目录互相独立，谁开发哪条线，改动就只落在对应目录里，互不干扰。

> 历史：网页端原本平铺在仓库根目录（早期叫 `demo/`）。为了让两条线互不干扰，
> 已整体迁入 `jcc-hezou/`，根目录只留公共配置和文档。

## 目录总览

```
jcc-agent/
├─ jcc-hezou/               网页端（默认开发线，改动都在这个目录里）
│  ├─ src/                  React 应用
│  │  ├─ components/        UI 组件（GroupFinder / LineupView / BoardGrid ...）
│  │  ├─ engine/            推荐引擎（recommend / power / phases / weights ...）
│  │  ├─ data/              构建好的前端数据集（comps / units / traits ...）
│  │  └─ lib/               前端工具函数
│  ├─ data/                 S19 原始数据集（json/csv/md，全项目共用的数据源）
│  ├─ raw/                  抓取的原始响应（datatft 等来源，体积较大）
│  ├─ scripts/ + tools/     数据抓取与数据集构建（Python / mjs）
│  └─ dist/                 构建产物（gitignore，由 CI 生成）
├─ agent-server/            AI Agent 后端（FastAPI，Python 3.12 + uv）
│  ├─ app/
│  │  ├─ api/               HTTP 路由（api/router + routes/，只做参数进 DTO 出）
│  │  ├─ services/          用例层：把 agents 和 db 粘成一次业务动作
│  │  ├─ agents/            ★ 业务核心（编排循环/工具/提示词/模型适配）
│  │  │  ├─ tools/          工具注册表 + 查询 S19 数据的工具
│  │  │  ├─ providers/      模型厂商适配（OpenAI 兼容协议）
│  │  │  ├─ prompts/        提示词 .md 文件
│  │  │  └─ base/state/runtime
│  │  ├─ db/                持久层（SQLAlchemy async + SQLite，models + repositories）
│  │  ├─ schemas/           对外契约（DTO）
│  │  ├─ core/              横切能力（errors / events / logging / llm 工厂）
│  │  └─ config.py + deps.py
│  └─ tests/                pytest（假 provider 驱动，不打真实模型）
├─ agent-client/            命令行客户端（Node.js，调 agent-server 的 HTTP 接口）
├─ .github/workflows/       CI：push main → 构建 jcc-hezou → 发布 GitHub Pages
└─ README.md / 本文档
```

各包内的具体职责写在对应 `__init__.py` 的文档字符串里（后端）和各目录的代码注释里。

## 开发约定

- **网页端**：改动集中在 `jcc-hezou/` 内。push 到 main 会触发
  `.github/workflows/deploy.yml`（`working-directory: jcc-hezou`），自动构建发布到
  https://dbaa-lct.github.io/jcc-agent/ 。本地开发：`cd jcc-hezou && npm install && npm run dev`，
  构建数据：`jcc-hezou/scripts/`，跑测试：`npm run test`（vitest）。
- **AI Agent**：改动集中在 `agent-server/` 与 `agent-client/`，以及根目录
  文档/`.gitignore`。`jcc-hezou/raw/`、`dist/`、`node_modules/` 均不会进仓库。
- **共享数据**：`jcc-hezou/data/s19_*.json` 是唯一数据源，
  网页端直接 import 构建后的 `src/data/`，agent-server 的工具层也读这份数据。
  改数据请走 `jcc-hezou/scripts/` 的构建脚本，不要手改散落的 json。

## 两条线的关系（现状与方向）

```
jcc-hezou（网页端）                 agent-server（AI Agent 后端）
  本地推荐引擎，纯前端计算    →        LLM + 工具调用：查真实 S19 数据再回答
        │                                    ↑
        │                              agent-client（CLI / 未来的聊天 UI）
        └──────── 共用 jcc-hezou/data 的 S19 数据集 ────────┘
```

远期方向：网页端逐步接入 agent-server 的对话/推荐接口（HTTP + SSE 流式），
本地推荐引擎与 agent 推荐互为对照。
