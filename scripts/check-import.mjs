import { dateFirst, grouped } from './cv-fixtures.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium, webkit } from 'playwright';
import { zipSync, strToU8 } from 'fflate';

const lines = ['Ada Example', 'ada@example.org', 'Berlin, Germany', 'Available from July', 'Summary', 'I build reports.', 'Experience',
  'Data Analyst | Example GmbH | 2021 - 2025', 'Reduced waiting time by 15%.', 'Education', 'BA | Example University | 2020',
  'Skills', 'Data: SQL', 'Projects', 'Roadmap', 'Credentials', 'Analytics certificate'];
const word = lines.map(line => '<w:p><w:r><w:t>' + line + '</w:t></w:r></w:p>').join('');
const odt = lines.map(line => '<text:p>' + line + '</text:p>').join('');
const office = (path, xml) => Buffer.from(zipSync({ [path]: strToU8(xml) }));
const browser = await chromium.launch({ channel: 'chrome' });
const safari = process.argv.includes('--webkit') ? await webkit.launch() : null;
const server = spawn(process.execPath, ['dist/server/main.mjs'], { env: { ...process.env, PORT: '0' } });
try {
  const [line] = await once(server.stdout, 'data');
  const base = String(line).trim().split(' ').pop();
  const writer = await browser.newPage();
  const scan = await writer.pdf();
  await writer.setContent('<pre>' + lines.join('\n') + '</pre>');
  const files = {
    pdf: await writer.pdf(),
    docx: office('word/document.xml', '<w:document xmlns:w="urn:word">' + word + '</w:document>'),
    odt: office('content.xml', '<doc xmlns:text="urn:text">' + odt + '</doc>'),
  };
  await writer.close();
  // Exercise an enabled build without contacting a hosted collector.
  const test = await browser.newPage();
  test.setDefaultTimeout(5000);
  const sent = [];
  await test.route('https://matchmappe.de/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const asset = await fetch(new URL(path,base));
    const bytes = await asset.arrayBuffer();
    await route.fulfill({ contentType:asset.headers.get('content-type'), body: path === '/'
      ? Buffer.from(bytes).toString().replace('<head>','<head><meta name="api-origin" content="https://api.example.test"><meta name="import-counts" content="enabled">')
      : Buffer.from(bytes) });
  });
  await test.route('**/api/import-counts', async route => {
    const request = route.request();
    sent.push({body:[...request.postDataBuffer()], cookie: request.headers().cookie, referrer:request.headers().referer});
    await route.abort();
  });
  await test.goto('https://matchmappe.de/');
  await test.locator('[data-action=import-cv]').click();
  const picker = test.locator('.cv-import input[type=file]');
  const invalid = { name:'Private Candidate.doc', mimeType:'application/msword', buffer:Buffer.from('private@example.org') };
  const toggle = test.locator('[data-counts] input');
  assert.equal(await toggle.isChecked(), false);
  await picker.setInputFiles(invalid);
  await test.locator('[data-copy-diagnostics]').waitFor();
  assert.equal(sent.length,0);
  await toggle.check();
  await picker.setInputFiles({ ...invalid, name:'private.docx' });
  await test.locator('[data-diagnostics] pre').filter({ hasText:'office_read' }).waitFor({state:'attached'});
  await toggle.uncheck();
  await picker.setInputFiles({ ...invalid, name:'example.pdf', buffer:files.pdf });
  await test.locator('.import-paper').waitFor();
  assert.deepEqual(sent.map(r=>r.body.slice(0,5)).sort(), [[0,0,1,0,1],[0,10,1,0,1]]);
  assert.ok(sent.every(r=>!r.cookie && !r.referrer && r.body.length===6));
  await test.locator('.cv-import [data-cancel]').click();
  await test.locator('[data-action=import-cv]').click();
  assert.equal(await toggle.isChecked(), false);
  await toggle.check();
  await picker.setInputFiles({ ...invalid, name:'example.pdf', buffer:files.pdf });
  await test.locator('.import-paper').waitFor();
  const reviewed = test.locator('[data-reviewed]');
  if (await reviewed.isVisible()) await reviewed.check();
  const saved = test.waitForEvent('requestfailed', req => req.url().endsWith('/api/import-counts') && req.postDataBuffer()?.[1]===1);
  await test.locator('.cv-import [data-confirm]').click();
  await saved;
  assert.deepEqual(sent.slice(2).map(r=>r.body.slice(0,3)).sort(), [[0,0,0],[0,1,0]]);
  await test.close();
  for (const url of [base, new URL('../dist/Matchmappe.html', import.meta.url).href]) {
    const page = await (safari ?? browser).newPage({ viewport: { width: url === base ? 1440 : 390, height: 900 } });
    page.setDefaultTimeout(5000);
    page.on('pageerror', err => console.error(err.message.slice(0,200)));
    const outbound = [];
    page.on('request', r => {
      if (!r.isNavigationRequest() && !r.url().startsWith('data:') && !r.url().startsWith('blob:') &&
        (url !== base || !r.url().startsWith(base) || r.method() !== 'GET')) outbound.push(r.url().slice(0,60));
    });
    await page.goto(url);
    const dialog = page.locator('.cv-import');
    const start = () => page.locator('[data-action=import-cv]').click();
    const upload = (extension, buffer) => dialog.locator('input[type=file]').setInputFiles({
      name: 'CV.' + extension, mimeType: 'application/octet-stream', buffer,
    });
    const name = page.locator('#app [data-cv-profile=name]');
    if (url === base) {
      // A stalled worker must be terminated even if its own event loop cannot run.
      await page.clock.install();
      await page.route('**/read-cv.mjs',route=>route.fulfill({contentType:'text/javascript',
        body:"onmessage=()=>{postMessage({text:'Retained text'}); while(true){} };"}));
      await start();
      const worker = page.waitForEvent('worker');
      await upload('pdf',files.pdf);
      const running = await worker;
      const closed = running.waitForEvent('close');
      await page.waitForFunction(()=>document.querySelector('.cv-import [role=status]')?.textContent === 'Mapping extracted text…');
      await page.clock.fastForward(90000);
      await dialog.locator('[role=status]').filter({hasText:'timed out'}).waitFor();
      await closed;
      assert.equal(await dialog.locator('textarea').inputValue(),'Retained text');
      assert.ok(await dialog.locator('textarea').isEditable());
      await dialog.locator('[data-cancel]').click();
      await page.unroute('**/read-cv.mjs');
    }
    if (url !== base) await page.locator('[data-action=workspace]').click();
    await page.locator('nav [data-view=profile]').click();
    await name.fill('Previous CV');
    await start();
    for (const [ext, buffer, message] of [
      ['doc', Buffer.from('old'), 'conversion'], ['docx', Buffer.from('bad'), 'Could not read'], ['pdf', scan, 'OCR'],
    ]) {
      await upload(ext, buffer);
      await dialog.locator('[role=status]').filter({ hasText: String(message) }).waitFor();
      const code = { doc:'legacy', docx:'office_read', pdf:'no_text' }[ext];
      const diagnostics = dialog.locator('[data-diagnostics]');
      const report = await diagnostics.locator('pre').textContent();
      const [issue,format,duration,...extra] = report.split('\n');
      assert.equal(issue,'Matchmappe CV import v1 · ' + code);
      assert.equal(format,'Format: ' + ext);
      assert.match(duration,/^Duration: (under 1 s|1–10 s|10 s or more)$/);
      assert.deepEqual(extra,[]);
      await dialog.getByRole('button',{name:'Copy diagnostics'}).click();
      await diagnostics.locator('small').filter({hasText:/copied|Select and copy/}).waitFor();
    }
    await dialog.locator('textarea').fill('Manual Example\nExperience\nEngineer | Studio | 2024');
    await dialog.locator('[data-map]').click();
    assert.match(await dialog.locator('.import-paper').innerText(), /Engineer/);
    await dialog.locator('[data-cancel]').click();
    for (const source of [dateFirst, grouped]) {
      await start();
      await dialog.locator('details summary').first().click();
      await dialog.locator('textarea').fill(source);
      await dialog.locator('[data-map]').click();
      const roles = dialog.locator('[data-editor-section=roles]');
      await roles.waitFor();
      const employers = await roles.locator('[data-cv-field=organisation]').evaluateAll(inputs =>
        inputs.map(input => input instanceof HTMLInputElement && input.value));
      if (source === dateFirst) {
        assert.deepEqual(employers, ['Example GmbH', 'Other AG']);
        assert.equal(await dialog.locator('[data-cv-profile=location]').inputValue(), 'London, UK');
      } else {
        assert.deepEqual(employers, ['Example GmbH', 'Example GmbH', 'Other AG']);
      }
      await dialog.locator('[data-cancel]').click();
    }
    for (const [ext, buffer] of Object.entries(files)) {
      await start();
      await upload(ext, buffer);
      const paper = dialog.locator('.import-paper');
      await paper.waitFor();
      assert.match(await paper.innerText(), /Example GmbH/);
      assert.match(await paper.innerText(), /15%/);
      assert.equal(await dialog.locator('[data-cv-profile=location]').inputValue(), 'Berlin, Germany');
      assert.match(await paper.innerText(), /Available from July/);
      assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
      await dialog.locator('[data-preview]').click();
      assert.equal(await dialog.locator('.import-preview').evaluate(el => el.getBoundingClientRect().top < innerHeight), true);
      await dialog.locator('[data-editor-section=roles] [data-cv-field=title]').fill('Analyst II');
      assert.match(await paper.innerText(), /Analyst II/);
      await dialog.locator('[data-add-cv-entry=roles]').click();
      await dialog.locator('[data-editor-section=roles] [data-remove-cv-entry]').last().click();
      const confirm = dialog.locator('[data-confirm]');
      await confirm.click();
      const decision = page.getByRole('dialog', { name: 'Replace master CV?' });
      await decision.getByRole('button', { name: 'Cancel' }).click();
      await decision.waitFor({ state: 'detached' });
      assert.equal(await name.inputValue(), 'Previous CV');
      if (ext !== 'odt') await dialog.locator('[data-cancel]').click();
      else {
        await confirm.click();
        await decision.getByRole('button', { name: 'Replace CV' }).click();
        await dialog.waitFor({ state: 'detached' });
        assert.equal(await name.inputValue(), 'Ada Example');
      }
    }
    await page.reload();
    await page.locator('nav [data-view=profile]').click();
    assert.equal(await name.inputValue(), 'Ada Example');
    assert.match(await page.locator('.import-source pre').textContent(), /Data Analyst/);
    assert.match(await page.locator('#cv-preview-paper').textContent(), /Analyst II/);
    await page.locator('[data-editor-section=roles] [data-cv-field=organisation]').fill('Updated employer');
    assert.match(await page.locator('#cv-preview-paper').textContent(), /Updated employer/);
    await page.locator('[data-cv-section=checks]').click();
    assert.doesNotMatch(await page.locator('body').innerText(), /Include experience/);
    assert.deepEqual(outbound, []);
    console.log(url === base ? 'Server import passed' : 'Offline mobile import passed');
    await page.close();
  }
} finally {
  server.kill();
  await safari?.close();
  await browser.close();
}
