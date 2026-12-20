# 金铲铲 Agent (jcc-agent)

金铲铲之战的策略推荐 agent，个人学习练手项目。仓库里同时放着三条线：一个已经做完的网页端（jcc-hezou）、以及正在搭的 CLI + 后端分离版本。

> 状态：`jcc-hezou/` 可用；`agent-server/` 搭好分层骨架；`agent-client/` 只有入口占位。
>
> 项目分工与目录职责详见 [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md)。

## 目录结构

```
jcc-agent/
├─ jcc-hezou/      网页端：Vite + React + TypeScript 单页应用
│                  （S19 合奏十七 · 本局合奏池阵容推荐，已发布到 GitHub Pages）
├─ agent-client/   Node.js 命令行客户端，通过 HTTP 调用后端
├─ agent-server/   Python + FastAPI 后端服务（AI Agent）
└─ .github/        GitHub Actions：push 到 main 时构建并发布 jcc-hezou 到 Pages
```

## 环境要求

| 工具 | 版本 | 用途 |
| --- | --- | --- |
| Node.js | ≥ 20 | `jcc-hezou/` 与 `agent-client/` |
| Python | 3.12 | `agent-server/` |
| [uv](https://docs.astral.sh/uv/) | ≥ 0.12 | `agent-server/` 的依赖与环境管理 |

## 快速开始

### 后端（agent-server）

```bash
cd agent-server
uv sync                      # 首次：按 uv.lock 还原依赖并创建 .venv
uv run uvicorn app.main:app --reload
```

服务默认监听 `http://127.0.0.1:8000`。

- 接口文档（Swagger UI）：http://127.0.0.1:8000/docs
- OpenAPI 描述（JSON）：http://127.0.0.1:8000/openapi.json
- 健康检查：`GET /api/health` → `{"status": "ok"}`

### 命令行客户端（agent-client）

```bash
cd agent-client
npm install
npm start
```

### 网页端（jcc-hezou）

```bash
cd jcc-hezou
npm install
npm run dev        # 本地开发
npm run test       # vitest
npm run build      # 产物到 jcc-hezou/dist
```

在线地址：https://dbaa-lct.github.io/jcc-agent/

## 从零重建 agent-server

记录当初的搭建步骤，方便换机器或回滚重来：

```bash
# 1) 应用式布局（不要用 --package / --app，那两者都会生成 src 布局 + [build-system]）
uv init --no-package --python 3.12 --description "金铲铲 agent 后端服务" --vcs none agent-server
cd agent-server

# 2) 建包目录，让 uvicorn 能以 app.main 解析到模块
mkdir app
touch app/__init__.py

# 3) 装框架；[standard] 是 extras，里面才带 uvicorn
uv add "fastapi[standard]"
```

`app/main.py` 的最小可跑版本：

```python
from fastapi import FastAPI

app = FastAPI(title="JCC Agent API")


@app.get("/api/health")
def health():
    return {"status": "ok"}
```

## 说明

- `uv.lock` 需要提交，它锁定精确版本和哈希；`.venv/`、`__pycache__/`、`node_modules/` 已在 `.gitignore` 中。
- `agent-server/pyproject.toml` 里带了清华 PyPI 镜像源（来自本机 uv 配置），如果影响他人安装可自行调整。
- 数据抓取与数据集构建脚本在 `jcc-hezou/scripts/` 和 `jcc-hezou/tools/`。
- MIT 授权只覆盖本仓库的代码。游戏名称、英雄/装备图标、数值与文案等素材的版权属于 Riot Games / Tencent，不在授权范围内，商用前请自行确认。

## License

本项目以 [MIT License](LICENSE) 开源。
