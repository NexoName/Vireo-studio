import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const projectRoot = path.resolve(path.dirname(__filename), '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "media-src 'self' blob:",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

function baseHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  };
}

function resolveWithinRoot(root, requestPath) {
  let decoded;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const relative = decoded.replace(/^\/+/, '');
  const candidate = path.resolve(root, relative || 'index.html');
  if (candidate !== root && !candidate.startsWith(root + path.sep)) return null;
  return candidate;
}

async function fileStats(filePath) {
  try {
    return await stat(filePath);
  } catch {
    return null;
  }
}

async function handleRequest(req, res, root) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...baseHeaders(), Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch {
    res.writeHead(400, { ...baseHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const headers = baseHeaders();
  const resolved = resolveWithinRoot(root, pathname);

  let servePath = resolved;
  let stats = resolved ? await fileStats(resolved) : null;
  if (stats && stats.isDirectory()) {
    servePath = path.join(resolved, 'index.html');
    stats = await fileStats(servePath);
  }

  const looksLikeAsset = /^\/(?:assets|js|css|tests|scripts)\//.test(pathname);
  const hasExtension = path.extname(pathname) !== '';
  const acceptsHtml = String(req.headers.accept ?? '').includes('text/html');

  // History API fallback for app routes such as /studio/meme.
  if (!stats && !looksLikeAsset && (!hasExtension || acceptsHtml)) {
    servePath = path.join(root, 'index.html');
    stats = await fileStats(servePath);
  }

  if (!stats || !stats.isFile()) {
    const notFound = path.join(root, 'index.html');
    const fallbackStats = looksLikeAsset ? null : await fileStats(notFound);
    if (fallbackStats) {
      // Unknown top-level paths render the app's own not-found view.
      servePath = notFound;
      stats = fallbackStats;
    } else {
      res.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
  }

  const extension = path.extname(servePath).toLowerCase();
  const contentType = MIME_TYPES[extension] ?? 'application/octet-stream';
  headers['Content-Type'] = contentType;
  headers['Content-Length'] = String(stats.size);
  headers['Cache-Control'] = 'no-cache';

  if (pathname === '/sw.js') {
    headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    headers['Service-Worker-Allowed'] = '/';
  }

  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(servePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { ...baseHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Server Error');
  });
  stream.pipe(res);
}

export function createStaticServer({
  root = projectRoot,
  host = '127.0.0.1',
  port = 4173,
} = {}) {
  const rootPath = path.resolve(root);
  const server = http.createServer((req, res) => {
    handleRequest(req, res, rootPath).catch(() => {
      if (!res.headersSent) {
        res.writeHead(500, { ...baseHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
      }
      if (!res.writableEnded) res.end('Internal Server Error');
    });
  });

  return new Promise((resolve, reject) => {
    const onError = (error) => reject(error);
    server.once('error', onError);
    server.listen(port, host, () => {
      server.removeListener('error', onError);
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      resolve({
        server,
        host,
        port: actualPort,
        url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${actualPort}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const host = process.env.HOST || '0.0.0.0';
  const port = Number(process.env.PORT || 3000);
  createStaticServer({ root: projectRoot, host, port })
    .then((instance) => {
      console.log(`Vireo Studio (static) at http://localhost:${instance.port}`);
      console.log(`Serving ${projectRoot} with history fallback and production-like security headers.`);
      const shutdown = async () => {
        await instance.close();
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((error) => {
      console.error(`Could not start the static server: ${error.message}`);
      process.exitCode = 1;
    });
}
