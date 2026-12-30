import { samples, syntheticRoute } from './synthetic.mjs';
import { assist } from './cv-assist.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import { readers } from './readers.mjs';

const files = new Map([
  ['/', ['../web/index.html', 'text/html']],
  ['/styles.css', ['../web/styles.css', 'text/css']],
]);
for (const name of ['app', 'demo', 'workspace', 'session', 'views', 'actions', 'live', 'domain/fieldbook', 'domain/listings', 'domain/import-cv', 'domain/answers', 'import-dialog', 'read-cv']) {
  files.set('/' + name + '.mjs', [(name.startsWith('domain/') ? '../' : '../web/') + name + '.mjs', 'text/javascript']);
}

for (const [name, path] of Object.entries(readers)) {
  files.set('/readers/' + name, ['../../node_modules/' + path, name.endsWith('.mjs') ? 'text/javascript' : 'text/plain']);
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

const stage = process.env.FIELDBOOK_STAGE === 'synthetic';
const localModel = !stage && process.env.FIELDBOOK_LOCAL_MODEL;
if(stage){
  files.set('/stage.css', ['../web/stage.css','text/css']);
  files.set('/stage.mjs',['../web/stage.mjs','text/javascript']);
}
const server = createServer(async (request, response) => {
  if(stage){
    response.setHeader('Cache-Control','no-store');
    response.setHeader('Referrer-Policy','no-referrer');
    if(request.url==='/healthz') return response.writeHead(200).end('ok');
    const password=process.env.STAGE_PASSWORD;
    if(!password || password.length<32) return response.writeHead(503).end();
    if(request.headers.authorization!=='Basic '+Buffer.from('tester:'+password).toString('base64'))
      return response.writeHead(401,{'WWW-Authenticate':'Basic realm="Synthetic tests"'}).end();
    if(request.url==='/api/cv-assist') {
      const origin=process.env.RENDER_EXTERNAL_URL || 'http://127.0.0.1:'+request.socket.localPort;
      try { await syntheticRoute(request,response,origin); }
      catch {response.destroy();}
      return;
    }
    if(!files.has(request.url)) return response.writeHead(404).end();
  }
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path === '/api/cv-assist' && localModel) return assist(request, response, localModel);
  const file = files.get(path);
  if (!file || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(404).end();
    return;
  }

  try {
    let body = await readFile(new URL(file[0], import.meta.url));
    if(stage && path==='/') {
      const notice = await readFile(new URL('../web/stage.html', import.meta.url),'utf8');
      body=Buffer.from(body.toString()
        .replace('</head>', '<link rel="stylesheet" href="/stage.css"></head>')
        .replace('src="/app.mjs"', 'src="/stage.mjs"')
        .replace('<body>', () => '<body>' + notice.replace('FIXTURE_TEXT', JSON.stringify(samples))));
    }
    if (path === '/' && localModel) body = Buffer.from(body.toString().replace('<head>', '<head><meta name="local-cv-assist" content="enabled">'));
    response.writeHead(200, {
      'Content-Type': `${file[1]}; charset=utf-8`,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'self'; connect-src 'self' ${stage?'':feedOrigins}; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(500).end('Could not read the app.');
  }
});

const port = Number(process.env.PORT ?? 4319);
server.listen(port, stage && process.env.RENDER==='true' ? '0.0.0.0' : '127.0.0.1', () => console.log(`Job Search Fieldbook at http://127.0.0.1:${server.address()['port']}`));