/**
 * Serves dist/ the way nginx.conf does in production (EA-262): /path → path.html, a file as itself, anything else
 * 404.html with status 404. For previews and the live tests; 127.0.0.1 unless HOST says otherwise.
 *
 *   npm run serve                  http://127.0.0.1:4321
 *   PORT=22076 npm run serve
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

/** The file under `dist` an address is served from, or null (a 404); never outside `dist` */
export function resolveFile(dist: string, pathname: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(pathname.split('?')[0]);
  } catch {
    return null;
  }
  if (path.includes('\0')) return null;
  const base = resolve(dist);
  const inside = (p: string) => (p === base || p.startsWith(base + sep) ? p : null);
  const clean = normalize(path).replace(/^[\\/]+/, '');
  const candidates = clean === '' || clean === '.' ? ['index.html'] : [clean, `${clean.replace(/[\\/]+$/, '')}.html`];
  for (const candidate of candidates) {
    const full = inside(resolve(base, candidate));
    if (full && existsSync(full) && statSync(full).isFile()) return full;
  }
  return null;
}

export function serve(dist: string, port: number, host = '127.0.0.1'): Server {
  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const file = resolveFile(dist, new URL(req.url ?? '/', 'http://localhost').pathname);
    const target = file ?? join(dist, '404.html');
    res.writeHead(file ? 200 : 404, {
      'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(target).pipe(res);
  });
  server.listen(port, host);
  return server;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dist = resolve(fileURLToPath(import.meta.url), '..', '..', 'dist');
  const port = Number(process.env.PORT ?? 4321);
  serve(dist, port, process.env.HOST ?? '127.0.0.1');
  console.log(`docs on http://${process.env.HOST ?? '127.0.0.1'}:${port}`);
}
