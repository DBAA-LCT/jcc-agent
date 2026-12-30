import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages 部署在 /<仓库名>/ 子路径下，使用相对路径引用产物
  base: './',
  plugins: [react()],
  // vitest：忽略 .workbuddy 下的临时克隆/备份，避免同一套测试被重复收集
  test: {
    exclude: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/.workbuddy/**'],
  },
})
