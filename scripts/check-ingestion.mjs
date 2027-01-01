import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { feeds } from '../src/domain/feeds.mjs';

const remote = process.env.MATCHMAPPE_STAGING_URL;
const server = remote ? null : spawn(process.execPath, ['dist/server/main.mjs'], { env: { ...process.env, PORT: '0' } });
try {
  const base = remote || String((await once(server.stdout, 'data'))[0]).trim().split(' ').pop();
  const endpoint = (process.env.MATCHMAPPE_LISTINGS_ORIGIN || base) + '/api/listings';
  async function snapshot(response) {
    assert.equal(response.status(), 200, 'Expected shared listings');
    const entries = await response.json();
    assert.equal(entries.length, feeds.length);
    return entries.flatMap(entry => entry.jobs.map(job => ({ ...job, stale: entry.stale })));
  }
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const external = [];
    await page.route('**/*', route => {
      if (route.request().url().startsWith(base + '/') || route.request().url() === endpoint) return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    await page.goto(base + '/app');
    const loaded = page.waitForResponse(endpoint);
    await page.locator('nav [data-view=discover]').first().click();
    const jobs = await snapshot(await loaded);
    assert.ok(jobs.length, 'Expected populated pilot database');
    await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
    const results = page.locator('[data-live-option]');
    assert.equal(await results.count(), Math.min(100, jobs.filter(job => job.segment || job.nationwide || job.languageEvidence === 'confirmed').length));
    await page.locator('[aria-controls=extra-filters]').click();
    await page.locator('#live-unconfirmed').check();
    assert.equal(await results.count(), Math.min(100, jobs.length));
    if (jobs.length > 100) {
      const first = await results.first().getAttribute('data-live-option');
      await page.locator('[data-live-page="1"]').click();
      assert.equal(await results.count(), Math.min(100, jobs.length - 100));
      assert.notEqual(await results.first().getAttribute('data-live-option'), first);
      await page.locator('[data-live-page="0"]').click();
      assert.equal(await results.first().getAttribute('data-live-option'), first);
    }
    console.log(await page.locator('#live-status').innerText());
    const refresh = page.locator('[data-action=refresh-live]');
    const repeat = page.waitForResponse(endpoint);
    await refresh.click();
    const refreshed = await snapshot(await repeat);
    await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
    assert.equal(await results.count(), Math.min(100, refreshed.length));
    for (const status of [503, 404]) {
      await page.route('**/api/listings', route => route.fulfill({ status }), { times: 1 });
      await refresh.click();
      await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
      await page.locator('.live-detail').getByText(/Last seen/).waitFor();
      assert.equal(await results.count(), Math.min(100, refreshed.length));
      assert.match(await results.first().innerText(), /Stale/);
    }
    const restored = page.waitForResponse(endpoint);
    await refresh.click();
    const latest = await snapshot(await restored);
    await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
    assert.equal(await results.count(), Math.min(100, latest.length));
    assert.equal(await results.getByText(/Stale/).count(), latest.slice(0,100).filter(job =>
      job.stale).length);
    assert.deepEqual(external, []);
    console.log('Retained all results during outage. No browser requests to employers.');
  } finally { await browser.close(); }
} finally { server?.kill(); }
