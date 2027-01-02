import { startDiagnostics } from './import-diagnostics.mjs';
import { assist } from './cv-assist.mjs';
import { gateway } from './managed.mjs';
import { readers } from './readers.mjs';
import { existsSync } from 'node:fs';
import { openStore, snapshots } from './store.mjs';
import { combineMarkets, expanded, registry, indexPilot } from './markets.mjs';
import { gzipSync } from 'node:zlib';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

import { metrics, ownSchedule, schedule } from './scheduler.mjs';
import { isAbsolute } from 'node:path';

const shared = process.env.FIELDBOOK_SCHEDULE === '1';
const host = process.env.FIELDBOOK_HOST || '127.0.0.1';
let store;
if (shared) {
  const path = process.env.FIELDBOOK_DB;
  if (!path || !isAbsolute(path)) throw Error('Set an absolute FIELDBOOK_DB on persistent storage');
  store = openStore(path, registry);
  const lock = ownSchedule(store, path);
  process.on('exit', () => lock.close());
  schedule(store, 'watch', registry).catch(error => {
    console.error(error);
    process.exit(1);
  });
}
const sites = ['https://matchmappe.de', 'https://jobsearch-fieldbook.onrender.com', 'https://fieldbook.chirac-berlin.de'];
const diagnostics = shared && process.env.FIELDBOOK_IMPORT_COUNTS !== 'off'
  ? startDiagnostics(process.env.FIELDBOOK_DB, ['https://matchmappe.de', 'https://jobsearch-fieldbook.onrender.com']) : null;
const files = new Map([
  ['/domain/diagnostics.mjs', ['../domain/diagnostics.mjs', 'text/javascript']],
  ['/domain/pilot.mjs',['../domain/pilot.mjs','text/javascript']],
  ['/comparison.mjs', ['../web/comparison.mjs', 'text/javascript']],
  ['/', ['../web/index.html', 'text/html']],
  ['/about', ['../web/index.html', 'text/html']],
  ['/app', ['../web/index.html', 'text/html']],
  ['/about/', ['../web/index.html', 'text/html']],
  ['/app/', ['../web/index.html', 'text/html']],
  ['/questions.mjs', ['../web/questions.mjs', 'text/javascript']],
  ['/styles.css', ['../web/styles.css', 'text/css']],
]);
for (const name of ['app', 'rehearsal', 'demo', 'workspace', 'transfer', 'session', 'views', 'actions', 'live', 'rewrite-dialog', 'domain/rewrite', 'domain/matchmappe', 'domain/listings', 'domain/qualifications', 'domain/recommendations', 'domain/feeds', 'domain/retail', 'domain/import-cv', 'domain/answers', 'import-dialog', 'decision-dialog', 'achievement-editor', 'read-cv']) {
  files.set('/' + name + '.mjs', [(name.startsWith('domain/') ? '../' : '../web/') + name + '.mjs', 'text/javascript']);
}

for (const name of ['worker','semantic','managed','discovery','compare','matching/evidence','matching/occupations','matching/shadow',
  ...['layout','language','conditions','alternatives','programme','gaps','safety','listing','query',
    'body','career','title','duties','trial'].map(file=>'retrieval/'+file)]) {
  files.set('/matcher/'+name+'.mjs', ['../web/matcher/'+name+'.mjs','text/javascript']);
}
for (const [name, path] of Object.entries(readers)) {
  files.set('/readers/' + name, ['../../node_modules/' + path, name.endsWith('.mjs') ? 'text/javascript' : 'text/plain']);
}

