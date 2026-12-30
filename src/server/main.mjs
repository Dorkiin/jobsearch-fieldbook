import { existsSync } from 'node:fs';
import { openStore, snapshots } from './store.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

let store;
const files = new Map([
  ['/', ['../web/index.html', 'text/html']],
  ['/styles.css', ['../web/styles.css', 'text/css']],
]);
for (const name of ['app', 'demo', 'workspace', 'session', 'views', 'actions', 'live', 'domain/fieldbook', 'domain/listings', 'domain/feeds']) {
  files.set('/' + name + '.mjs', [(name.startsWith('domain/') ? '../' : '../web/') + name + '.mjs', 'text/javascript']);
}

const mediaTypes = { woff2: 'font/woff2', svg: 'image/svg+xml', txt: 'text/plain' };
for (const name of [
  'fieldbook-mark.svg',
  'fieldbook-tab-icon.svg',
  'fira-sans-latin-400-normal.woff2',
  'fira-sans-latin-500-normal.woff2',
  'fira-sans-latin-ext-400-normal.woff2',
  'fira-sans-latin-ext-500-normal.woff2',
  'OFL.txt',
  'phone-header.svg',
  'sidebar.svg',
]) {
  files.set('/assets/' + name, ['../web/assets/' + name, mediaTypes[name.split('.').pop()]]);
}

const feedOrigins = 'https://boards-api.greenhouse.io https://api.smartrecruiters.com https://light-art-space-ggmbh.jobs.personio.de https://1komma5grad.jobs.personio.de';

const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path === '/api/listings' && ['GET', 'HEAD'].includes(request.method)) {
    if (!process.env.FIELDBOOK_DB && !existsSync('fieldbook.sqlite')) return response.writeHead(404).end();
    try {
      store ??= openStore();
      const body = JSON.stringify(snapshots(store));
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch {
      response.writeHead(503).end('Listings unavailable');
    }
    return;
  }
  const file = files.get(path);
  if (!file || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(404).end();
    return;
  }

  try {
    const body = await readFile(new URL(file[0], import.meta.url));
    response.writeHead(200, {
      'Content-Type': `${file[1]}; charset=utf-8`,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'self'; connect-src 'self' ${feedOrigins}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(500).end('Could not read the app.');
  }
});

const port = Number(process.env.PORT ?? 4319);
server.listen(port, '127.0.0.1', () => console.log(`Job Search Fieldbook at http://127.0.0.1:${server.address()['port']}`));
