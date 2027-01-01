import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { readFile } from 'node:fs/promises';

const safari = process.argv.includes('--webkit');
const browser = safari ? await webkit.launch() : await chromium.launch({ channel: 'chrome' });
try {
  const html = await readFile(new URL('../dist/Matchmappe.html', import.meta.url), 'utf8');
  for (const width of [320, 390, 430]) {
    const page = await browser.newPage({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort());
    await page.addInitScript(() => {
      if (location.protocol !== 'https:') return;
      const job = { company: 'Example', role: 'Senior Analytics Engineer, Business Intelligence and Self-Service Reporting', feedId: 'example',
        languageEvidence: 'confirmed', url: 'https://example.com/job', employment: 'Full-time' };
      localStorage.setItem('jobsearch-fieldbook.v1.live-feeds', JSON.stringify({ example: { jobs: [job], checkedAt: new Date() } }));
    });
    await page.goto('https://fieldbook.test/');
    async function check(screen) {
      const layout = await page.evaluate(() => {
        const content = document.querySelector('dialog[open]') ?? document.documentElement;
        return [...content.querySelectorAll('input,select,textarea,button,summary,a.button')].filter(el => {
          const box = el.getBoundingClientRect();
          return box.width && (box.right > innerWidth + 1 || box.left < -1 ||
            (el.matches('select,textarea,input:not([type=checkbox])') && parseFloat(getComputedStyle(el).fontSize) < 16));
        }).map(el => el.outerHTML.slice(0, 100));
      });
      assert.deepEqual(layout, [], width + ' ' + screen + ' ' + layout.join(', '));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), width + ' ' + screen);
    }
    const tap = selector => page.locator(selector).first().tap();
    const action = id => tap('[data-action="' + id + '"]');
    await page.locator('.welcome-hero').waitFor();
    await check('first visit');
    await action('import-cv');
    await tap('.cv-import summary');
    const paste=page.locator('.cv-import textarea');
    assert.ok(await paste.isVisible());
    await paste.fill('Alex Example\nExperience\nArchitect | Studio | 2024');
    await tap('.cv-import [data-map]');
    await page.locator('.import-paper').waitFor({state:'attached'});
    if(await page.locator('[data-reviewed]').isVisible()) await tap('[data-reviewed]');
    await tap('.cv-import [data-confirm]');
    await page.locator('.welcome-preferences').waitFor();
    await check('first search');
    await page.locator('#recommendation-form [name=roles]').fill('Analytics Engineer');
    await tap('#recommendation-form [type=submit]');
    await page.locator('#recommendation-results').waitFor();
    await tap('.about-link');
    await check('home after search');
    await action('workspace');
    await tap('nav [data-view=discover]');
    assert.match(await page.locator('#recommendation-results + p').innerText(), /Analytics Engineer/);
    await action('clear-recommendations');
    await tap('nav [data-view=profile]');
    await action('paste-cv');
    await page.locator('#master-cv-text').fill('Built SQL dashboards');
    await tap('#master-cv-form button');
    await check('editor');
    await tap('.cv-achievements summary');
    const input = page.locator('#evidence-form textarea');
    await input.fill('Built SQL dashboards');
    await tap('#evidence-form button');
    assert.ok(await input.isVisible());
    assert.equal(await input.inputValue(), '');
    assert.ok(await input.evaluate(el => el === document.activeElement));
    for (const section of ['preview', 'checks', 'match', 'letter', 'answers', 'master']) {
      await tap('.cv-tabs [data-cv-section=' + section + ']');
      await check(section);
    }
    await tap('nav [data-view=discover]');
    await action('filters');
    assert.ok(await page.locator('.advanced-filters').isVisible());
    await check('filters');
    await page.locator('#live-filter-form [name=sort]').selectOption('highest');
    await tap('.mobile-results');
    assert.equal(await page.locator('.advanced-filters').isVisible(), false);
    const result = page.locator('[data-live-option]').first();
    assert.equal(await result.getAttribute('aria-current'), null);
    const fill = el => getComputedStyle(el).backgroundColor;
    const selectedFill = await page.locator('.nav-button.current').evaluate(fill);
    assert.notEqual(await result.evaluate(fill), selectedFill);
    await tap('[data-live-option]');
    await check('listing');
    await action('back-to-live-list');
    assert.equal(await result.getAttribute('aria-current'), 'true');
    assert.ok(await result.evaluate(el => el === document.activeElement));
    assert.equal(await result.evaluate(fill), selectedFill);
    await tap('[data-live-option]');
    await tap('[data-save-live]');
    await check('saved');
    await action('back-to-results');
    await tap('nav [data-view=jobs]');
    const trackerFilter = page.locator('[data-action=tracker-filters]');
    assert.equal(await trackerFilter.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('#tracker-filters').isVisible(), false);
    assert.ok((await page.locator('.table-job').boundingBox())?.y < 300, width + ' first saved job');
    await trackerFilter.tap();
    assert.equal(await trackerFilter.getAttribute('aria-expanded'), 'true');
    await check('tracker filters');
    await page.locator('#mobile-sort').selectOption('company:true');
    await tap('[data-stage-filter=Saved]');
    assert.equal(await page.locator('[data-stage-filter=Saved]').getAttribute('aria-pressed'), 'true');
    await trackerFilter.tap();
    assert.equal(await page.locator('#tracker-filters').isVisible(), false);
    assert.match(await trackerFilter.innerText(), /Filter \(1\)/);
    assert.equal(await page.locator('.table-job').count(), 1);
    await check('tracker');
    assert.equal(await page.locator('.table-wrap').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    for (const section of ['people', 'companies']) {
      await tap('[data-tracker-section=' + section + ']');
      await action('add-directory');
      await check(section);
      await action('cancel-directory');
    }
    await tap('[data-tracker-section=jobs]');
    await action('add');
    await check('dialog');
    await tap('dialog [data-action=cancel]');
    await tap('[data-job]');
    for (const panel of ['overview', 'application', 'apply', 'interview']) {
      await tap('.job-steps [data-panel=' + panel + ']');
      assert.equal(await page.locator('.job-steps [aria-current=step]').evaluate(fill), selectedFill);
      await check(panel);
      if (panel === 'application') {
        const draft = page.getByLabel('CV draft');
        await action('use-master-cv');
        await tap('.application-reference > summary');
        await page.locator('select[name=proof]').selectOption({ label: 'Built SQL dashboards' });
        await action('draft');
        assert.equal(await draft.inputValue(), 'Alex Example\n\nExperience\nArchitect · Studio\n2024\n\nBuilt SQL dashboards');
        assert.equal(await draft.evaluate(el => el instanceof HTMLTextAreaElement && el.value.slice(el.selectionStart, el.selectionEnd)), 'Built SQL dashboards');
        await tap('.step-actions [data-panel=apply]');
        assert.ok(await draft.isVisible());
        const claim = page.locator('[name=claimChecked]');
        await claim.check();
        await draft.fill('Mobile draft');
        assert.equal(await claim.isChecked(), false);
        await tap('.job-steps [data-panel=apply]');
        assert.ok(await draft.isVisible());
        await claim.check();
        await tap('.step-actions [data-panel=apply]');
        assert.ok(await page.locator('#submitted-form').isVisible());
      }
    }
    await action('review-practice-brief');
    await check('brief');
    await tap('dialog [data-action=cancel]');
    await action('back-to-list');
    await page.reload();
    await tap('nav [data-view=profile]');
    assert.equal(await page.locator('#master-cv-text').inputValue(), 'Built SQL dashboards');
    await tap('[data-cv-section=letter]');
    await page.locator('#letter-job').selectOption({ index: 1 });
    await page.locator('[name=letterWhy]').fill('Build useful reports');
    await page.locator('[name=letterProof]').fill('Built SQL dashboards');
    await action('draft-cover');
    assert.match(await page.locator('[name=coverLetter]').inputValue(), /Built SQL dashboards/);
    await check('cover letter');
    await tap('[data-cv-section=match]');
    await tap('[data-match-job]');
    await check('job match');
    await tap('nav [data-view=jobs]');
    await tap('[data-job]');
    await tap('.job-steps [data-panel=application]');
    assert.equal(await page.getByLabel('CV draft').inputValue(), 'Mobile draft');
    await page.setViewportSize({ width: 800, height: width });
    await check('landscape');
    assert.deepEqual(errors, []);
    await page.close();
    console.log(safari ? 'WebKit' : 'Chrome', width, 'passed');
  }
} finally {
  await browser.close();
}