for (const file of ['public.json','model_quantized.onnx','tokenizer.json','ort.wasm.min.mjs','tokenizers.min.mjs',
  'ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm']) {
  const url='/e5-761b726/'+file;
  const mime=file.endsWith('.mjs')?'text/javascript':file.endsWith('.wasm')?'application/wasm':'application/octet-stream';
  files.set(url,['../web'+url,mime]);
}
const mediaTypes = { woff2: 'font/woff2', svg: 'image/svg+xml', txt: 'text/plain' };
for (const name of [
  'matchmappe-mark.svg',
  'matchmappe-tab-icon.svg',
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

const localModel = process.env.FIELDBOOK_LOCAL_MODEL;
const pilot=gateway(process.env);
const tailoring=pilot && host==='127.0.0.1' && process.env.FIELDBOOK_TAILOR==='1';
const managedIndex=new URL('../web/pilot-index.json',import.meta.url);
// One compressed generation for all readers. Invalidate on a publication or source error.
const markets = new Map(registry.map(source => [source.key, source]));
let cachedIndex;
function countryIndex(db) {
  const now = Date.now();
  const revision = db.prepare('SELECT total_changes() AS changes').get().changes;
  if (cachedIndex?.revision === revision && now < cachedIndex.expires) return cachedIndex.body;
  const entries = snapshots(db).filter(entry => markets.has(entry.key));
  const body = gzipSync(JSON.stringify(combineMarkets(entries, markets)), { level: 4 });
  cachedIndex = { revision, expires: now + 30000, body };
  return body;
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const path = url.pathname;
  if (diagnostics && path === '/api/import-counts') return diagnostics(request, response);
  if (pilot && (path==='/api/pilot/structure' || path==='/api/pilot/tailor')) return pilot(request,response);
  if (path==='/pilot-index.json' && request.method==='GET') {
    try {
      const body=await readFile(managedIndex);
      response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-cache'}).end(body);
    } catch { response.writeHead(503).end(); }
    return;
  }
  if (path === '/api/cv-assist' && localModel) return assist(request, response, localModel);
  if (shared && (path === '/healthz' || path === '/api/metrics') && request.method === 'GET') {
    try {
      const body = path === '/healthz' ? { boards: registry.length } : metrics(store);
      if (path === '/api/metrics') {
        body.sources = body.sources.filter(row => markets.has(row.key) &&
          (url.searchParams.get('market') === 'de' || !row.key.startsWith('de-')));
      }
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
    } catch {
      response.writeHead(503).end();
    }
    return;
  }
  if (path === '/api/listings' && ['GET', 'HEAD'].includes(request.method)) {
    if (!process.env.FIELDBOOK_DB && !existsSync('fieldbook.sqlite')) return response.writeHead(404).end();
    try {
      store ??= openStore(undefined, registry);
      // Older clients and the original source validation retain their original scope.
      const extended = expanded && url.searchParams.get('market') === 'de';
      const body = extended ? countryIndex(store)
        : JSON.stringify(snapshots(store, indexPilot).filter(entry => markets.has(entry.key)));
      if (extended) {
        response.setHeader('Content-Encoding', 'gzip');
        response.setHeader('Content-Length', body.length);
      }
      if (shared && sites.includes(request.headers.origin)) {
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
    if (path==='/' && tailoring) body=Buffer.from(body.toString().replace('<head>','<head><meta name="local-tailoring" content="enabled">'));
    if (path==='/' && pilot && !shared) body=Buffer.from(body.toString().replace('<head>','<head><meta name="managed-cv" content="enabled">'));
    if (path === '/' && localModel) body = Buffer.from(body.toString().replace('<head>', '<head><meta name="local-cv-assist" content="enabled">'));
    if (file[0] === '../web/index.html' && indexPilot) {
      const boards = registry.map(({key,company,ats}) => ({key,company,ats}));
      const content = encodeURIComponent(JSON.stringify(boards));
      body = Buffer.from(body.toString().replace('<head>', '<head><meta name="de-index" content="'+content+'">'));
    }
    if (path === '/' && (shared || process.env.FIELDBOOK_DB || existsSync('fieldbook.sqlite'))) {
      body = Buffer.from(body.toString().replace('<head>', '<head><meta name="fieldbook-shared" content="1">'));
    }
    response.writeHead(200, {
      'Content-Type': path.startsWith('/e5-')?file[1]:`${file[1]}; charset=utf-8`,
      'Cache-Control': path.startsWith('/e5-')?'public, max-age=86400':'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': path==='/matcher/semantic.mjs'
        ? "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'"
        : `default-src 'self'; connect-src 'self' ${shared ? 'https://boards-api.greenhouse.io' : feedOrigins}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    response.writeHead(500).end('Could not read the app.');
  }
});

const port = Number(process.env.PORT ?? 4319);
server.listen(port, host, () => console.log(`Matchmappe at http://${host}:${server.address()['port']}`));
