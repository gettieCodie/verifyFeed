// Minimal static file server for the built demo (no dependencies).
// Usage: node scripts/serve-static.mjs <dir> <port> [--spa]
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

export function serveStatic(dir, port, { spa = false, label = dir } = {}) {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    let file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
    let status = 200;
    // Next.js static export stores segment prefetches as `__next.<seg>/__PAGE__.txt`
    // but requests `__next.<seg>.__PAGE__.txt`.
    if (!existsSync(file) && /__next\..*\.__PAGE__\.txt$/.test(file)) file = file.replace(/\.__PAGE__\.txt$/, `${sep}__PAGE__.txt`);
    if (!existsSync(file)) {
      if (spa) file = join(root, 'index.html');
      else if (existsSync(`${file}.html`)) file = `${file}.html`;
      else {
        status = 404;
        file = join(root, '404.html');
      }
    }
    if (!existsSync(file)) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(status, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    createReadStream(file).pipe(res);
  });
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use (${label}). Stop the other server, then run this again.` : err);
    process.exit(1);
  });
  server.listen(port, () => console.log(`  ${label.padEnd(10)} http://localhost:${port}/`));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [dir = '.', port = '3000'] = process.argv.slice(2);
  serveStatic(dir, Number(port), { spa: process.argv.includes('--spa') });
}
