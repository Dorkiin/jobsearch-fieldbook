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
const hostedPage = process.env.FIELDBOOK_IMPORT_COUNTS !== 'off'
  ? page.replace('<head>', '<head><meta name="import-counts" content="enabled">') : page;
await writeFile(new URL('web/index.html', destination), hostedPage);
for (const route of ['app', 'about']) {
  await mkdir(new URL('web/' + route + '/', destination), { recursive: true });
  await writeFile(new URL('web/' + route + '/index.html', destination), hostedPage);
}
const moduleUrl = code => `data:text/javascript;charset=utf-8;base64,${Buffer.from(code).toString('base64')}`;

// The standalone file uses the same ES modules without loading another file or a server.
const moduleNames = {
  '../domain/diagnostics.mjs':'fieldbook-diagnostics',
  '../domain/pilot.mjs':'fieldbook-pilot',
  '../domain/qualifications.mjs': 'fieldbook-qualifications',
  '../domain/retail.mjs': 'fieldbook-retail',
  './rehearsal.mjs': 'fieldbook-rehearsal',
  './questions.mjs': 'fieldbook-questions',
  '../domain/answers.mjs': 'fieldbook-answers',
  '../domain/matchmappe.mjs': 'fieldbook-domain',
  '../domain/feeds.mjs': 'fieldbook-feeds',
  '../domain/listings.mjs': 'fieldbook-listings',
  '../domain/recommendations.mjs': 'fieldbook-recommendations',
  './import-dialog.mjs': 'fieldbook-import',
  '../domain/rewrite.mjs':'fieldbook-rewrite',
  './rewrite-dialog.mjs':'fieldbook-rewrite-dialog',
  './achievement-editor.mjs': 'fieldbook-achievement-editor',
  './decision-dialog.mjs': 'fieldbook-decision',
  './read-cv.mjs': 'fieldbook-reader',
  '../domain/import-cv.mjs': 'fieldbook-parser',
  './demo.mjs': 'fieldbook-demo',
  './workspace.mjs': 'fieldbook-workspace',
  './transfer.mjs': 'fieldbook-transfer',
  './session.mjs': 'fieldbook-session',
  './comparison.mjs': 'fieldbook-comparison',
  './views.mjs': 'fieldbook-views',
  './actions.mjs': 'fieldbook-actions',
  './live.mjs': 'fieldbook-live',
};
const inlineModule = code => moduleUrl(code.replace(/\bfrom '([^']+)'/g, (original, path) =>
  Object.hasOwn(moduleNames, path) ? `from '${moduleNames[path]}'` : original));
const imports = {
  'fieldbook-diagnostics':moduleUrl(await read('domain/diagnostics.mjs')),
  'fieldbook-pilot':moduleUrl(await read('domain/pilot.mjs')),
  'fieldbook-qualifications': inlineModule(await read('domain/qualifications.mjs')),
  'fieldbook-recommendations': inlineModule(await read('domain/recommendations.mjs')),
  'fieldbook-retail': inlineModule(await read('domain/retail.mjs')),
  'fieldbook-rehearsal': inlineModule(await read('web/rehearsal.mjs')),
  'fieldbook-questions': inlineModule(await read('web/questions.mjs')),
  'fieldbook-answers': inlineModule(await read('domain/answers.mjs')),
  'fieldbook-import': inlineModule(await read('web/import-dialog.mjs')),
  'fieldbook-rewrite': inlineModule(await read('domain/rewrite.mjs')),
  'fieldbook-rewrite-dialog': inlineModule(await read('web/rewrite-dialog.mjs')),
  'fieldbook-achievement-editor': inlineModule(await read('web/achievement-editor.mjs')),
  'fieldbook-decision': inlineModule(await read('web/decision-dialog.mjs')),
  'fieldbook-parser': inlineModule(await read('domain/import-cv.mjs')),
  'fieldbook-reader': inlineModule((await read('web/read-cv.mjs')).replace("'./readers/'", "'fieldbook-reader-'")),
  'fieldbook-feeds': inlineModule(await read('domain/feeds.mjs')),
  'fieldbook-actions': inlineModule(await read('web/actions.mjs')),
  'fieldbook-views': inlineModule(await read('web/views.mjs')),
  'fieldbook-session': inlineModule(await read('web/session.mjs')),
  'fieldbook-comparison': inlineModule(await read('web/comparison.mjs')),
  'fieldbook-workspace': inlineModule(await read('web/workspace.mjs')),
  'fieldbook-transfer': inlineModule(await read('web/transfer.mjs')),
  'fieldbook-domain': moduleUrl(domain), 'fieldbook-listings': moduleUrl(listings),
  'fieldbook-demo': inlineModule(demo), 'fieldbook-live': inlineModule(live), 'fieldbook-app': inlineModule(app),
};
await mkdir(new URL('web/readers/', destination), { recursive: true });
const notices = [];
for (const [file, path] of Object.entries(readers)) {
  const bytes = await readFile(new URL('../node_modules/' + path, import.meta.url));
  await writeFile(new URL('web/readers/' + file, destination), bytes);
  if (file.endsWith('.mjs')) imports['fieldbook-reader-' + file] = moduleUrl(bytes);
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
    `<script type="importmap">${JSON.stringify({ imports })}</script>\n    <script type="module">import 'fieldbook-app';</script>`)
  .replace(/\/assets\/[\w.-]+/g, path => embedded.get(path) ?? path);
if (standalone.includes('/assets/')) throw new Error('Unembedded asset in standalone file');

await writeFile(new URL('Matchmappe.html', destination), standalone);
if (process.env.FIELDBOOK_CATALOG !== 'off') await import('./install-catalog.mjs');
if (process.env.RENDER_SERVICE_NAME === 'jobsearch-fieldbook' && process.env.FIELDBOOK_PERSONAL !== 'off') {
  await import('./semantic-assets.mjs');
}
console.log('Built Matchmappe in dist/. Open dist/Matchmappe.html without a server.');
