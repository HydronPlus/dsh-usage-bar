#!/usr/bin/env node
// 版本日志工具：生成 Version-logs/<分区>/<版本名称>/<A|B|R>-vX.Y.Z.md，或校验版本一致性，或打印可复制的日志正文。
// 版本日志按工作区分区，与私有仓库 HydronPlus/Version-logs 的目录结构一致：
//   C:\Agents Workspace\Version-logs\Dev\Dsh-Plugin-Create\Projects\dsh-usage-bar\
// 用法：
//   node scripts/version.mjs new A 0.2.3    （A/B/R 是参数简称；目录用全称）
//   node scripts/version.mjs log A 0.2.3    （不写文件，直接打印填好版本号的日志正文）
//   node scripts/version.mjs check
// 只读写 Version-logs 分区目录与读取 package.json，不执行 git、不发布。

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSIONS_ROOT = process.env.DSH_VERSION_LOGS_ROOT || 'C:/Agents Workspace/Version-logs';
/** 版本日志在私有仓库里的分区目录（跨项目共享，默认在 C:/Agents Workspace/Version-logs 下）。 */
const PROJECT_SUBDIR =
  process.env.CM_VERSIONS_SUBDIR || join('Dev', 'Dsh-Plugin-Create', 'Projects', 'dsh-usage-bar');
const VERSIONS_DIR = join(VERSIONS_ROOT, PROJECT_SUBDIR);
const PACKAGE_FILE = join(ROOT, 'package.json');
const KINDS = ['A', 'B', 'R'];
const KIND_LABEL = {
  A: 'Alpha Release',
  B: 'Beta Release',
  R: 'Official Release',
};
const KIND_RANK = { A: 1, B: 2, R: 3 };
const VERSION_RE = /^\d+\.\d+\.\d+$/;
const FILE_RE = /^(A|B|R)-v\d+\.\d+\.\d+\.md$/;

function fail(message) {
  console.error(`[version] ${message}`);
  process.exit(1);
}

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseVersion(value) {
  if (!VERSION_RE.test(value)) return null;
  return value.split('.').map(Number);
}

function compareVersion(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function listVersions() {
  const out = [];
  for (const kind of KINDS) {
    const dir = join(VERSIONS_DIR, KIND_LABEL[kind]);
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir)) {
      if (!FILE_RE.test(name)) continue;
      const version = name.slice(kind.length + 2, -3);
      const parts = parseVersion(version);
      if (!parts) continue;
      const path = join(dir, name);
      let mtime = 0;
      try {
        mtime = statSync(path).mtimeMs;
      } catch {
        mtime = 0;
      }
      out.push({ kind, version, parts, name, path, mtime });
    }
  }
  return out;
}

function latest(entries, exclude = null) {
  const pool = entries.filter((e) => !exclude || e.name !== exclude);
  pool.sort(
    (a, b) =>
      compareVersion(a.parts, b.parts) ||
      a.mtime - b.mtime ||
      KIND_RANK[a.kind] - KIND_RANK[b.kind],
  );
  return pool.length > 0 ? pool[pool.length - 1] : null;
}

function label(entry) {
  return `${entry.kind}-v${entry.version}`;
}

function previousLabel(current) {
  const prev = latest(listVersions(), current.name);
  return prev ? label(prev) : '无（启用规范前的历史见版本历史 VersionHistory.md）';
}

function templatePath() {
  const local = join(VERSIONS_DIR, '_template.md');
  if (existsSync(local)) return local;
  const legacy = join(VERSIONS_ROOT, '_template.md');
  if (existsSync(legacy)) return legacy;
  fail('找不到 _template.md');
}

