import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['/', ['../web/index.html', 'text/html']],
  ['/app.mjs', ['../web/app.mjs', 'text/javascript']],
  ['/styles.css', ['../web/styles.css', 'text/css']],
  ['/domain/fieldbook.mjs', ['../domain/fieldbook.mjs', 'text/javascript']],
  ['/domain/listings.mjs', ['../domain/listings.mjs', 'text/javascript']],
  ['/demo.mjs', ['../web/demo.mjs', 'text/javascript']],
  ['/workspace.mjs', ['../web/workspace.mjs', 'text/javascript']],
  ['/session.mjs', ['../web/session.mjs', 'text/javascript']],
  ['/views.mjs', ['../web/views.mjs', 'text/javascript']],
  ['/actions.mjs', ['../web/actions.mjs', 'text/javascript']],
  ['/live.mjs', ['../web/live.mjs', 'text/javascript']],
]);

const feedOrigins = 'https://boards-api.greenhouse.io https://api.smartrecruiters.com https://light-art-space-ggmbh.jobs.personio.de https://1komma5grad.jobs.personio.de';

const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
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
server.listen(port, '127.0.0.1', () => console.log(`Job Search Fieldbook at http://127.0.0.1:${port}`));
