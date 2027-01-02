import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { feeds } from '../src/domain/feeds.mjs';

const job = (feedId, role, location, employment, contract, posting) => ({
  feedId, role, company: 'Example employer', location, employment, contract, posting,
  url: 'https://example.org/' + feedId, nationwide: true,
});
const sample = [
  { ...job('embedded', 'Embedded Systems Intern', 'Dresden', 'Full-time', 'Internship', 'Develop firmware in C++ on Linux.'), applicationRoute: 'Unverified', requisition: 'sample' },
  job('hr', 'People Partner Intern', 'Dresden', 'Full-time', 'Internship', 'Our team is embedded in the business.'),
  job('test', 'Test Infrastructure Intern', 'Wuerselen', 'Part-time', 'Internship', 'Use Python for hardware testing and test automation.'),
  { ...job('student', 'Working Student Firmware', 'Dresden', 'Part-time', 'Working student', 'Develop firmware in C++.'),
    mustHaves: 'Experience with infrastructure as code' },
  job('graduate', 'Embedded Systems Engineer', 'Dresden', 'Full-time', '', 'Develop firmware in C++.'),
  job('senior','Senior Firmware Developer','Dresden','Full-time','','Develop firmware.'),
  job('accounting', 'Accounting Intern', 'Dresden', 'Full-time', 'Internship', 'Prepare tax documents.'),
  { ...job('stale', 'Embedded Test Engineering Intern', 'Dresden', 'Full-time', 'Internship', 'C++, firmware, Linux'), stale: true },
];
const live = process.argv.includes('--live');
if (live && !process.env.MATCHMAPPE_API_ORIGIN) throw Error('Set MATCHMAPPE_API_ORIGIN for live listings');
const entries = live
  ? await (await fetch(new URL('/api/listings', process.env.MATCHMAPPE_API_ORIGIN))).json()
  : [{ key: 'amazon-de', checkedAt: new Date().toISOString(), jobs: sample }];
