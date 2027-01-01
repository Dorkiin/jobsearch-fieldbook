import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { sandbox } from './executor.mjs';
import { examples } from '../../src/web/demo.mjs';

// The pilot starts before tailoring, unlike the landing page demo.
const pilotJob = { ...examples.jobs[0], application: '' };
const origin = 'https://fieldbook.invalid';
const demo = process.argv.includes('--demo') ? (await import('./report.mjs')).walkthrough() : null;
const boards = process.argv.includes('--boards') ?
  await (await import('./boards.mjs')).snapshots(process.argv.includes('--refresh')) : null;
const check = !!boards || !!demo || process.argv.includes('--check');
const beta = check || process.argv.includes('--beta');
const browser = await chromium.launch({ channel: 'chrome', headless: check });
const { submit, db } = sandbox(browser, beta ? ':memory:' : 'fictional-pilot.sqlite', demo?.capture, boards ?? []);
let unexpected = 0;
async function session(execute, simulate = false) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(5000);
  const context = page.context();
  await context.setOffline(true);
  await context.routeWebSocket('**/*', socket => { unexpected++; socket.close(); });
  page.on('pageerror', () => { unexpected++; });
  page.on('console', message => {
    if (/Robin|case7@|Example Studio|Linden Market/.test(message.text())) unexpected++;
  });
  const blocked = route => {
    unexpected++;
    return route.abort();
  };
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const source = boards?.find(board=>board.api===url.href);
    if (source && route.request().method()==='GET') return route.fulfill({
      json:source.questionnaire,headers:{'Access-Control-Allow-Origin':origin}
    });
    if (simulate && url.href === origin + '/api/cv-assist' && route.request().method() === 'POST') {
      const body = route.request().postDataJSON();
      const { consent, fragments, lines } = body;
      if (Object.keys(body).length !== 3 || !lines.every(Number.isInteger) || consent !== true || fragments.join('|') !== 'Analyst|2020|Vela AG|Built dashboards.' || lines.length !== 4)
        return blocked(route);
      return route.fulfill({ json: {references:['title','date','employer','achievement'].map((label,span)=>({label,span}))} });
    }
    if (url.pathname !== '/' && !/^\/(?:[a-z-]+\.mjs|styles\.css|domain\/[a-z-]+\.mjs|readers\/[a-z.]+\.mjs|assets\/[\w.-]+\.(?:svg|woff2))$/.test(url.pathname)) return blocked(route);
    if (url.search || route.request().method() !== 'GET' || url.origin !== origin || url.pathname.includes('..')) return blocked(route);
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    const base = ['/ui.mjs','/model.mjs'].includes(path) ? '.' : '../../dist/web';
    try {
      const file = new URL(base + path, import.meta.url);
      if (path === '/index.html') {
        const html = await readFile(file,'utf8');
        const meta = simulate ? '<meta name="local-cv-assist" content="enabled">' : '';
        return route.fulfill({contentType:'text/html',body:html.replace('<head>', '<head>'+meta),
          headers:{'Referrer-Policy':'no-referrer','Cache-Control':'no-store',
            'Content-Security-Policy':"default-src 'self'; connect-src " + (boards ? "https://boards-api.greenhouse.io" : simulate ? origin+"/api/cv-assist" : "'none'") + "; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
      }
      if (path === '/app.mjs') {
        return route.fulfill({ contentType: 'text/javascript', body: await readFile(file, 'utf8') + `
          import * as store from './workspace.mjs';
          import { render } from './actions.mjs';
          import { cvText, cvDocument } from './domain/matchmappe.mjs';
          import { confirmedQuestions } from './questions.mjs';
          import { answerFor } from './domain/answers.mjs';
          import { mount, privacy } from './ui.mjs';
          if (${beta}) privacy(store, window.endSession);
          mount(store, render, profile => cvText(cvDocument(profile)), window.submitMock, ${JSON.stringify(boards ?? pilotJob)}, answerFor, confirmedQuestions);
          document.title = 'Matchmappe · Fictional sandbox';
        ` });
      }
      return await route.fulfill({ path: fileURLToPath(file), ...(path.endsWith('.mjs') ? { contentType: 'text/javascript' } : {}) });
    } catch { return blocked(route); }
  });
  const localOnly = fn => ({ frame }, value) => {
    if (frame !== page.mainFrame() || new URL(frame.url()).origin !== origin) throw Error('Outside sandbox');
    return fn(value);
  };
  if (beta) await page.exposeBinding('endSession', localOnly(async () => {
    await context.clearCookies();
    await context.close();
  }));
  await page.exposeBinding('submitMock', localOnly(packet => execute(packet)));
  await page.addInitScript(data => {
    if (location.origin === 'https://fieldbook.invalid' && !localStorage.getItem('jobsearch-fieldbook.v1.personal'))
      localStorage.setItem('jobsearch-fieldbook.v1.personal', JSON.stringify(data));
  }, { profile: { ...examples.profile, cv: undefined, achievements: [] }, jobs: boards?.map(b=>b.job) ?? [pilotJob] });
  await page.goto(origin);
  return page;
}
try {
  const page = await session(submit);
  if (boards) {
    await (await import('./verify-boards.mjs')).verifyBoards(page,browser,boards,db,submit);
    if (unexpected) throw Error('Unexpected request, browser error or candidate log');
  } else if (demo) {
    const { verify } = await import('./verify.mjs');
    await page.setViewportSize({width:1280,height:900});
    const proof = await verify(page,browser,db,demo.capture);
    if (unexpected || !proof) throw Error('Demo verification failed');
    await demo.save(browser,proof);
  } else if (check) {
    const { verify, verifyPrivacy } = await import('./verify.mjs');
    const other = sandbox(browser, ':memory:');
    try {
      const second = await session(other.submit,true);
      await verify(page, browser, db);
      await verifyPrivacy(page, second);
      const fresh = await session(other.submit);
      if (await fresh.evaluate(()=>/Robin Example|backup.test|sandboxReceipt/.test(JSON.stringify(localStorage))))
        throw Error('Workspace survived erasure');
      await fresh.context().close();
      if (other.db.prepare('SELECT * FROM attempts').get()) throw Error('Cross-session attempt');
    } finally { other.db.close(); }
    if (unexpected) throw Error('Unexpected request, browser error or candidate log');
  } else await page.waitForEvent('close', { timeout: 0 });
} finally {
  db.close();
  await browser.close();
}
