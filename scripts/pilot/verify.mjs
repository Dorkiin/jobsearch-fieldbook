import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { zipSync, strToU8 } from 'fflate';
import { sandbox } from './executor.mjs';
import { qualify } from './model.mjs';
import { examples } from '../../src/web/demo.mjs';

const lines = ['Robin Example', 'robin@example.invalid', 'Experience',
  '2024-2026', 'Analyst @ Example Studio', '- Built SQL models with business teams.',
  '- Added data quality checks.', '- Edited newsletters.', '2019', 'Writer @ Elm Studio', '- Reviewed manuscripts.', 'Skills', 'SQL, Python'];

function office(word) {
  const xml = '<body>'+lines.map(line=>'<p><t>'+line+'</t></p>').join('')+'</body>';
  return Buffer.from(zipSync({[word ? 'word/document.xml' : 'content.xml']:strToU8(xml)}));
}

export async function verify(page, browser, db, capture = null) {
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  assert.equal(await page.locator('meta[name=local-cv-assist]').count(),0);
  await page.locator('nav [data-view=profile]').click();
  const generator = await browser.newPage();
  await generator.setContent('<pre>' + lines.join('\n') + '</pre>');
  const pdf = await generator.pdf();
  await generator.close();
  assert.match(qualify(examples.profile, examples.jobs[2], ''), /Unknown[\s\S]*Below floor/);
  const button = name => page.getByRole('button', { name, exact: true });
  let start;
  const modal = page.locator('dialog[open]');
  for (const [ext,buffer] of Object.entries({docx:office(true),odt:office(false),pdf})) {
    if (ext === 'pdf') start = performance.now();
    await page.locator('[data-action=import-cv]').click();
    await modal.locator('input[type=file]').setInputFiles({name:'fiction.'+ext,mimeType:'application/octet-stream',buffer});
    const roles = modal.locator('[data-editor-section=roles] [data-cv-entry]');
    assert.equal(await roles.first().locator('[data-cv-field=title]').inputValue(),'Analyst');
    assert.equal(await roles.count(),2);
    assert.equal(await roles.last().locator('[data-cv-field=organisation]').inputValue(),'Elm Studio');
    const role = roles.first();
    assert.equal(await role.locator('[data-cv-field=organisation]').inputValue(),'Example Studio');
    assert.equal(await role.locator('[data-cv-field=dates]').inputValue(),'2024-2026');
    assert.match(await modal.locator('.import-preview pre').textContent(),/Analyst @ Example Studio/);
    if (ext !== 'pdf') await modal.locator('[data-cancel]').click();
    else {
      if (capture) await capture(page, 'Import the PDF', 'Robin Example checks two positions against the original text. Parsing runs locally.');
      page.on('dialog', d=>d.accept());
      await modal.locator('[data-confirm]').click();
    }
  }
  await page.reload();
  await button('My CV').click();
  assert.equal(await page.locator('[data-cv-profile=name]').inputValue(), 'Robin Example');
  await button('Application answers').click();
  for (const [key, value] of [['first_name','Robin'],['last_name','Example']]) {
    const row = page.locator('.answer-row[data-key="'+key+'"]');
    await row.locator('[data-answer]').fill(value);
    await row.locator('[data-confirm-answer]').check();
  }
  await button('Tracker').click();
  await button('Analytics Engineer').click();
  await button('Tailor CV').click();
  await page.locator('[name=cvLine]').first().evaluate(el=>{el.closest('details').open=true;});
  assert.equal(await page.locator('[name=cvLine]').count(),4);
  await page.locator('[name=cvLine]').nth(2).uncheck();
  await page.locator('.cv-choice').filter({hasText:'Writer'}).locator('[name=cvItem]').uncheck();
  await button('Start with my CV').click();
  const draft = await page.getByLabel('CV draft').inputValue();
  assert.ok(!/newsletters|Elm Studio|manuscripts/.test(draft));
  assert.ok(draft.includes('Example Studio'));
  for (const line of lines.slice(5,7)) assert.ok(draft.includes(line));
  await page.locator('[name=claimChecked]').check();
  if (capture) await capture(page, 'Tailor the CV', 'Keep two relevant achievements. Remove newsletter editing and the earlier writing position.');
  await button('Apply').click();
  await button('Write cover letter').click();
  const letter = 'Dear Linden Market team,\n\nI am applying for the Analytics Engineer role. At Example Studio, I built SQL models with business teams and added data quality checks. I would welcome the chance to discuss how your team checks its models.\n\nRobin Example';
  await page.locator('[name=coverLetter]').fill(letter);
  await button('Back to application').click();
  await button('Review & submit in sandbox').click();
  await modal.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(db.prepare('SELECT count(*) n FROM attempts').get().n, 0);
  await button('Review & submit in sandbox').click();
  assert.equal(await modal.getByText(letter, { exact: true }).count(), 1);
  assert.match(await modal.locator('details').filter({hasText:'Source evidence'}).textContent(),/Analyst @ Example Studio/);
  const review = await modal.innerText();
  assert.ok(review.includes('https://greenhouse.invalid/linden/jobs/101'));
  assert.equal(review.match(/Review evidence/g)?.length, 3);
  assert.ok(review.includes('Meets floor') && review.includes('Location · Berlin'));
  assert.ok(review.includes(lines[5]) && review.includes(lines[6]));
  assert.equal(draft.split('\n').filter(line => line.startsWith('-')).length, 2);
  assert.equal(await modal.getByLabel('First name').inputValue(), 'Robin');
  assert.equal(await modal.getByLabel('Last name').inputValue(), 'Example');
  assert.ok(await button('Submit to sandbox').isDisabled());
  await modal.locator('select').selectOption('No');
  assert.match(await modal.innerText(), /requirement unmet/);
  assert.ok(await button('Submit to sandbox').isDisabled());
  if (capture) {
    await modal.evaluate(el=>{el.scrollTop=0;});
    await capture(page, 'Check the evidence', 'Three requirements have supporting lines. A negative answer to the Berlin hybrid question blocks submission.');
  }
  await modal.locator('select').selectOption('Yes');
  const approval = modal.locator('input[type=checkbox]');
  await approval.check();
  await modal.getByLabel('First name').fill('R');
  assert.ok(await button('Submit to sandbox').isDisabled());
  await modal.getByLabel('First name').fill('Robin');
  assert.ok(await button('Submit to sandbox').isDisabled());
  assert.equal(db.prepare('SELECT count(*) n FROM attempts').get().n, 0);
  await approval.check();
  if (capture) await capture(page, 'Approve the application', 'Changing a name cleared approval. Robin confirmed the final answers, tailored CV and letter again.');
  const prepared = performance.now();
  await button('Submit to sandbox').click();
  await modal.getByText(/^Confirmed /).waitFor();
  console.log({ preparationMs: Math.round(prepared-start), executionMs: Math.round(performance.now()-prepared) });
  if (capture) {
    await modal.getByText(/^Confirmed /).scrollIntoViewIfNeeded();
    await capture(page, 'Receive confirmation', 'The sandbox issued a receipt. Only now can the application move to Applied.');
  }
  await button('Close').click();
  await page.reload();
  const job = await page.evaluate(() => JSON.parse(localStorage.getItem('jobsearch-fieldbook.v1.personal')).jobs[0]);
  assert.equal(job.stage, 'Applied');
  assert.equal(job.submitted, draft);
  assert.equal(job.coverLetter, letter);
  assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n, 1);
  const expected = { id: 'linden', company: 'Linden Market', role: 'Analytics Engineer',
    resume: draft, cover_letter: letter, first_name: 'Robin', last_name: 'Example',
    email: 'robin@example.invalid', hybrid: 'Yes' };
  const digest = createHash('sha256').update(JSON.stringify(expected)).digest('hex');
  const audit = db.prepare('SELECT * FROM attempts').all();
  assert.equal(audit.length, 1);
  const receipt = db.prepare('SELECT * FROM receipts').get();
  assert.equal(receipt.digest, digest);
  assert.equal(audit[0].digest, digest);
  assert.equal(audit[0].status, 'Confirmed ' + receipt.receipt);
  assert.equal(job.sandboxReceipt, audit[0].status);
  await button('Tracker').click();
  await button('Analytics Engineer').click();
  await button('Apply').click();
  await page.getByText(job.sandboxReceipt, {exact:true}).scrollIntoViewIfNeeded();
  assert.equal(await button('Review & submit in sandbox').count(),0);
  if (capture) {
    await capture(page, 'Verify after reload', 'The saved receipt matches the audit record and the sandbox. One application, one receipt.');
    return {receipt:receipt.receipt,digest,expected};
  }
  const race = sandbox(browser, ':memory:');
  try {
    assert.match(await race.submit({...expected, hybrid:'No'}), /Manual review/);
    const results = await Promise.all([race.submit(expected), race.submit(expected)]);
    assert.equal(results.filter(s => s.startsWith('Confirmed ')).length, 1);
    assert.equal(results.filter(s => s.startsWith('Already attempted')).length, 1);
    assert.equal(race.db.prepare('SELECT count(*) n FROM receipts').get().n, 1);
  } finally { race.db.close(); }
  const packet = { id: 'linden', company: 'Linden Market', role: 'Analytics Engineer',
    first_name: 'Robin', last_name: 'Example', email: 'robin@example.invalid', hybrid: 'Yes', resume: draft, cover_letter: 'Example letter' };
  for (const fault of ['challenge', 'lost', 'unknown', '']) {
    const test = sandbox(browser, ':memory:');
    try {
      const result = await test.submit(packet, fault);
      console.log(fault || 'normal', 'checked');
      if (fault === 'challenge') {
        assert.match(result, /Manual review/);
        assert.equal(test.db.prepare('SELECT count(*) n FROM attempts').get().n, 0);
      } else {
        assert.match(result, fault === 'unknown' ? /^Uncertain/ : /^Confirmed/);
        assert.match(await test.submit({ ...packet, resume: 'revision' }), /^Already attempted/);
        assert.equal(test.db.prepare('SELECT count(*) n FROM receipts').get().n, fault === 'unknown' ? 0 : 1);
      }
    } finally { test.db.close(); }
  }
}

