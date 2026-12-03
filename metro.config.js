// Metro 配置：
// 1) 让 expo-sqlite 的 wa-sqlite.wasm 能作为资源打包（浏览器预览必需）
// 2) 开发服务器对所有响应（含根 HTML 文档）注入 COOP/COEP 头，
//    启用跨源隔离，供 wa-sqlite 的 Worker 使用 SharedArrayBuffer。
//
// 背景：Expo Router 的 manifest/HTML 中间件被 prepend 到
// enhanceMiddleware 之前，根路径 "/" 的文档不会经过用户中间件，
// 因此除了 enhanceMiddleware（覆盖 bundle/静态资源）之外，
// 再在 http.createServer 的 request 事件上统一补头（覆盖根 HTML）。
const { getDefaultConfig } = require('expo/metro-config');
const http = require('node:http');

const COEP = 'credentialless';
const COOP = 'same-origin';

const config = getDefaultConfig(__dirname);

config.resolver.assetExts = [...new Set([...config.resolver.assetExts, 'wasm'])];

const defaultEnhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const next = defaultEnhanceMiddleware
    ? defaultEnhanceMiddleware(middleware, server)
    : middleware;
  return (req, res, nextHandler) => {
    res.setHeader('Cross-Origin-Embedder-Policy', COEP);
    res.setHeader('Cross-Origin-Opener-Policy', COOP);
    return next(req, res, nextHandler);
  };
};

const originalCreateServer = http.createServer;
http.createServer = function patchedCreateServer(...args) {
  const server = originalCreateServer.apply(this, args);
  server.on('request', (req, res) => {
    res.setHeader('Cross-Origin-Embedder-Policy', COEP);
    res.setHeader('Cross-Origin-Opener-Policy', COOP);
  });
  return server;
};

module.exports = config;
