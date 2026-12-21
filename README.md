# 金铲铲项目

这是一个个人学习项目，包含两条独立开发线。请在 VS Code 中打开要开发的对应目录：

| 开发线 | 打开目录 | 内容与入口 |
| --- | --- | --- |
| 网页端 | `jcc-hezou/` | React + TypeScript 阵容推荐；见 [网页端说明](jcc-hezou/README.md) |
| CLI Agent | `agent/` | Node.js 命令行客户端和 Python FastAPI 后端；见 [Agent 使用说明](agent/README.md) |

网页部署由根目录 `.github/workflows/deploy.yml` 构建 `jcc-hezou/` 并发布到 [GitHub Pages](https://dbaa-lct.github.io/jcc-agent/)。Agent 的开发教程只适用于 Agent，见 [Agent 教程与交接](agent/项目开发教程与交接.md)。目录说明见 [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md)。

项目代码使用 [MIT License](LICENSE)；游戏名称、图标、数值等素材的版权属于各自权利人。
