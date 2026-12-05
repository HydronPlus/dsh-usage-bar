// 把 ContextMeter 装进 DSH desktop profile：
// 1. 备份原 package.json 到 resource/backups/
// 2. dependencies 增加 link 依赖（指向本仓库根目录）
// 3. dsh.profile.bundles 追加包名
//
// 用法（在仓库根执行）：
//   node scripts/install-profile.mjs
//   CONTEXT_METER_PROFILE_DIR=C:/Users/xxx/.dsh/profiles/desktop node scripts/install-profile.mjs
//
// 只有 DSH 的 profile 路径无法用相对路径表示，所以走环境变量 + 默认值。
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')

const PROFILE = process.env.CONTEXT_METER_PROFILE_DIR || path.join(os.homedir(), '.dsh', 'profiles', 'desktop')
const pkgPath = path.join(PROFILE, 'package.json')

const NAME = '@local/context-meter'
const LINK = 'link:' + ROOT.split('\\').join('/')
const BACKUP_DIR = path.join(ROOT, 'resource', 'backups')

if (!fs.existsSync(pkgPath)) {
  console.error('找不到 profile：', pkgPath)
  console.error('用 CONTEXT_METER_PROFILE_DIR 环境变量指定实际的 profile 目录。')
  process.exit(1)
}

const raw = fs.readFileSync(pkgPath)
if (raw[0] === 0xef && raw[1] === 0xbb) throw new Error('profile package.json 带 BOM，拒绝修改')

const pkg = JSON.parse(raw.toString('utf8'))
pkg.dependencies = pkg.dependencies || {}
pkg.dsh = pkg.dsh || {}
pkg.dsh.profile = pkg.dsh.profile || {}
const bundles = Array.isArray(pkg.dsh.profile.bundles) ? pkg.dsh.profile.bundles : []

fs.mkdirSync(BACKUP_DIR, { recursive: true })
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
const backupPath = path.join(BACKUP_DIR, `package.json.desktop-profile-${stamp}.bak`)
fs.writeFileSync(backupPath, raw)
console.log('backup ->', backupPath)

pkg.dependencies[NAME] = LINK
if (!bundles.includes(NAME)) bundles.push(NAME)
pkg.dsh.profile.bundles = bundles

fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8')
console.log('profile:', pkgPath)
console.log('link:', LINK)
console.log('deps:', Object.keys(pkg.dependencies).length, '| bundles:', bundles.length)
console.log('added:', NAME)
