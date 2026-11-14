#!/usr/bin/env node
/**
 * fix-links.js <site-folder>
 * Rewrites absolute URLs in all downloaded HTML files to relative paths,
 * and patches Next.js JS bundles to prevent client-side navigation back to the live site.
 */

const fs = require('fs');
const path = require('path');

const siteFolder = process.argv[2];
if (!siteFolder) {
  console.error('Usage: node fix-links.js <site-folder>');
  process.exit(1);
}

const siteDir = path.resolve(siteFolder);
if (!fs.existsSync(siteDir)) {
  console.error(`Folder not found: ${siteDir}`);
  process.exit(1);
}

// Extract hostname from folder name (e.g. "talantasportscity.com")
const hostname = path.basename(siteDir).replace(/^www\./, '');
const origins = [
  `https://${hostname}`,
  `https://www.${hostname}`,
  `http://${hostname}`,
  `http://www.${hostname}`,
];

// Build a map of known downloaded pages: /about -> about.html, /faq -> faq.html, etc.
function buildPageMap(dir, base = '') {
  const map = {};
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    const urlPath = base + '/' + entry.name;
    if (entry.isDirectory()) {
      Object.assign(map, buildPageMap(fullPath, urlPath));
    } else if (entry.name.endsWith('.html')) {
      // /about.html -> /about
      const key = urlPath.replace(/\.html$/, '').replace(/\/index$/, '/');
      map[key] = urlPath.slice(1); // relative path from site root
      map[urlPath.slice(1)] = urlPath.slice(1); // also map the .html version
    }
  }
  return map;
}

const pageMap = buildPageMap(siteDir);

function resolveLink(href, currentFile) {
  // Strip origin
  let local = href;
  for (const origin of origins) {
    if (local.startsWith(origin)) {
      local = local.slice(origin.length) || '/';
      break;
    }
  }

  if (!local.startsWith('/')) return null; // external link, skip

  // Strip query/hash for lookup
  const [pathPart, ...rest] = local.split(/([?#].*)/);
  const suffix = rest.join('');

  // Try exact match, then with/without trailing slash
  let resolved = pageMap[pathPart] || pageMap[pathPart.replace(/\/$/, '')] || pageMap[pathPart + '/index'];

  if (!resolved) {
    // Try appending .html
    const withHtml = pathPart.replace(/\/$/, '') + '.html';
    const candidate = withHtml.replace(/^\//, '');
    if (fs.existsSync(path.join(siteDir, candidate))) {
      resolved = candidate;
    }
  }

  if (!resolved) return null;

  // Make relative from current file's directory
  const currentDir = path.dirname(path.join(siteDir, currentFile));
  let rel = path.relative(currentDir, path.join(siteDir, resolved));
  if (!rel.startsWith('.')) rel = './' + rel;

  return rel + (suffix || '');
}

function processHtml(filePath) {
  const relFile = path.relative(siteDir, filePath);
  let content = fs.readFileSync(filePath, 'utf8');
  let changed = false;

  // Replace href="https://talantasportscity.com/..." and src="..."
  content = content.replace(/(?:href|src|action)="(https?:\/\/[^"]+)"/g, (match, url) => {
    const isOurs = origins.some(o => url.startsWith(o));
    if (!isOurs) return match;
    const rel = resolveLink(url, relFile);
    if (!rel) return match;
    changed = true;
    return match.replace(url, rel);
  });

  // Also fix inline Next.js RSC payload absolute URLs (in <script> tags)
  // These look like: "href":"/about" -> already relative, but "url":"https://..." needs fixing
  content = content.replace(/"(https?:\/\/(?:www\.)?talantasportscity\.com[^"\\]*)"/g, (match, url) => {
    const rel = resolveLink(url, relFile);
    if (!rel) return match;
    changed = true;
    return `"${rel}"`;
  });

  if (changed) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Fixed: ${relFile}`);
  }
}

function processJs(filePath) {
  const relFile = path.relative(siteDir, filePath);
  let content = fs.readFileSync(filePath, 'utf8');
  let changed = false;

  // Replace string literals containing the live domain in JS bundles
  for (const origin of origins) {
    const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(escaped, 'g');
    if (re.test(content)) {
      content = content.replace(re, '');
      changed = true;
    }
  }

  if (changed) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Patched JS: ${relFile}`);
  }
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (entry.name.endsWith('.html')) {
      processHtml(fullPath);
    } else if (entry.name.endsWith('.js')) {
      processJs(fullPath);
    }
  }
}

// Rename files with literal '?' to '%3F' so they match URL-encoded HTML references
function renameQueryFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      renameQueryFiles(fullPath);
    }
    if (entry.name.includes('?')) {
      const newPath = path.join(dir, entry.name.replace(/\?/g, '%3F'));
      fs.renameSync(fullPath, newPath);
    }
  }
}

console.log(`Processing: ${siteDir}`);
console.log(`Hostname: ${hostname}`);
renameQueryFiles(siteDir);
walk(siteDir);
console.log('Done.');
