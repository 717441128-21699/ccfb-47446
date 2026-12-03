// Node 测试用 ESM loader：
// 1) 为无扩展名的相对导入补 .ts/.tsx/.js
// 2) 把 tsconfig 的 "@/*" 路径别名映射到 src/*
// 仅用于 node --experimental-strip-types 跑单元测试，Metro 打包不受影响
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve as pathResolve } from 'node:path';

const exts = ['.ts', '.tsx', '.js', '.json'];

function tryExtensions(basePath) {
  for (const ext of exts) {
    if (existsSync(basePath + ext)) return basePath + ext;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  // @/ 别名 -> <项目根>/src/
  if (specifier.startsWith('@/')) {
    const projectRoot = pathResolve(dirname(fileURLToPath(import.meta.url)), '..');
    const basePath = pathResolve(projectRoot, 'src', specifier.slice(2));
    const withExt = tryExtensions(basePath) ?? basePath;
    return nextResolve(pathToFileURL(withExt).href, context);
  }

  if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    !/\.[a-zA-Z0-9]+$/.test(specifier)
  ) {
    const basePath = fileURLToPath(new URL(specifier, context.parentURL));
    const withExt = tryExtensions(basePath);
    if (withExt) {
      return nextResolve(pathToFileURL(withExt).href, context);
    }
  }
  return nextResolve(specifier, context);
}
