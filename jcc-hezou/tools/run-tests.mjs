// Vitest 启动器：在 Windows 上把项目路径规范化为大写盘符后再交给 vitest。
//
// 背景：若 cwd 或入口脚本路径的盘符是小写（如 d:\code\jcc-hezou），vitest 会把自身模块
// 按 file:///d:/... 与 file:///D:/... 加载成两份，测试在首个 describe() 处直接抛
// TypeError: Cannot read properties of undefined (reading 'config')。
// 两个地方都必须是大写盘符：启动 cwd 和 vitest CLI 路径本身；只改 vite.config 的 root 无效。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rawRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// realpathSync.native 返回磁盘上的规范写法（Windows 下盘符为大写）
const root = process.platform === 'win32' ? fs.realpathSync.native(rawRoot) : rawRoot
const vitestCli = `${root.replace(/\\/g, '/')}/node_modules/vitest/vitest.mjs`
const args = [vitestCli, 'run', ...process.argv.slice(2)]

const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' })
process.exit(result.status ?? 1)