export async function verifyPrivacy(page, second) {
  await page.getByRole('button',{name:'Privacy',exact:true}).click();
  const download = page.waitForEvent('download');
  await page.getByText('Export active workspace',{exact:true}).click();
  const { readFile } = await import('node:fs/promises');
  const data = JSON.parse(await readFile(await (await download).path(),'utf8'));
  assert.equal(data.profile.cv.name,'Robin Example');
  assert.equal(data.jobs[0].stage,'Applied');
  await page.getByText('Continue',{exact:true}).click();
  const storage = tab => tab.evaluate(()=>JSON.stringify([localStorage,sessionStorage,document.cookie]));
  assert.doesNotMatch(await storage(second),/Robin Example|sandboxReceipt/);
  await second.getByText('Continue',{exact:true}).click();
  await second.locator('nav [data-view=profile]').click();
  await second.locator('[data-action=import-cv]').click();
  const dialog = second.locator('dialog[open]');
  await dialog.locator('summary').first().click();
  await dialog.locator('textarea').first().fill('Robin Chen\ncase7@example.invalid\nExperience\nAnalyst / 2020 / Vela AG\nBuilt dashboards.');
  await dialog.locator('[data-map]').click();
  assert.ok(await dialog.locator('[data-assist]').isDisabled());
  await dialog.locator('[data-consent]').check();
  await dialog.locator('[data-assist]').click();
  await dialog.locator('[data-assist-result=suggested]').waitFor();
  await dialog.locator('[data-cancel]').click();
  await page.evaluate(()=>localStorage.setItem('jobsearch-fieldbook.v1.personal.backup.test','fictional'));
  await page.getByText('Privacy',{exact:true}).click();

  const closed = page.context().waitForEvent('close');
  await page.getByText('Erase and close',{exact:true}).click();
  await closed;
  assert.ok(!second.context().browser().contexts().includes(page.context()));
  assert.doesNotMatch(await storage(second),/Robin Example|sandboxReceipt|backup.test|case7@/);
}