// Static file server for stellehosted.dev + a small Navidrome now-playing proxy.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { SITE_ROOT, CONTENT_DIR, MIME } = require('./config');
const { fetchNowPlaying, handleCoverArt, NAVIDROME_URL } = require('./navidrome');
const { scanArt, scanPhotos, scanDesign, scanSpacestation, serveContent } = require('./content');

const PORT = process.env.PORT || 8080;

// Filenames don't change between deploys, so only files that can safely go stale skip revalidation.
function cacheControl(file) {
  // Cached for a year without asking: rename a font if you ever change it.
  if (file.endsWith('.ttf')) return 'public, max-age=31536000, immutable';
  if (file.startsWith(`branding${path.sep}`)) return 'public, max-age=86400';
  // no-cache = always revalidate: stops browsers serving a stale nowplaying.js/home.html after a deploy.
  return 'no-cache';
}

function serveStatic(req, res, urlPath) {
  let rel;
  try {
    rel = decodeURIComponent(urlPath);
  } catch {
    res.writeHead(400).end();
    return;
  }
  // Clean URLs: "/" is the home page, and extensionless paths map to a page ("/art" -> art.html).
  if (rel === '/') rel = '/home.html';
  else if (!path.extname(rel)) rel = rel.replace(/\/$/, '') + '.html';
  const filePath = path.normalize(path.join(SITE_ROOT, rel));
  if (!filePath.startsWith(SITE_ROOT)) {
    res.writeHead(403).end();
    return;
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404).end('Not found');
      return;
    }
    const lastModified = stat.mtime.toUTCString();
    const headers = {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': cacheControl(path.relative(SITE_ROOT, filePath)),
      'Last-Modified': lastModified,
    };
    // Exact match, not "newer than": a rollback to an older file must also be re-sent.
    if (req.headers['if-modified-since'] === lastModified) {
      res.writeHead(304, headers).end();
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404).end('Not found');
        return;
      }
      res.writeHead(200, headers);
      res.end(data);
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/api/nowplaying') {
    const data = await fetchNowPlaying();
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
    return;
  }

  if (url.pathname === '/api/coverart') {
    await handleCoverArt(req, res, url.searchParams.get('id'));
    return;
  }

  if (url.pathname === '/api/art') {
    try {
      const data = await scanArt();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      res.end(JSON.stringify(data));
    } catch (err) {
      console.error('[art] scan failed:', err.message);
      res.writeHead(500).end();
    }
    return;
  }

  if (url.pathname === '/api/photos') {
    try {
      const data = await scanPhotos();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      res.end(JSON.stringify(data));
    } catch (err) {
      console.error('[photos] scan failed:', err.message);
      res.writeHead(500).end();
    }
    return;
  }

  if (url.pathname === '/api/design') {
    try {
      const data = await scanDesign();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      res.end(JSON.stringify(data));
    } catch (err) {
      console.error('[design] scan failed:', err.message);
      res.writeHead(500).end();
    }
    return;
  }

  if (url.pathname === '/api/spacestation') {
    try {
      const data = await scanSpacestation();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      res.end(JSON.stringify(data));
    } catch (err) {
      console.error('[spacestation] scan failed:', err.message);
      res.writeHead(500).end();
    }
    return;
  }

  if (url.pathname.startsWith('/content/')) {
    serveContent(req, res, url.pathname);
    return;
  }

  serveStatic(req, res, url.pathname);
});

server.listen(PORT, () => {
  require('./sync').start();
  console.log(`stellehosted.dev listening on :${PORT} (Navidrome: ${NAVIDROME_URL}, content: ${CONTENT_DIR})`);
});

process.on('SIGTERM', () => process.exit(0));