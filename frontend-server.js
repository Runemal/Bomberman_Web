import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBrotliCompress, createGzip } from 'node:zlib';
import { pipeline } from 'node:stream';

const PORT = Number(process.env.FRONTEND_PORT || 3000);
const API_HOST = process.env.API_HOST || '127.0.0.1';
const API_PORT = Number(process.env.API_PORT || 3001);
const DIST_DIR = resolve(fileURLToPath(new URL('./dist', import.meta.url)));

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

export function contentTypeFor(filePath) {
  return CONTENT_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
}

export function cacheControlFor(pathname) {
  return pathname.startsWith('/assets/')
    ? 'public, max-age=31536000, immutable'
    : 'no-cache';
}

export function resolveStaticPath(pathname, distDir = DIST_DIR) {
  const decoded = decodeURIComponent(pathname).replace(/\\/g, '/');
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const target = resolve(distDir, relative);
  if (target !== distDir && !target.startsWith(`${distDir}${sep}`)) return null;
  return target;
}

function setSecurityHeaders(response) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('X-Frame-Options', 'DENY');
}

function proxyApi(request, response) {
  const headers = { ...request.headers };
  // Browser requests are same-origin with this frontend. Do not forward their
  // public Origin as if they were direct cross-origin calls to the API port.
  delete headers.origin;
  headers.host = `${API_HOST}:${API_PORT}`;
  const proxy = http.request({
    hostname: API_HOST,
    port: API_PORT,
    path: request.url,
    method: request.method,
    headers,
  }, upstream => {
    response.writeHead(upstream.statusCode || 502, upstream.headers);
    upstream.pipe(response);
  });
  proxy.on('error', () => {
    if (!response.headersSent) response.writeHead(502, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: 'API недоступен' }));
  });
  request.pipe(proxy);
}

function serveStatic(request, response) {
  const url = new URL(request.url, 'http://localhost');
  let filePath = resolveStaticPath(url.pathname);
  if (!filePath) {
    response.writeHead(400);
    response.end('Bad request');
    return;
  }

  let stat;
  try {
    stat = statSync(filePath);
    if (!stat.isFile()) throw new Error('not a file');
  } catch {
    filePath = resolve(DIST_DIR, 'index.html');
    try {
      stat = statSync(filePath);
    } catch {
      response.writeHead(404);
      response.end('Not found');
      return;
    }
  }

  setSecurityHeaders(response);
  response.setHeader('Content-Type', contentTypeFor(filePath));
  response.setHeader('Cache-Control', cacheControlFor(url.pathname));
  response.setHeader('ETag', `W/"${stat.size}-${Math.floor(stat.mtimeMs)}"`);

  if (request.headers['if-none-match'] === response.getHeader('ETag')) {
    response.writeHead(304);
    response.end();
    return;
  }

  const accepts = request.headers['accept-encoding'] || '';
  const compressible = /^(text\/|application\/(javascript|json)|image\/svg)/
    .test(contentTypeFor(filePath));
  const source = createReadStream(filePath);
  let transform = null;
  if (compressible && accepts.includes('br')) {
    response.setHeader('Content-Encoding', 'br');
    transform = createBrotliCompress();
  } else if (compressible && accepts.includes('gzip')) {
    response.setHeader('Content-Encoding', 'gzip');
    transform = createGzip();
  }
  if (transform) response.setHeader('Vary', 'Accept-Encoding');

  response.writeHead(200);
  const streams = transform ? [source, transform, response] : [source, response];
  pipeline(...streams, error => {
    if (error && !response.destroyed) response.destroy(error);
  });
}

export function createFrontendServer() {
  return http.createServer((request, response) => {
    if (request.url?.startsWith('/api/')) proxyApi(request, response);
    else serveStatic(request, response);
  });
}

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMainModule) {
  createFrontendServer().listen(PORT, '0.0.0.0', () => {
    console.log(`🎮 Bomberman frontend running on http://localhost:${PORT}`);
  });
}
