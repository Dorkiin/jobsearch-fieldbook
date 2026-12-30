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
} finally {
  await browser.close();
}
