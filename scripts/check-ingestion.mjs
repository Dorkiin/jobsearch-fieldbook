import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { feeds } from '../src/domain/feeds.mjs';

const server = spawn(process.execPath, ['dist/server/main.mjs'], { env: { ...process.env, PORT: '0' } });
try {
  const [line] = await once(server.stdout, 'data');
  const base = String(line).trim().split(' ').pop();
  const response = await fetch(base + '/api/listings');
  assert.equal(response.status, 200, 'Run npm run ingest first');
  const entries = await response.json();
  assert.equal(entries.length, feeds.length);
  const jobs = entries.flatMap(entry => entry.jobs);
  assert.ok(jobs.length, 'Expected populated pilot database');
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const external = [];
    await page.route('**/*', route => {
      if (route.request().url().startsWith(base + '/')) return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    await page.goto(base);
    const loaded = page.waitForResponse(base + '/api/listings');
    await page.locator('nav [data-view=discover]').first().click();
    await loaded;
    await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
    const results = page.locator('[data-live-option]');
    assert.equal(await results.count(), jobs.filter(job => job.languageEvidence === 'confirmed').length);
    await page.locator('[aria-controls=extra-filters]').click();
    await page.locator('#live-unconfirmed').check();
    assert.equal(await results.count(), jobs.length);
    console.log(await page.locator('#live-status').innerText());
    await page.route('**/api/listings', route => route.fulfill({ status: 503 }));
    await page.locator('[data-action=refresh-live]').click();
    await page.locator('.live-detail').getByText(/Last seen/).waitFor();
    assert.equal(await results.count(), jobs.length);
    assert.deepEqual(external, []);
    console.log('Retained all results during outage. No browser requests to employers.');
  } finally { await browser.close(); }
} finally { server.kill(); }
