import { bullets, bulletText, samples, syntheticRoute } from './synthetic.mjs';
import { assist } from './cv-assist.mjs';
import { readers } from './readers.mjs';
import { existsSync } from 'node:fs';
import { openStore, snapshots } from './store.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import { metrics, ownSchedule, schedule } from './scheduler.mjs';
import { isAbsolute } from 'node:path';

const shared = process.env.FIELDBOOK_SCHEDULE === '1';
const host = process.env.FIELDBOOK_STAGE==='synthetic' && process.env.RENDER==='true' ? '0.0.0.0' : process.env.FIELDBOOK_HOST || '127.0.0.1';
let store;
if (shared) {
  const path = process.env.FIELDBOOK_DB;
  if (!path || !isAbsolute(path)) throw Error('Set an absolute FIELDBOOK_DB on persistent storage');
  store = openStore(path);
  const lock = ownSchedule(store, path);
  process.on('exit', () => lock.close());
  schedule(store, 'watch').catch(error => {
    console.error(error);
    process.exit(1);
  });
}
const files = new Map([
  ['/comparison.mjs', ['../web/comparison.mjs', 'text/javascript']],
  ['/', ['../web/index.html', 'text/html']],
  ['/questions.mjs', ['../web/questions.mjs', 'text/javascript']],
  ['/styles.css', ['../web/styles.css', 'text/css']],
]);
for (const name of ['app', 'rehearsal', 'demo', 'workspace', 'session', 'views', 'actions', 'live', 'domain/fieldbook', 'domain/listings', 'domain/qualifications', 'domain/recommendations', 'domain/feeds', 'domain/retail', 'domain/import-cv', 'domain/answers', 'import-dialog', 'decision-dialog', 'achievement-editor', 'read-cv']) {
  files.set('/' + name + '.mjs', [(name.startsWith('domain/') ? '../' : '../web/') + name + '.mjs', 'text/javascript']);
}

for (const name of ['worker','compare','matching/evidence','matching/occupations','matching/shadow',
  ...['layout','language','conditions','alternatives','programme','gaps','safety','listing','query',
    'body','career','title','duties','trial'].map(file=>'retrieval/'+file)]) {
  files.set('/matcher/'+name+'.mjs', ['../web/matcher/'+name+'.mjs','text/javascript']);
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

const feedOrigins = 'https://closed.jobs.personio.de https://boards-api.greenhouse.io https://api.smartrecruiters.com https://light-art-space-ggmbh.jobs.personio.de https://1komma5grad.jobs.personio.de';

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
    if(request.url==='/api/cv-assist'||request.url==='/api/bullet-assist') {
      const origin=process.env.RENDER_EXTERNAL_URL || 'http://127.0.0.1:'+request.socket.localPort;
      try { await syntheticRoute(request,response,origin); }
      catch {response.destroy();}
      return;
    }
    if(!files.has(request.url)) return response.writeHead(404).end();
  }
  const path = new URL(request.url, 'http://localhost').pathname;
  if (path === '/api/cv-assist' && localModel) return assist(request, response, localModel);
  if (shared && (path === '/healthz' || path === '/api/metrics') && request.method === 'GET') {
    try {
      const body = path === '/healthz' ? store.prepare('SELECT count(*) AS boards FROM sources').get() : metrics(store);
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
    } catch {
      response.writeHead(503).end();
    }
    return;
  }
  if (path === '/api/listings' && ['GET', 'HEAD'].includes(request.method)) {
    if (!process.env.FIELDBOOK_DB && !existsSync('fieldbook.sqlite')) return response.writeHead(404).end();
    try {
      store ??= openStore();
      const body = JSON.stringify(snapshots(store));
      if (shared && ['https://jobsearch-fieldbook.onrender.com', 'https://fieldbook.chirac-berlin.de'].includes(request.headers.origin)) {
        response.setHeader('Access-Control-Allow-Origin', request.headers.origin);
        response.setHeader('Vary', 'Origin');
      }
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
    let body = await readFile(new URL(file[0], import.meta.url));
    if(stage && path==='/') {
      const examples = Object.fromEntries(Object.entries(bullets).map(([id,{focus}])=>[id,{focus,text:bulletText(id)}]));
      const notice = await readFile(new URL('../web/stage.html', import.meta.url),'utf8');
      body=Buffer.from(body.toString()
        .replace('</head>', '<link rel="stylesheet" href="/stage.css"></head>')
        .replace('src="/app.mjs"', 'src="/stage.mjs"')
        .replace('<body>', () => '<body>' + notice.replace('FIXTURE_TEXT', JSON.stringify(samples)).replace('BULLET_TEXT', JSON.stringify(examples))));
    }
    if (path === '/' && localModel) body = Buffer.from(body.toString().replace('<head>', '<head><meta name="local-cv-assist" content="enabled">'));
    if (path === '/' && (shared || process.env.FIELDBOOK_DB || existsSync('fieldbook.sqlite'))) {
      body = Buffer.from(body.toString().replace('<head>', '<head><meta name="fieldbook-shared" content="1">'));
    }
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
server.listen(port, host, () => console.log(`Job Search Fieldbook at http://${host}:${server.address()['port']}`));