import { readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir) {
  if (!existsSync(dir)) return [];
  const files = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else if (name.endsWith('.js')) files.push(full);
  }
  return files;
}

const files = ['src', 'scripts', 'tests'].flatMap((dir) => walk(path.join(root, dir)));
let failed = 0;

for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed += 1;
    console.error(`✗ ${path.relative(root, file)}`);
    console.error(result.stderr.trim());
  }
}

if (failed > 0) {
  console.error(`\n${failed} 个文件存在语法错误`);
  process.exit(1);
}

console.log(`语法检查通过：${files.length} 个文件`);
