# 金铲铲 CLI Agent

这是一个用于学习项目开发的命令行问答 Agent。建议在 VS Code 直接打开本目录；开发教程、当前进度和继续教学的约定见 [项目开发教程与交接](项目开发教程与交接.md)。

```text
agent/
├── agent-client/   Node.js CLI：输入问题，调用后端，展示回答
├── agent-server/   Python + FastAPI：接收请求并处理聊天业务
└── 项目开发教程与交接.md
```

目前 CLI 到 FastAPI 后端的单轮问答链路已连接 DeepSeek，并已通过 provider 调用验证。请求格式为 `{"question": "..."}`，响应格式为 `{"message": "..."}`。当前仍需继续完善模型错误处理、日志内容和自动化测试。

## 启动

准备 Node.js 20 或以上、Python 3.12 或以上与 uv。打开终端，进入 `agent-server`，运行：

```powershell
uv sync
uv run uvicorn app.main:app --reload --port 7832
```

从旧目录迁移后，原虚拟环境不应直接搬用；在新的 `agent-server` 目录运行 `uv sync` 会准备该目录下的环境。

打开 http://127.0.0.1:7832/docs 查看接口文档，或访问 http://127.0.0.1:7832/api/health 检查服务。另开终端进入 `agent-client`，运行：

```powershell
npm start
```

输入问题后可看到后端的回复。客户端目前将端口写在 `src/api.js`；如果更换后端端口，需要同步修改客户端地址。

## 配置

在 `agent-server/.env` 本地配置 `API_KEY`、`BASE_URL`、`MODEL_ID`、`AUTH_SECRET`。其中 `AUTH_SECRET` 是当前配置类的必填项，并非 DeepSeek 要求。不要提交或公开密钥。实际服务地址和模型名以 [DeepSeek 文档](https://api-docs.deepseek.com/)为准。运行后端时应在 `agent-server` 目录，以便当前配置找到 `.env`。

换电脑或继续开发前，请先阅读 [项目开发教程与交接](项目开发教程与交接.md)。
