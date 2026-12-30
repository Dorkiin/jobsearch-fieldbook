import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  const button = name => page.getByRole('button', { name, exact: true });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { document.title = JSON.stringify(text); } } });
    const job = { id: 'one', role: 'Designer', company: 'think-cell', stage: 'Saved', application: 'Actual draft', proof: 'example' };
    localStorage.setItem('jobsearch-fieldbook.v1.personal', JSON.stringify({
      profile: { roles: '', achievements: [{ id: 'example', text: 'Built reports' }] }, jobs: [job, { ...job, id: 'two', role: 'Artist', company: 'THINK-CELL' }],
    }));
    const jobs = ['Designer', 'Analyst'].map(role => ({ ...job, role, feedId: role, languageEvidence: 'confirmed' }));
    localStorage.setItem('jobsearch-fieldbook.v1.live-feeds', JSON.stringify({ thinkcell: { jobs, checkedAt: new Date() } }));
  });
  await page.goto(new URL('../dist/Fieldbook.html', import.meta.url).href);
  await page.locator('nav [data-view="discover"]').first().click();
  await page.locator('#live-query').fill('analyst');
  assert.equal(await page.locator('[data-live-option]').count(), 1);
  assert.match(await page.locator('#live-status').innerText(), /1 job /);
  await button('Tracker').click();
  await button('Designer').click();
  await button('Tailor CV').click();
  await button('Insert achievement').click();
  assert.equal(await page.getByLabel('CV draft').inputValue(), 'Actual draft\n\nBuilt reports');
  await button('Copy draft').click();
  const copied = JSON.parse(await page.title());
  await button('Interview prep').click();
  await page.locator('#interview-round').selectOption('Technical');
  const matched = await page.getByText('2 reports matched from the saved index').count();
  await button('Tracker').click();
  await button('People').click();
  for (const company of ['First', 'Second']) {
    await button('Add a person').click();
    await page.locator('#directory-form [name=name]').fill('Alex');
    await page.locator('#directory-form [name=company]').fill(company);
    await button('Save person').click();
  }
  const people = await page.locator('.directory-list li').count();
  assert.deepEqual({ copied, matched, people }, { copied: 'Actual draft\n\nBuilt reports', matched: 1, people: 2 });
  await button('Companies').click();
  assert.equal(await page.locator('.directory-list li').count(), 1);
  assert.equal(await page.locator('.directory-list [data-job]').count(), 2);

  const empty = await browser.newPage();
  await empty.goto(page.url());
  await empty.locator('[data-view=jobs]').first().click();
  await empty.locator('[data-action=demo]').click();
  await empty.evaluate(() => localStorage.setItem('jobsearch-fieldbook.v1.personal', JSON.stringify({
    profile: { roles: '', achievements: [] }, jobs: [{ id: 'saved', company: 'A', role: 'B', url: 'https://example.com/job' }],
  })));
  await empty.locator('[data-action=add]').click();
  const form = empty.locator('#job-form');
  await form.locator('[name=company]').fill('A');
  await form.locator('[name=role]').fill('B');
  await form.locator('[name=url]').fill('https://example.com/job');
  await form.locator('[name=location]').fill('Berlin');
  await form.locator('[type=submit]').click();
  await empty.getByText(/You already saved/).waitFor();
  await form.locator('[data-action=cancel]').last().click();
  await empty.locator('[data-tracker-section=people]').click();
  assert.equal(await empty.locator('.workspace-note').count(), 1);
  const recovery = await browser.newPage();
  recovery.setDefaultTimeout(3000);
  await recovery.addInitScript(() => {
    window.fetch = () => new Promise(resolve => document.addEventListener('release', () => resolve(new Response('[]')), { once: true }));
    const key = 'jobsearch-fieldbook.v1.personal';
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({
        profile: { roles: '', achievements: [] },
        jobs: [null, { id: 'keep', role: 'Developer', company: 'Company', stage: 'Saved' }],
      }));
      localStorage.setItem('jobsearch-fieldbook.v1.live-feeds', JSON.stringify({ broken: { checkedAt: new Date() } }));
    }
  });
  await recovery.goto(page.url());
  await recovery.locator('[data-view=jobs]').first().click();
  await recovery.getByRole('button', { name: 'Developer' }).waitFor();
  await recovery.locator('[data-view=discover]').first().click();
  await recovery.locator('.advanced-filters summary').click();
  const terms = recovery.locator('[name=include]');
  await terms.fill('unfinished');
  await recovery.evaluate(() => document.dispatchEvent(new Event('release')));
  await recovery.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
  assert.equal(await terms.inputValue(), 'unfinished');
  assert.ok(await terms.evaluate(input => document.activeElement === input));
  await recovery.locator('[data-view=profile]').first().click();
  const name = recovery.locator('[data-cv-profile=name]');
  await name.pressSequentially('Persist me');
  await recovery.reload();
  assert.equal(await name.inputValue(), 'Persist me');
  await recovery.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('quota'); }; });
  await name.fill('Unsaved');
  await recovery.getByText(/changes could not be saved/i).first().waitFor();
} finally {
  await browser.close();
}
