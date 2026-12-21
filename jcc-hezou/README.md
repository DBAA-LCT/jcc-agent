# 金铲铲网页端

这是使用 Vite、React 和 TypeScript 构建的阵容推荐网页。可以在 VS Code 直接打开本目录开发。

需要 Node.js 20 或以上。在本目录运行：

```bash
npm install
npm run dev
```

其他命令：`npm run test` 运行测试，`npm run build` 构建到 `dist/`，`npm run data` 构建数据。数据源和脚本见 `data/`、`scripts/`、`tools/`。

网页通过仓库根目录的 GitHub Actions 发布到 [GitHub Pages](https://dbaa-lct.github.io/jcc-agent/)。CLI Agent 是独立开发线，见仓库根目录的 `agent/`。
