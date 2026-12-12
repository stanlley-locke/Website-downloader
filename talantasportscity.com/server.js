/**
 * Talanta Sports City — static file server + booking API
 *
 * Usage:
 *   node server.js            → listens on PORT env var or 3000
 *   PORT=8080 node server.js  → listens on 8080
 *
 * Payments default to PesaFlux. Configure gateways at /admin/
 */

'use strict';

const { handleApi, loadEnv, store } = require('./lib/api');
const http = require('http');
const fs   = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = parseInt(process.env.PORT || '3000', 10);

/** MIME type map (lowercase extension → Content-Type) */
const MIME = {
  '.html' : 'text/html; charset=utf-8',
  '.css'  : 'text/css',
  '.js'   : 'application/javascript',
  '.json' : 'application/json',
  '.webp' : 'image/webp',
  '.png'  : 'image/png',
  '.jpg'  : 'image/jpeg',
  '.jpeg' : 'image/jpeg',
  '.svg'  : 'image/svg+xml',
  '.ico'  : 'image/x-icon',
  '.gif'  : 'image/gif',
  '.woff2': 'font/woff2',
  '.woff' : 'font/woff',
  '.ttf'  : 'font/ttf',
  '.mp4'  : 'video/mp4',
  '.webm' : 'video/webm',
};

function mime(filePath) {
  // Strip any %3F-encoded query suffix before reading the extension
  const clean = filePath.replace(/%3F.*$/i, '');
  return MIME[path.extname(clean).toLowerCase()] || 'application/octet-stream';
}

function send(res, filePath) {
  const ext = path.extname(filePath.replace(/%3F.*$/i, '')).toLowerCase();
  // In production Cloudflare CDN: immutable for hashed assets, no-cache for HTML
  // In dev: no-cache everything so changes are always picked up
  const isDev = process.env.NODE_ENV !== 'production';
  const immutable = ['.css','.woff2','.woff','.ttf'];
  const longCache = ['.webp','.png','.jpg','.jpeg','.svg','.ico','.gif'];
  let cacheControl;
  if (isDev) {
    cacheControl = 'no-store, no-cache, must-revalidate';
  } else if (immutable.includes(ext)) {
    cacheControl = 'public, max-age=31536000, immutable';
  } else if (longCache.includes(ext)) {
    cacheControl = 'public, max-age=86400, stale-while-revalidate=3600';
  } else {
    cacheControl = 'no-cache';
  }

  res.writeHead(200, {
    'Content-Type': mime(filePath),
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(filePath).pipe(res);
}

function exists(p) {
  try { return fs.statSync(p); } catch { return null; }
}

http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://localhost:${PORT}`);

  if (parsed.pathname.startsWith('/api/')) {
    await handleApi(req, res, parsed);
    return;
  }

  // Decoded path (normal case)
  let decoded = decodeURIComponent(parsed.pathname);
  if (decoded === '/') decoded = '/index.html';

  // Raw path — wget saves files with literal %3F in the name
  let raw = parsed.pathname;
  if (raw === '/') raw = '/index.html';

  // Helpers
  const tryFile = (p) => {
    const stat = exists(p);
    return stat && !stat.isDirectory() ? p : null;
  };

  // 1. Decoded path as-is
  let file = tryFile(path.join(ROOT, decoded));

  // 2. Raw (encoded) path — matches wget-downloaded assets like
  //    chunk.js%3Fdpl=...css  or  font.woff2%3Fdpl=...
  if (!file) file = tryFile(path.join(ROOT, raw));

  // 2b. /media/... → /_next/static/media/... (CSS @font-face relative path fix)
  if (!file && (decoded.startsWith('/media/') || raw.startsWith('/media/'))) {
    // Try decoded path first
    const redirected = decoded.replace('/media/', '/_next/static/media/');
    file = tryFile(path.join(ROOT, redirected));
    // Try with %3F-encoded query string (how files are actually saved on disk)
    if (!file && parsed.search) {
      const qs = parsed.search.slice(1);
      const withQs = path.join(ROOT, redirected + '%3F' + qs);
      file = tryFile(withQs);
    }
    // Try raw path
    if (!file) file = tryFile(path.join(ROOT, raw.replace('/media/', '/_next/static/media/')));
  }

  // 3. Directory index & clean URL fallback (/about → /about.html)
  if (!file) {
    file = tryFile(path.join(ROOT, decoded, 'index.html'));
  }
  if (!file && !path.extname(decoded)) {
    file = tryFile(path.join(ROOT, decoded.replace(/\/+$/, '') + '.html'));
  }

  // 4. %3F + query string as suffix (e.g. /path?foo=bar → /path%3Ffoo=bar)
  if (!file && parsed.search) {
    const qs = parsed.search.slice(1);
    file = tryFile(path.join(ROOT, decoded + '%3F' + qs));
    if (!file) file = tryFile(path.join(ROOT, decoded + '%3F' + qs + '.css'));
  }

  if (file) return send(res, file);

  // 404
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end(`404 Not found: ${req.url}`);

}).listen(PORT, () => {
  const boot = store.ensureAdminPassword(loadEnv());
  console.log(`\n  Talanta Sports City`);
  console.log(`  ───────────────────────────────────`);
  console.log(`  Local:     http://localhost:${PORT}/`);
  console.log(`  Match:     http://localhost:${PORT}/events/fc-bayern-munchen-vs-afc-ajax/seats.html`);
  console.log(`  Dashboard: http://localhost:${PORT}/admin/`);
  if (boot.generated) {
    console.log(`  Dashboard password (save this): ${boot.password}`);
  }
  console.log(`  Press Ctrl+C to stop.\n`);
});
