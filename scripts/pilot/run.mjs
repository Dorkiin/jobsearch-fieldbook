import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { sandbox } from './executor.mjs';
import { examples } from '../../src/web/demo.mjs';

const origin = 'https://fieldbook.invalid';
const check = process.argv.includes('--check');
const browser = await chromium.launch({ channel: 'chrome', headless: check });
const { submit, db } = sandbox(browser, check ? ':memory:' : 'fictional-pilot.sqlite');
try {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => console.error(error));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || url.pathname.includes('..') || !/^\/[a-zA-Z0-9._/-]*$/.test(url.pathname)) return route.abort();
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    const base = ['/ui.mjs','/model.mjs'].includes(path) ? '.' : '../../dist/web';
    try {
      const file = new URL(base + path, import.meta.url);
      if (path === '/app.mjs') {
        return route.fulfill({ contentType: 'text/javascript', body: await readFile(file, 'utf8') + `
          import * as store from './workspace.mjs';
          import { render } from './actions.mjs';
          import { cvText, cvDocument } from './domain/fieldbook.mjs';
          import { mount } from './ui.mjs';
          mount(store, render, profile => cvText(cvDocument(profile)), window.submitMock, ${JSON.stringify(examples.jobs[0])});
          document.title = 'Fieldbook · Fictional sandbox';
        ` });
      }
      return await route.fulfill({ path: fileURLToPath(file), ...(path.endsWith('.mjs') ? { contentType: 'text/javascript' } : {}) });
    } catch { return route.abort(); }
  });
  const localOnly = fn => ({ frame }, value) => {
    if (frame !== page.mainFrame() || frame.url() !== origin + '/') throw Error('Outside sandbox');
    return fn(value);
  };
  await page.exposeBinding('submitMock', localOnly(packet => submit(packet)));
  await page.addInitScript(data => {
    if (location.origin === 'https://fieldbook.invalid' && !localStorage.getItem('jobsearch-fieldbook.v1.personal'))
      localStorage.setItem('jobsearch-fieldbook.v1.personal', JSON.stringify(data));
  }, { profile: { ...examples.profile, achievements: [] }, jobs: [examples.jobs[0]] });
  await page.goto(origin);
  if (check) {
    const { verify } = await import('./verify.mjs');
    await verify(page, browser, db);
  } else await page.waitForEvent('close', { timeout: 0 });
} finally {
  db.close();
  await browser.close();
}