const browser = await chromium.launch({ channel: 'chrome' });
const server = spawn(process.execPath, ['main.mjs'], {
  cwd: new URL('../dist/server/', import.meta.url),
  env: { ...process.env, PORT: '0', MATCHMAPPE_DB: '', MATCHMAPPE_SCHEDULE: '0' },
});
try {
  const [line] = await once(server.stdout, 'data');
  const base = String(line).trim().split(' ').pop();
  const writer = await browser.newPage();
  await writer.setContent('<pre>' + [
    'Robin Example', 'Dresden, Germany', 'Summary',
    'Electrical engineering master’s student seeking an engineering internship.',
    'Education', 'MSc Electrical Engineering | Example University | 2025 - Present',
    'Projects', 'Embedded Systems Laboratory', 'Example University', 'Documented the project for incoming students.', 'Built microcontroller firmware in C++ on Linux.',
    'Implemented hardware test automation with Python and benchmarked an FPGA.',
    'Skills', 'C++, Python, Embedded systems, Linux, Firmware, FPGA',
  ].join('\n') + '</pre>');
  const buffer = await writer.pdf();
  await writer.close();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(7000);
  const listings = new Set(feeds.map(feed => feed.key));
  assert.ok(entries.every(entry => listings.has(entry.key)));
  const outside = [];
  await page.route('**/*', route => {
    const request = route.request();
    if (request.url() === base + '/api/listings') {
      assert.equal(request.method(), 'GET');
      assert.equal(request.postData(), null);
      return route.fulfill({ json: entries });
    }
    if (request.url().startsWith(base + '/') || request.url().startsWith('blob:')) return route.continue();
    outside.push(new URL(request.url()).origin);
    return route.abort();
  });
  // Local fixture only. No model download, employer submission or provider request.
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, 'LanguageModel', { configurable: true, value: {
      availability: async () => 'available',
      create: async () => ({ prompt: async () => '[0]', destroy() {} }),
    } });
  });
  await page.goto(base);
  await page.getByRole('button', { name: 'Start with my CV', exact: true }).click();
  await page.locator('.cv-import input[type=file]').setInputFiles({ name: 'Engineering.pdf', mimeType: 'application/pdf', buffer });
  const review = page.locator('.cv-import');
  await review.locator('.import-paper').waitFor();
  if (await review.locator('[data-reviewed]').isVisible()) await review.locator('[data-reviewed]').check();
  await review.getByRole('button', { name: 'Confirm import' }).click();
  const form = page.locator('#recommendation-form');
  const roles = form.getByLabel(/Target roles/);
  assert.match(await roles.inputValue(), /Electrical engineering/);
  assert.match(await roles.inputValue(), /Embedded systems/);
  assert.match(await roles.inputValue(), /Test engineering/);
  assert.match(await roles.inputValue(), /Semiconductor engineering/);
  assert.equal(await form.getByLabel('Employment type').inputValue(), 'Any employment type');
  // The dialog detaches on the asynchronous close event, after the form renders.
  await page.locator('.cv-builder').waitFor({state:'detached',timeout:5000});
  assert.equal(await page.locator('.cv-builder').count(),0);
  await page.getByRole('button',{name:'Edit my CV instead'}).click();
  await page.locator('[data-cv-section=answers]').click();
  const firstName = page.locator('.answer-row[data-key=first_name]');
  assert.equal(await firstName.locator('[data-answer]').inputValue(), 'Robin');
  assert.match(await firstName.innerText(), /Prefilled from your CV/);
  assert.equal(await firstName.locator('[data-confirm-answer]').isChecked(), false);
  await firstName.locator('[data-confirm-answer]').check();
  await firstName.locator('[data-answer]').fill('Robin A');
  assert.equal(await firstName.locator('[data-confirm-answer]').isChecked(), false);
  assert.equal(await firstName.locator('[data-prefill]').count(), 0);
  await page.locator('nav [data-view=discover]').click();
  await page.locator('[data-action=setup-recommendations]').click();
  assert.match(await roles.inputValue(), /Embedded systems/);
  assert.equal(await form.getByLabel('Location in Germany').inputValue(), '');
  await form.getByLabel('Employment type').selectOption('Internship');
  await form.getByRole('button', { name: 'Find matching jobs' }).click();
  await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
  const rows = page.locator('[data-live-option]');
  const ids = await rows.evaluateAll(items => items.map(item => item.getAttribute('data-live-option')));
  console.log(ids.length, 'recommended internships');
  if (live) {
    for (const id of ['10615428', '10631868', 'JR2030593', 'JR2030743']) {
      assert.equal(ids.filter(row => row?.includes('%3A' + id + ':')).length, 1, id);
      console.log(id, 'rank', ids.findIndex(row => row?.includes('%3A' + id + ':')) + 1);
    }
  } else {
    assert.deepEqual(ids, ['embedded', 'test']);
    assert.equal(await page.locator('[data-engine]').count(),0);
    assert.equal(await page.locator('[data-action=compare],[data-action=managed],.matcher-test').count(),0);
    assert.equal(await page.locator('[data-shortlist-group=Conflicts]').count(),0);
    await page.evaluate(()=>{ location.hash='matcher-lab'; });
    await page.locator('[data-shortlist-group=Shortlist]').click();
    await page.locator('[data-action=compare]').click();
    const experimental = page.locator('[data-engine=trial][aria-pressed=true]');
    await experimental.waitFor();
    await page.locator('[data-action=timer]').click();
    await rows.first().click();
    await page.locator('[data-useful]').click();
    await page.getByRole('button', {name:'Back to results'}).click();
    assert.match(await experimental.innerText(),/1 useful/);
    await page.locator('[data-engine=standard]').click();
    assert.match(await page.locator('[data-engine=standard]').innerText(),/0 useful/);
    assert.equal(await page.locator('[data-action=timer]').innerText(),'Start timer');
    await page.locator('[data-engine=trial]').click();
    assert.match(await experimental.innerText(),/1 useful/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.locator('[data-action=end-comparison]').click();
    assert.deepEqual(await rows.evaluateAll(items=>items.map(item=>item.getAttribute('data-live-option'))),ids);
    assert.match(await rows.first().innerText(), /Application link unverified/);
    assert.match(await rows.first().innerText(), /CV and posting both mention C\+\+/);
  }
  await rows.first().click();
  await page.getByRole('heading', { name: 'Why it matches' }).waitFor();
  if (!live) assert.match(await page.locator('.live-detail').innerText(), /Title contains .Embedded Systems/);
  assert.match(await page.locator('.live-detail').innerText(), /CV and posting both mention/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
  await page.getByRole('button', { name: 'Back to results' }).click();
  if (!live) {
    await rows.first().click();
    await page.locator('[data-start-tailoring]').click();
    const draft = page.getByLabel('CV draft');
    const initial = await draft.inputValue();
    const coverage = page.locator('#draft-coverage');
    assert.match(await coverage.innerText(), /CV keyword match/);
    await page.locator('[data-action=edit-lines]').click();
    const editor = page.locator('dialog[open]');
    const line = editor.locator('[data-revision]');
    await line.fill('Built firmware in C++ on Linux on a weekly basis.');
    await editor.locator('[data-reviewed-line]').check();
    await editor.locator('[data-replace]').click();
    assert.match(await draft.inputValue(), /on a weekly basis/);
    await page.locator('[data-action=optimise]').click();
    assert.match(await line.inputValue(), /weekly\./);
    await editor.locator('[data-local]').click();
    await editor.locator('[role=status]').filter({hasText:'AI suggestion'}).waitFor();
    assert.equal(await editor.locator('[data-replace]').isDisabled(), true);
    assert.match(await draft.inputValue(), /on a weekly basis/);
    await editor.locator('[data-reviewed-line]').check();
    await editor.locator('[data-replace]').click();
    assert.match(await draft.inputValue(), /on Linux weekly\./);
    assert.equal(await page.locator('[name=claimChecked]').isChecked(), false);
    await draft.fill(initial);
    await page.locator('[data-action=back-to-results]').click();
    await page.locator('[data-start-tailoring]').click();
    assert.match(initial, /microcontroller firmware[\s\S]*Documented the project/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await page.locator('[data-impact-line]').first().click();
    const impact = page.locator('dialog[open]');
    assert.match(await impact.locator('[data-impact-original]').innerText(), /microcontroller firmware/);
    await impact.locator('[data-impact-answer]').fill('Reduced test time by 20%');
    await impact.locator('[data-impact-use]').click();
    const revised = await draft.inputValue();
    assert.match(revised, /Reduced test time by 20%/);
    assert.equal(await page.locator('[name=claimChecked]').isChecked(), false);
    assert.equal(await page.locator('[data-impact-line]:visible').count(), 0);
    await page.locator('[data-action=back-to-results]').click();
    await page.locator('[data-start-tailoring]').click();
    assert.equal(await draft.inputValue(), revised);
    await page.locator('[name=claimChecked]').check();
    await page.locator('.job-steps [data-panel=apply]').click();
    await page.locator('[data-action=open-cover-letter]').click();
    assert.match(await page.locator('[name=letterProof]').inputValue(), /Reduced test time by 20%/);
    assert.match(await page.locator('#cover-notes [data-prefill]').innerText(), /job draft/);
    await page.locator('[name=letterProof]').fill('My edited example.');
    await page.locator('[data-action=back-from-cover-letter]').click();
    await page.locator('[data-action=open-cover-letter]').click();
    assert.equal(await page.locator('[name=letterProof]').inputValue(), 'My edited example.');
    await page.locator('[data-action=back-from-cover-letter]').click();
    await page.locator('.job-steps [data-panel=application]').click();
    await page.locator('[data-action=back-to-results]').click();
    await page.locator('[data-action=back-to-live-list]').click();
  }
  await page.getByRole('button', { name: 'Edit preferences' }).click();
  if (live) {
    await form.getByLabel('Employment type').selectOption('Full-time');
    await form.getByRole('button', { name: 'Find matching jobs' }).click();
    await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
    const graduate = rows.filter({ hasText: 'Software Dev Engineer - Embedded Development' });
    const reference = page.locator('[data-live-option*="%3A10492700:"]');
    assert.equal(await graduate.and(reference).count(), 1);
    console.log('10492700 found under full-time jobs');
  } else {
    await form.getByLabel('Location in Germany').fill('Dresden');
    await form.getByLabel('Employment type').selectOption('Working student');
    await form.getByRole('button', { name: 'Find matching jobs' }).click();
    await rows.first().waitFor();
    assert.deepEqual(await rows.evaluateAll(items => items.map(item => item.getAttribute('data-live-option'))), ['student']);
    const prompt = page.locator('#qualification-form');
    await rows.first().click();
    await prompt.getByRole('button', { name: 'Skip' }).click();
    assert.equal(await prompt.count(), 0);
    const forget = async () => {
      await page.locator('summary').filter({ hasText: 'Shortlist answers' }).click();
      await page.locator('[data-forget-check]').click();
    };
    await forget();
    await prompt.getByRole('button', { name: 'Yes' }).click();
    assert.equal(await prompt.count(), 0);
    const repeatSearch = async (type='Working student') => {
      await page.reload();
      await page.locator('nav [data-view=profile]').click();
      await page.locator('[data-action=setup-recommendations]').click();
      await form.getByLabel('Employment type').selectOption(type);
      await form.getByRole('button', { name: 'Find matching jobs' }).click();
      await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
    };
    await repeatSearch();
    await rows.first().click();
    await prompt.getByRole('checkbox').check();
    await prompt.getByRole('button', { name: 'No' }).click();
    assert.equal(await rows.count(), 0);
    assert.match(await page.locator('#live-list').innerText(),/No close matches/);
    await repeatSearch();
    assert.equal(await rows.count(), 0);
    await page.locator('[data-action=compare]').click();
    await page.locator('[data-engine=trial][aria-pressed=true]').waitFor();
    await page.locator('[data-shortlist-group=Conflicts]').click();
    assert.equal(await page.locator('[data-live-option=student]').count(),1);
    await page.locator('[data-action=end-comparison]').click();
    await page.locator('[data-shortlist-group=Conflicts]').click();
    assert.match(await rows.first().innerText(), /You answered no/);
    await rows.first().click();
    assert.match(await page.locator('.live-detail').innerText(), /Why it’s outside your shortlist/);
    assert.match(await page.locator('.live-detail').innerText(), /You answered no/);
    await forget();
    await repeatSearch();
    await rows.first().click();
    await prompt.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    await repeatSearch('Full-time');
    const preference=prompt.getByRole('heading',{name:/explicitly advertised as senior/});
    await preference.waitFor();
    assert.equal(await prompt.getByRole('checkbox').isChecked(),false);
    await prompt.getByRole('button',{name:'No'}).click();
    assert.equal(await page.locator('[data-live-option=senior]').count(),0);
    await repeatSearch('Full-time');
    await preference.waitFor();
    await prompt.getByRole('checkbox').check();
    await prompt.getByRole('button',{name:'No'}).click();
    await repeatSearch('Full-time');
    await page.locator('[data-shortlist-group="Set aside"]').click();
    assert.equal(await page.locator('[data-live-option=senior]').count(),1);
    await forget();
    await repeatSearch('Full-time');
    await preference.waitFor();
  }
  assert.deepEqual(outside, []);
} finally {
  server.kill();
  await browser.close();
}
