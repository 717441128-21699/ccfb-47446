/**
 * 生产构建预览服务器（带 wa-sqlite 所需的跨源隔离头）
 * 用法：node scripts/serve-dist.mjs [端口]
 * 部署到 nginx/托管平台时同样需要配置这两个响应头：
 *   Cross-Origin-Embedder-Policy: credentialless
 *   Cross-Origin-Opener-Policy: same-origin
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const port = Number(process.argv[2]) || 8097;
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

createServer(async (req, res) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  try {
    let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (urlPath === '/') urlPath = '/index.html';
    const filePath = normalize(join(root, urlPath));
    if (!filePath.startsWith(root)) {
      res.writeHead(403); return res.end('forbidden');
    }
    const s = await stat(filePath).catch(() => null);
    if (!s?.isFile()) {
      // SPA 回退
      const html = await readFile(join(root, 'index.html'));
      res.writeHead(200, { 'Content-Type': mime['.html'] });
      return res.end(html);
    }
    const data = await readFile(filePath);
    res.writeHead(200, { 'Content-Type': mime[extname(filePath)] ?? 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    res.writeHead(500);
    res.end(String(e));
  }
}).listen(port, () => console.log(`生产预览（含跨源隔离头）: http://localhost:${port}`));
