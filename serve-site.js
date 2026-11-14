const http = require('http');
const fs   = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, 'talantasportscity.com');
const PORT = 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript',
  '.css':  'text/css',
  '.woff2':'font/woff2',
  '.woff': 'font/woff',
  '.webp': 'image/webp',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.json': 'application/json',
  '.gif':  'image/gif',
};

function serve(res, file) {
  const ext = path.extname(file.replace(/%3F.*$/, '')).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => {
  const parsed = new URL(req.url, 'http://localhost');
  let p = decodeURIComponent(parsed.pathname);
  if (p === '/') p = '/index.html';

  // 1. exact path (decoded — handles spaces, unicode, etc.)
  let file = path.join(ROOT, p);
  if (fs.existsSync(file) && !fs.statSync(file).isDirectory()) {
    return serve(res, file);
  }

  // 1b. exact path (raw/encoded — wget-saved files keep literal %3F in names)
  let rawFile = path.join(ROOT, parsed.pathname);
  if (rawFile !== file && fs.existsSync(rawFile) && !fs.statSync(rawFile).isDirectory()) {
    return serve(res, rawFile);
  }

  // 2. directory index
  let idx = path.join(ROOT, p, 'index.html');
  if (fs.existsSync(idx)) return serve(res, idx);

  // 3. path + %3F + querystring (wget-downloaded files)
  if (parsed.search) {
    const qs = parsed.search.slice(1);
    const encoded = path.join(ROOT, p + '%3F' + qs);
    if (fs.existsSync(encoded)) return serve(res, encoded);
    // wget sometimes appends .css to CSS files
    if (fs.existsSync(encoded + '.css')) return serve(res, encoded + '.css');
  }

  // 4. for /_next/static/chunks/ — also check /seats/ folder (browser-saved copies)
  if (p.startsWith('/_next/static/chunks/')) {
    const basename = path.basename(p);
    const inSeats = path.join(ROOT, 'seats', basename);
    if (fs.existsSync(inSeats)) return serve(res, inSeats);
    // with %3F suffix
    if (parsed.search) {
      const qs = parsed.search.slice(1);
      const inSeatsFull = path.join(ROOT, 'seats', basename + '%3F' + qs);
      if (fs.existsSync(inSeatsFull)) return serve(res, inSeatsFull);
    }
  }

  // 5. /_next/static/media/ — check with %3F
  if (p.startsWith('/_next/static/media/') && parsed.search) {
    const qs = parsed.search.slice(1);
    const encoded = path.join(ROOT, p + '%3F' + qs);
    if (fs.existsSync(encoded)) return serve(res, encoded);
  }

  res.writeHead(404);
  res.end('Not found: ' + req.url);
}).listen(PORT, () => {
  console.log('Serving at http://localhost:' + PORT);
  console.log('Seats: http://localhost:' + PORT + '/events/fc-bayern-munchen-vs-afc-ajax/seats.html');
});
