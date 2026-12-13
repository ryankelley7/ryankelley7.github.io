// A small static file server that behaves like GitHub Pages where it matters to the checks:
// text is gzipped, a directory serves its index.html, and an unknown path gets 404.html.
import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.xml': 'application/xml',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
};
const compressible = new Set(['.html', '.css', '.js', '.svg', '.xml', '.txt', '.json']);

async function isFile(path: string): Promise<boolean> {
  return stat(path).then(
    (stats) => stats.isFile(),
    () => false,
  );
}

export type StaticServer = { url: string; close: () => Promise<void> };

export async function serveStatic(directory: string): Promise<StaticServer> {
  const root = resolve(directory);
  const server = createServer(async (request, response) => {
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end('Bad request');
      return;
    }
    let file = normalize(join(root, pathname));
    let status = 200;
    if (file !== root && !file.startsWith(root + sep)) file = join(root, '404.html');
    if (pathname.endsWith('/')) file = join(file, 'index.html');
    if (!(await isFile(file))) {
      file = join(root, '404.html');
      status = 404;
    }
    const extension = extname(file);
    let body: Buffer;
    try {
      body = await readFile(file);
    } catch {
      response.writeHead(404).end('Not found');
      return;
    }
    const headers: Record<string, string> = {
      'content-type': types[extension] ?? 'application/octet-stream',
      'cache-control': 'max-age=600',
    };
    if (compressible.has(extension) && /\bgzip\b/.test(String(request.headers['accept-encoding']))) {
      body = gzipSync(body);
      headers['content-encoding'] = 'gzip';
    }
    headers['content-length'] = String(body.length);
    response.writeHead(status, headers).end(body);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => done());
      }),
  };
}
