# 项目目录说明

```text
jcc-agent/
├── jcc-hezou/          网页端：独立打开此目录开发
├── agent/              CLI Agent：独立打开此目录开发
│   ├── agent-client/   Node.js 客户端
│   ├── agent-server/   Python FastAPI 后端
│   ├── README.md       Agent 启动与使用
│   └── 项目开发教程与交接.md
├── .github/            仓库级 GitHub Actions，部署网页端
└── README.md           两条开发线的入口
```

网页端和 Agent 各自开发。网页端使用的数据和构建脚本位于 `jcc-hezou/`，Agent 目前尚未接入这些数据。未来是否共享数据由实际需求决定。