function renderTemplate(kind, version) {
  const tpl = templatePath();
  const previous = previousLabel({ kind, version, name: `${kind}-v${version}.md` });
  const versionLabel = `${kind}-v${version}`;
  const nameLabel = `${KIND_LABEL[kind]}-${versionLabel}`;
  const tag = kind === 'A' ? '—（Alpha Release 版本留空）' : `v${version}`;
  const release = kind === 'A' ? '—（Alpha Release 版本留空）' : '待发布';
  return readFileSync(tpl, 'utf8')
    .replaceAll('# dsh-usage-bar: <A|B|R>-vX.Y.Z', `# dsh-usage-bar: ${versionLabel}`)
    .replaceAll('<版本名称>-<A|B|R>-vX.Y.Z', nameLabel)
    .replaceAll('- 版本名称：<Alpha Release | Beta Release | Official Release>', `- 版本名称：${KIND_LABEL[kind]}`)
    .replaceAll('- 版本号：<A|B|R>-vX.Y.Z', `- 版本号：${versionLabel}`)
    .replaceAll('- 上一版：<上一版>（或「无」）', `- 上一版：${previous}`)
    .replaceAll('- 日期：YYYY-MM-DD', `- 日期：${today()}`)
    .replaceAll('- commit：`<hash>`（未提交写「待提交」）', '- commit：待提交')
    .replaceAll('- tag：`vX.Y.Z`（Alpha Release 版本留空）', `- tag：${tag}`)
    .replaceAll('- Release：<链接>（Alpha Release 版本留空）', `- Release：${release}`);
}

function commandNew(args) {
  const [kind, version] = args;
  if (!KINDS.includes(kind)) fail(`类型必须是 A / B / R，收到：${kind || '空'}`);
  if (!parseVersion(version || '')) fail(`版本号必须是 X.Y.Z（不带前缀），收到：${version || '空'}`);
  const dir = join(VERSIONS_DIR, KIND_LABEL[kind]);
  const file = join(dir, `${kind}-v${version}.md`);
  if (existsSync(file)) fail(`已存在：${file}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, renderTemplate(kind, version), 'utf8');
  console.log(`[version] 已生成 ${file}`);
  console.log('[version] 下一步：填写「相较上一版的修改」，同步 package.json 的 version，再按发布流程打 tag。');
}

/** 不写文件，直接打印填好版本号的日志正文，方便复制到 Version-logs 仓库。 */
function commandLog(args) {
  const [kind, version] = args;
  if (!KINDS.includes(kind)) fail(`类型必须是 A / B / R，收到：${kind || '空'}`);
  if (!parseVersion(version || '')) fail(`版本号必须是 X.Y.Z（不带前缀），收到：${version || '空'}`);
  console.log(renderTemplate(kind, version));
}

function commandCheck() {
  const problems = [];
  if (!existsSync(PACKAGE_FILE)) fail('找不到 package.json');
  const pkg = JSON.parse(readFileSync(PACKAGE_FILE, 'utf8'));
  const pkgVersion = String(pkg.version || '');
  if (!parseVersion(pkgVersion)) problems.push(`package.json 的 version 不是纯 X.Y.Z：${pkgVersion}`);

  const entries = listVersions();
  if (entries.length === 0) problems.push('Versions/ 下没有任何版本日志');
  const newest = latest(entries);
  if (newest && pkgVersion !== newest.version) {
    problems.push(`package.json 版本 ${pkgVersion} 与最新日志 ${label(newest)} 不一致`);
  }

  const index = existsSync(join(VERSIONS_DIR, 'README.md'))
    ? readFileSync(join(VERSIONS_DIR, 'README.md'), 'utf8')
    : '';
  // 索引里可能有多段 A 折叠范围（如 0.1.x 与 0.2.x~0.3.x），逐段展开后合并覆盖集合
  const alphaRanges = [...index.matchAll(/A-v(\d+\.\d+\.\d+)\s*[~～-]\s*A-v(\d+\.\d+\.\d+)/g)];
  const covered = new Set();
  for (const alphaRange of alphaRanges) {
    const start = parseVersion(alphaRange[1]);
    const end = parseVersion(alphaRange[2]);
    if (!start || !end) continue;
    for (const entry of entries) {
      if (
        entry.kind === 'A' &&
        compareVersion(entry.parts, start) >= 0 &&
        compareVersion(entry.parts, end) <= 0
      ) {
        covered.add(entry.name);
      }
    }
  }
  for (const entry of entries) {
    if (!index.includes(entry.name) && !covered.has(entry.name)) {
      problems.push(`Versions/README.md 索引缺少 ${entry.name}`);
    }
  }

  if (problems.length > 0) {
    for (const problem of problems) console.error(`[version] ${problem}`);
    process.exit(1);
  }
  console.log(`[version] OK：package.json=${pkgVersion}，最新日志=${label(newest)}，索引完整。`);
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'new') commandNew(rest);
else if (command === 'log') commandLog(rest);
else if (command === 'check') commandCheck();
else fail('用法：node scripts/version.mjs new <A|B|R> <X.Y.Z> | log <A|B|R> <X.Y.Z> | check');
