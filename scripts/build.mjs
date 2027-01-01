import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';

import { readers } from '../src/server/readers.mjs';

const source = new URL('../src/', import.meta.url);
const destination = new URL('../dist/', import.meta.url);
await mkdir(destination, { recursive: true });
await rm(new URL('web/pilot-index.json',destination),{force:true});
for (const directory of ['web', 'domain', 'server']) {
  await cp(new URL(`${directory}/`, source), new URL(`${directory}/`, destination), { recursive: true });
}
await cp(new URL('domain/', source), new URL('web/domain/', destination), { recursive: true });

const read = path => readFile(new URL(path, source), 'utf8');
const [page, styles, app, demo, domain, listings, live] = await Promise.all([
  read('web/index.html'), read('web/styles.css'), read('web/app.mjs'),
  read('web/demo.mjs'), read('domain/matchmappe.mjs'), read('domain/listings.mjs'), read('web/live.mjs'),
]);
// Only these public deployment settings may be embedded in the hosted HTML.
const apiOrigin = process.env.MATCHMAPPE_API_ORIGIN;
const storagePrefix = process.env.MATCHMAPPE_STORAGE_PREFIX;
if (apiOrigin && !/^https:\/\/[a-z0-9.-]+$/.test(apiOrigin)) throw Error('Invalid listings origin');
if (storagePrefix && !/^[a-z0-9-]+\.v1\.$/.test(storagePrefix)) throw Error('Invalid storage prefix');
if (process.env.RENDER_SERVICE_TYPE === 'static_site' && (!apiOrigin || !storagePrefix)) {
  throw Error('Check the production API origin and storage prefix before deploying');
}
const settings = [
  apiOrigin && ['api-origin', apiOrigin],
  storagePrefix && ['storage-prefix', storagePrefix],
].filter(Boolean).map(([name,value]) => `<meta name="${name}" content="${value}">`).join('');
const configured = page.replace('<head>', '<head>' + settings);
const hostedPage = process.env.MATCHMAPPE_IMPORT_COUNTS !== 'off'
  ? configured.replace('<head>', '<head><meta name="import-counts" content="enabled">') : configured;
await writeFile(new URL('web/index.html', destination), hostedPage);
for (const route of ['app', 'about']) {
  await mkdir(new URL('web/' + route + '/', destination), { recursive: true });
  await writeFile(new URL('web/' + route + '/index.html', destination), hostedPage);
}
const moduleUrl = code => `data:text/javascript;charset=utf-8;base64,${Buffer.from(code).toString('base64')}`;

// The standalone file uses the same ES modules without loading another file or a server.
const moduleNames = {
  '../domain/diagnostics.mjs':'matchmappe-diagnostics',
  '../domain/pilot.mjs':'matchmappe-pilot',
  '../domain/qualifications.mjs': 'matchmappe-qualifications',
  '../domain/retail.mjs': 'matchmappe-retail',
  './rehearsal.mjs': 'matchmappe-rehearsal',
  './questions.mjs': 'matchmappe-questions',
  '../domain/answers.mjs': 'matchmappe-answers',
  '../domain/matchmappe.mjs': 'matchmappe-domain',
  '../domain/feeds.mjs': 'matchmappe-feeds',
  '../domain/listings.mjs': 'matchmappe-listings',
  '../domain/recommendations.mjs': 'matchmappe-recommendations',
  './import-dialog.mjs': 'matchmappe-import',
  '../domain/rewrite.mjs':'matchmappe-rewrite',
  './rewrite-dialog.mjs':'matchmappe-rewrite-dialog',
  './achievement-editor.mjs': 'matchmappe-achievement-editor',
  './decision-dialog.mjs': 'matchmappe-decision',
  './read-cv.mjs': 'matchmappe-reader',
  '../domain/import-cv.mjs': 'matchmappe-parser',
  './demo.mjs': 'matchmappe-demo',
  './workspace.mjs': 'matchmappe-workspace',
  './transfer.mjs': 'matchmappe-transfer',
  './session.mjs': 'matchmappe-session',
  './comparison.mjs': 'matchmappe-comparison',
  './views.mjs': 'matchmappe-views',
  './actions.mjs': 'matchmappe-actions',
  './live.mjs': 'matchmappe-live',
};
const inlineModule = code => moduleUrl(code.replace(/\bfrom '([^']+)'/g, (original, path) =>
  Object.hasOwn(moduleNames, path) ? `from '${moduleNames[path]}'` : original));
const imports = {
  'matchmappe-diagnostics':moduleUrl(await read('domain/diagnostics.mjs')),
  'matchmappe-pilot':moduleUrl(await read('domain/pilot.mjs')),
  'matchmappe-qualifications': inlineModule(await read('domain/qualifications.mjs')),
  'matchmappe-recommendations': inlineModule(await read('domain/recommendations.mjs')),
  'matchmappe-retail': inlineModule(await read('domain/retail.mjs')),
  'matchmappe-rehearsal': inlineModule(await read('web/rehearsal.mjs')),
  'matchmappe-questions': inlineModule(await read('web/questions.mjs')),
  'matchmappe-answers': inlineModule(await read('domain/answers.mjs')),
  'matchmappe-import': inlineModule(await read('web/import-dialog.mjs')),
  'matchmappe-rewrite': inlineModule(await read('domain/rewrite.mjs')),
  'matchmappe-rewrite-dialog': inlineModule(await read('web/rewrite-dialog.mjs')),
  'matchmappe-achievement-editor': inlineModule(await read('web/achievement-editor.mjs')),
  'matchmappe-decision': inlineModule(await read('web/decision-dialog.mjs')),
  'matchmappe-parser': inlineModule(await read('domain/import-cv.mjs')),
  'matchmappe-reader': inlineModule((await read('web/read-cv.mjs')).replace("'./readers/'", "'matchmappe-reader-'")),
  'matchmappe-feeds': inlineModule(await read('domain/feeds.mjs')),
  'matchmappe-actions': inlineModule(await read('web/actions.mjs')),
  'matchmappe-views': inlineModule(await read('web/views.mjs')),
  'matchmappe-session': inlineModule(await read('web/session.mjs')),
  'matchmappe-comparison': inlineModule(await read('web/comparison.mjs')),
  'matchmappe-workspace': inlineModule(await read('web/workspace.mjs')),
  'matchmappe-transfer': inlineModule(await read('web/transfer.mjs')),
  'matchmappe-domain': moduleUrl(domain), 'matchmappe-listings': moduleUrl(listings),
  'matchmappe-demo': inlineModule(demo), 'matchmappe-live': inlineModule(live), 'matchmappe-app': inlineModule(app),
};
await mkdir(new URL('web/readers/', destination), { recursive: true });
const notices = [];
for (const [file, path] of Object.entries(readers)) {
  const bytes = await readFile(new URL('../node_modules/' + path, import.meta.url));
  await writeFile(new URL('web/readers/' + file, destination), bytes);
  if (file.endsWith('.mjs')) imports['matchmappe-reader-' + file] = moduleUrl(bytes);
  else notices.push(path + '\n' + bytes.toString());
}
// Inline the same local artwork and fonts for the offline build.
const embedded = new Map();
for (const [path] of (page + styles).matchAll(/\/assets\/[\w.-]+/g)) {
  const bytes = await readFile(new URL('web' + path, source));
  const mime = path.endsWith('.woff2') ? 'font/woff2' : 'image/svg+xml';
  embedded.set(path, `data:${mime};base64,${bytes.toString('base64')}`);
}
const standalone = page
  .replace('</body>', () => '<!-- ' + notices.join('\n').replaceAll('--', '- -') + ' -->\n</body>')
  .replace('<link rel="stylesheet" href="/styles.css">', () => `<style>\n${styles}\n</style>`)
  .replace('<script type="module" src="/app.mjs"></script>', () =>
    `<script type="importmap">${JSON.stringify({ imports })}</script>\n    <script type="module">import 'matchmappe-app';</script>`)
  .replace(/\/assets\/[\w.-]+/g, path => embedded.get(path) ?? path);
if (standalone.includes('/assets/')) throw new Error('Unembedded asset in standalone file');

await writeFile(new URL('Matchmappe.html', destination), standalone);
if (process.env.MATCHMAPPE_CATALOG !== 'off') await import('./install-catalog.mjs');
if (apiOrigin && process.env.MATCHMAPPE_PERSONAL !== 'off') {
  await import('./semantic-assets.mjs');
}
console.log('Built Matchmappe in dist/. Open dist/Matchmappe.html without a server.');
