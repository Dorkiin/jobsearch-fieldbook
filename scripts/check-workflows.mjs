import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readdir, readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { collectAnswers } from './pilot/question-fixture.mjs';

const browser = await chromium.launch({ channel: 'chrome' });
const server = spawn(process.execPath, ['main.mjs'], {
  cwd: new URL('../dist/server/', import.meta.url),
  env: { ...process.env, PORT: '0', MATCHMAPPE_DB: '', MATCHMAPPE_SCHEDULE: '0' },
});
try {
  const [line] = await once(server.stdout, 'data');
  const base = String(line).trim().split(' ').pop();
  for (const name of await readdir('src/web/assets')) {
    const response = await fetch(base + '/assets/' + name);
    assert.equal(response.status, 200);
    const type = name.endsWith('.svg') ? 'image/svg+xml' : name.endsWith('.woff2') ? 'font/woff2' : 'text/plain';
    assert.equal(response.headers.get('content-type').split(';')[0], type);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), await readFile('src/web/assets/' + name));
  }
  const pilot=await browser.newPage({viewport:{width:390,height:844}});
  let attempts=0;
  await pilot.route('**/api/pilot/tailor',async route=>{
    attempts++;
    const body=route.request().postDataJSON();
    assert.deepEqual(body,{consent:true,focus:'Reporting',lines:['Built reports']});
    await route.fulfill({status:503,body:'{}'});
  });
  await pilot.goto(base);
  await pilot.evaluate(async()=>{
    const modulePath='/rewrite-dialog.mjs';
    const {rewriteDialog}=await import(modulePath);
    rewriteDialog({name:'Test',sections:[{key:'roles',entries:[{title:'Analyst',details:'Built reports'}]}]},
      {application:'Built reports',role:'Reporting'},()=>{throw Error('Unexpected change');});
  });
  const panel=pilot.locator('dialog[open]');
  const consent=panel.locator('[data-consent]');
  const generate=panel.getByRole('button',{name:'Generate draft'});
  await panel.getByLabel('Private pilot access code').fill('test');
  assert.ok(await generate.isDisabled());
  await consent.check();
  await panel.getByLabel('Job focus').fill('New focus');
  assert.ok(!await consent.isChecked());
  await panel.getByLabel('Job focus').fill('Reporting');
  assert.equal(attempts,0);
  await consent.check();
  await generate.click();
  await panel.getByText(/No changes made/).waitFor();
  assert.ok(await generate.isDisabled());
  assert.equal(attempts,1);
  assert.equal(await panel.getByLabel('Private pilot access code').inputValue(),'');
  await panel.getByRole('button',{name:'Cancel'}).click();
  await pilot.unroute('**/api/pilot/tailor');
  await pilot.route('**/api/pilot/tailor',route=>{
    assert.deepEqual(route.request().postDataJSON().lines,['Built reports','Checked invoices']);
    return route.fulfill({json:{edits:{
      lead:{id:0,text:'Created reports.'},supporting:{id:1,text:'Reviewed invoices.'},
      edit0:'Created reports',edit1:'Reviewed invoices',
    }}});
  });
  await pilot.evaluate(async()=>{
    const modulePath='/rewrite-dialog.mjs';
    const {rewriteDialog}=await import(modulePath);
    const details='Built reports\nChecked invoices';
    rewriteDialog({name:'Test',contacts:['test@example.org'],sections:[{key:'roles',entries:[{title:'Analyst',details}]}]},
      {application:'Test\n\ntest@example.org\n\nExperience\nAnalyst\n'+details,role:'Reporting'},
      text=>{document.body.dataset.result=text;});
  });
  await panel.getByLabel('Private pilot access code').fill('test');
  await consent.check();
  await generate.click();
  const approval=panel.getByLabel('I reviewed the changes and their sources.');
  const includeProfile=panel.getByLabel('Use this profile in the draft');
  assert.ok(!await includeProfile.isChecked());
  await includeProfile.check();
  await panel.getByLabel('Suggested profile').fill('Created reports. Reviewed invoices carefully.');
  assert.ok(!await includeProfile.isChecked());
  await includeProfile.check();
  await approval.check();
  await panel.getByText('Keep original').first().click();
  assert.ok(!await approval.isChecked());
  const accept=panel.getByText('Use in this draft');
  await accept.click();
  assert.equal(await pilot.locator('body').getAttribute('data-result'),null);
  await approval.check();
  await accept.click();
  assert.equal(await pilot.locator('body').getAttribute('data-result'),
    'Test\n\ntest@example.org\n\nCreated reports. Reviewed invoices carefully.\n\nExperience\nAnalyst\nBuilt reports\nReviewed invoices');
  await pilot.close();
  const offline = await browser.newPage();
  const external = [];
  offline.on('request', request => {
    if (!request.isNavigationRequest() && !request.url().startsWith('data:')) external.push(request.url());
  });
  await offline.goto(new URL('../dist/Matchmappe.html', import.meta.url).href);
  await offline.evaluate(() => document.fonts.ready);
  assert.deepEqual(external, []);
  await offline.close();
  await mkdir('dist/greenhouse-check',{recursive:true});
  const sample = {id:123,title:'Test role',absolute_url:'https://job-boards.greenhouse.io/example/jobs/123',
    questions:[
      {label:'First Name',required:true,fields:[{name:'first_name',type:'input_text'}]},
      {label:'Do you consent to having your interview(s) recorded by Metaview?',required:true,
        fields:[{name:'question_1',type:'multi_value_single_select',values:[{label:'Yes'},{label:'No'}]}]},
      {label:'GDPR notice acknowledgement',required:true,fields:[{name:'question_2',type:'input_text'}]}
    ]};
  const fixture = await collectAnswers(browser,{...sample, absolute_url:sample.absolute_url+'?gh_src=QA'}, [{key:'first_name',value:'Robin'}],[]);
  assert.deepEqual(fixture.values,{first_name:'Robin',question_1:'No'});
  assert.deepEqual(fixture.rows,[{key:'first_name',value:'Robin',url:'',confirmed:true}]);
  const page = await browser.newPage();
  page.setDefaultTimeout(4500);
  const errors = [];
  browser.on('context', context => context.on('weberror', event => errors.push(event.error().message)));
  page.on('pageerror', error => errors.push(error.message));
  const button = name => page.getByRole('button', { name, exact: true });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { document.title = JSON.stringify(text); } } });
    const job = { id: 'one', role: 'Designer', company: 'think-cell', stage: 'Saved', application: 'Actual draft', proof: 'example' };
    localStorage.setItem('matchmappe.v1.personal', JSON.stringify({
      profile: { roles: '', achievements: [{ id: 'example', text: 'Built reports' }] }, jobs: [job, { ...job, id: 'two', role: 'Artist', company: 'THINK-CELL' }],
    }));
    const jobs = ['Designer', 'Analyst'].map(role => ({ ...job, role, feedId: role, languageEvidence: 'confirmed' }));
    localStorage.setItem('matchmappe.v1.live-feeds', JSON.stringify({ thinkcell: { jobs, checkedAt: new Date() } }));
  });
  // Give reload and multi-tab storage tests a stable HTTP origin. The offline checks above
  // and in check-import still exercise the standalone file directly.
  await page.goto(process.env.MATCHMAPPE_TEST_URL || base);
  await page.locator('[data-resume=two]').click();
  assert.equal(await page.locator('.role-title h2').innerText(), 'Artist');
  await page.locator('nav [data-view="discover"]').first().click();
  await page.locator('#live-query').fill('analyst');
  assert.equal(await page.locator('[data-live-option]').count(), 1);
  assert.match(await page.locator('#live-status').innerText(), /1 job, /);
  const saveSearch = page.locator('[data-action=save-search]');
  await saveSearch.click();
  const searchDialog = page.getByRole('dialog', { name: 'Save this search' });
  await searchDialog.getByRole('textbox').press('Escape');
  await searchDialog.waitFor({ state: 'hidden' });
  assert.ok(await saveSearch.evaluate(el => el === document.activeElement));
  await saveSearch.click();
  await searchDialog.getByRole('textbox').fill('Analytics shortlist');
  await searchDialog.getByRole('button', { name: 'Save search' }).click();
  const savedOption = page.locator('#saved-search option').filter({ hasText: 'Analytics shortlist' });
  await savedOption.waitFor({ state: 'attached' });
  assert.equal(await savedOption.count(), 1);
  await button('Tracker').click();
  const addDate = page.locator('[data-owner="two"][data-date="followUp"]');
  await addDate.click();
  assert.equal(await page.locator('#job-form [name=role]').inputValue(), 'Artist');
  assert.equal(await page.locator('#job-form :focus').getAttribute('name'), 'followUp');
  await page.keyboard.press('Escape');
  assert.ok(await addDate.evaluate(el => el === document.activeElement));
  await button('Designer').click();
  await button('Tailor CV').click();
  await button('Insert achievement').click();
  assert.equal(await page.getByLabel('CV draft').evaluate(el => getComputedStyle(el).fontWeight), '400');
  assert.equal(await page.getByLabel('CV draft').inputValue(), 'Actual draft\n\nBuilt reports');
  await button('Copy draft').click();
  const copied = JSON.parse(await page.title());
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
  await button('Apply').click();
  assert.ok(await page.locator('[name=claimChecked]').isVisible());
  await page.locator('[name=claimChecked]').check();
  await button('Apply').click();
  await button('Copy draft').click();
  assert.equal(await page.locator('textarea[name=application]').evaluate(field =>
    field instanceof HTMLTextAreaElement && field.value.slice(field.selectionStart, field.selectionEnd)), copied);
  await button('Tailor CV').click();
  await page.getByText('Add a reusable achievement', { exact: true }).click();
  await page.locator('[data-new-proof]').fill('Reduced delays');
  await page.locator('[data-action=add-proof]').click();
  assert.equal(await page.locator('select[name=proof] option:checked').innerText(), 'Reduced delays');
  await page.locator('.job-steps [data-panel=interview]').click();
  await page.locator('#interview-round').selectOption('Technical');
  const matched = await page.getByText('2 reports matched from the saved index').count();
  await page.locator('[data-action=review-practice-brief]').click();
  assert.match(await page.locator('dialog textarea').inputValue(), /Actual draft/);
  await page.locator('[data-action=copy-brief]').click();
  await page.locator('dialog [role=status]').getByText(/Brief selected/).waitFor();
  await page.locator('dialog [data-action=cancel]').click();
  await page.locator('#interview-round').selectOption('Unspecified');
  assert.equal(await page.getByText('No matching reports in the pilot index.').count(), 1);
  await button('Tracker').click();
  await button('People').click();
  for (const company of ['First', 'Second']) {
    await button('Add a person').click();
    await page.locator('#directory-form [name=name]').fill('Alex');
    await page.locator('#directory-form [name=company]').fill(company);
    await button('Save person').click();
  }
  const people = await page.locator('.directory-list li').count();
  await button('Add a person').click();
  await page.locator('#directory-form [name=name]').fill('Alex');
  await page.locator('#directory-form [name=company]').fill('First');
  await button('Save person').click();
  await page.getByText('This contact is already saved.').waitFor();
  assert.deepEqual({ copied, matched, people }, { copied: 'Actual draft\n\nBuilt reports', matched: 1, people: 2 });
  await button('Companies').click();
  assert.equal(await page.locator('.directory-list li').count(), 1);
  assert.equal(await page.locator('.directory-list [data-job]').count(), 2);
  await button('About Matchmappe').click();
  await page.locator('.welcome-hero').waitFor();
  await button('Open workspace').click();
  await button('Tracker').click();
  await button('Companies').click();
  assert.equal(await page.locator('.directory-list [data-job]').count(), 2);

  const handoff = await browser.newPage();
  handoff.setDefaultTimeout(5000);
  await handoff.goto(base + '/about');
  await handoff.locator('.posting-link').click();
  assert.equal(await handoff.locator('#job-form [name=employment]').inputValue(), 'Unspecified');
  assert.equal(await handoff.locator('#job-form [name=posting]').count(), 1);
  await handoff.keyboard.press('Escape');
  await handoff.goBack();
  await handoff.locator('[data-action=demo]').click();
  const sampleDraft = handoff.locator('textarea[name=application]');
  const original = await sampleDraft.inputValue();
  await sampleDraft.fill('Edited example');
  await handoff.locator('[data-action=original-example]').click();
  assert.equal(await sampleDraft.inputValue(), original);
  await handoff.locator('[data-action=use-own]').click();
  await handoff.locator('.cv-import').waitFor();
  assert.ok(await handoff.evaluate(() => JSON.parse(localStorage.getItem('matchmappe.v1.demo')).jobs
    .some(job => job.application === 'Edited example')));
  assert.equal(await handoff.evaluate(() => localStorage.getItem('matchmappe.v1.personal')), null);
  await handoff.close();

  const empty = await browser.newPage();
  await empty.goto(base);
  const example = await empty.locator('.welcome-paper dd').allTextContents();
  await empty.locator('.welcome-paper summary').click();
  assert.match(await empty.locator('.welcome-paper details').innerText(), /Four operations teams used them to review weekly performance/);
  await empty.getByRole('button',{name:'Try the example'}).click();
  assert.equal(await empty.locator('textarea[name=application]').inputValue(), example[1]);
  await empty.getByRole('heading',{name:'Review your draft'}).waitFor();
  const applicationDemo = await browser.newPage({viewport:{width:390,height:844}});
  await applicationDemo.addInitScript(() => Object.defineProperty(globalThis, 'LanguageModel', {
    configurable:true, value:{availability:async ()=>'unavailable'}
  }));
  await applicationDemo.goto(base);
  await applicationDemo.evaluate(() => {
    const meta = document.createElement('meta');
    meta.name = 'local-tailoring';
    document.head.append(meta);
  });
  let calls = 0;
  await applicationDemo.route('**/api/pilot/tailor', async route => {
    calls++;
    const payload = route.request().postDataJSON();
    assert.deepEqual(payload.lines, [example[1]]);
    assert.equal(payload.consent, true);
    await route.fulfill({json:{edits:{edit0:'Built SQL dashboards and data models used by four operations teams to review weekly performance.'}}});
  });
  await applicationDemo.locator('[data-action=demo]').click();
  const optimise = applicationDemo.locator('[data-action=optimise]');
  await optimise.click();
  const dialogEditor = applicationDemo.locator('dialog[open]');
  const checkRevision = dialogEditor.locator('[data-reviewed-line]');
  const applyRevision = dialogEditor.locator('[data-replace]');
  const revision = dialogEditor.locator('[data-revision]');
  assert.match(await revision.inputValue(), /Four operations teams used them/);
  await dialogEditor.locator('[data-local-note]').filter({hasText:'unavailable'}).waitFor();
  assert.ok(await dialogEditor.locator('[data-local]').isHidden());
  assert.ok(await checkRevision.isVisible());
  await dialogEditor.getByRole('button',{name:/Rewrite this achievement/}).click();
  const pilotDialog = applicationDemo.locator('dialog[open]').last();
  await pilotDialog.getByLabel('Private pilot access code').fill('mock');
  assert.equal(calls,0);
  assert.ok(await pilotDialog.getByText('Generate draft').isDisabled());
  await pilotDialog.locator('[data-consent]').check();
  await pilotDialog.getByText('Generate draft').click();
  await pilotDialog.getByLabel('I reviewed the changes').check();
  await pilotDialog.getByText('Use in this draft').click();
  assert.equal(calls,1);
  assert.match(await revision.inputValue(), /SQL dashboards and data models/);
  assert.ok(!await checkRevision.isChecked());
  await checkRevision.check();
  assert.ok(await applyRevision.isEnabled());
  await revision.fill(example[1]);
  assert.ok(await checkRevision.isHidden());
  await revision.fill('Built SQL dashboards for four teams.');
  assert.ok(!await checkRevision.isChecked());
  await checkRevision.check();
  await applyRevision.click();
  await optimise.click();
  assert.ok(await checkRevision.isHidden());
  assert.ok(await applyRevision.isHidden());
  await revision.fill('Built SQL dashboards for six teams.');
  await checkRevision.check();
  await revision.fill('Built SQL dashboards for four teams.');
  assert.ok(await applyRevision.isHidden());
  await dialogEditor.locator('[data-dismiss]').click();
  await applicationDemo.locator('nav [data-view=profile]').click();
  await applicationDemo.locator('[data-cv-section=letter]').click();
  await applicationDemo.locator('#letter-job').selectOption('linden');
  const coverDraft = applicationDemo.locator('[name=coverLetter]');
  assert.match(await coverDraft.inputValue(), /I built SQL dashboards for four teams/);
  await applicationDemo.locator('[name=letterWhy]').fill('The team works directly with analysts.');
  assert.match(await coverDraft.inputValue(), /directly with analysts/);
  await coverDraft.fill('I wrote my own letter.');
  await applicationDemo.locator('[name=letterProof]').fill('An updated example from my CV.');
  assert.equal(await coverDraft.inputValue(), 'I wrote my own letter.');
  await applicationDemo.locator('[data-cv-section=answers]').click();
  const demoEmail = applicationDemo.locator('[data-key=email]');
  assert.equal(await demoEmail.locator('[data-answer]').inputValue(),'robin@example.org');
  assert.ok(!await demoEmail.locator('[data-confirm-answer]').isChecked());
  assert.ok(await demoEmail.locator('[data-prefill]').isVisible());
  await applicationDemo.locator('[data-cv-section=letter]').click();
  assert.equal(await coverDraft.inputValue(), 'I wrote my own letter.');
  await applicationDemo.getByRole('button', {name:'Back to home'}).click();
  await applicationDemo.locator('.welcome-hero').waitFor();
  await applicationDemo.locator('[data-action=workspace]').click();
  await applicationDemo.locator('[data-view=jobs]').first().click();
  await applicationDemo.locator('[data-action=demo]').click();
  await applicationDemo.getByRole('button',{name:'Back to my tracker'}).click();
  await applicationDemo.locator('.workspace-note').waitFor({state:'detached'});
  await applicationDemo.locator('.tracker-heading').waitFor();
  await applicationDemo.getByRole('button',{name:'Explore an example'}).waitFor();
  await applicationDemo.close();
  await empty.getByRole('button',{name:'Back to home'}).click();
  await empty.locator('.welcome-hero').waitFor();
  await empty.getByRole('button',{name:'Try the example'}).click();
  await empty.locator('.brand').click();
  await empty.locator('.welcome-hero').waitFor();
  assert.equal(await empty.evaluate(()=>localStorage.getItem('matchmappe.v1.personal')),null);
  await empty.locator('[data-action=workspace]').click();
  await empty.locator('[data-view=jobs]').first().click();
  const trackerSplit = empty.getByRole('button', { name: 'Split view', exact: true });
  await trackerSplit.focus();
  await empty.keyboard.press('Enter');
  assert.equal(await trackerSplit.getAttribute('aria-pressed'), 'true');
  assert.ok(await trackerSplit.evaluate(button => button === document.activeElement));
  const trackerSaved = empty.getByRole('region', {name:'Saved jobs'});
  const trackerHeading = await trackerSaved.locator('h2').boundingBox();
  const trackerMessage = await trackerSaved.locator('p').boundingBox();
  assert.ok(trackerHeading && trackerMessage && trackerHeading.x === trackerMessage.x && trackerMessage.y > trackerHeading.y + trackerHeading.height);
  await empty.getByRole('button', {name:'Table', exact:true}).click();
  assert.equal(await trackerSaved.count(), 0);
  await empty.locator('[data-action=demo]').click();
  await empty.getByRole('button', {name:'Back to my tracker'}).waitFor();
  await empty.evaluate(() => localStorage.setItem('matchmappe.v1.personal', JSON.stringify({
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
  await empty.locator('nav [data-view=profile]').click();
  await empty.clock.install();
  await empty.clock.pauseAt(new Date(Date.now() + 2000));
  const demoName = empty.locator('[data-cv-profile=name]');
  const storedName = () => empty.evaluate(() => JSON.parse(localStorage.getItem('matchmappe.v1.demo'))?.profile.cv.name);
  await empty.evaluate(() => {
    const write = Storage.prototype.setItem;
    document.title = '0';
    Storage.prototype.setItem = function (key, value) {
      if (key === 'matchmappe.v1.demo') document.title = String(Number(document.title) + 1);
      return write.call(this, key, value);
    };
  });
  await demoName.fill('First edit');
  await empty.clock.fastForward(150);
  await demoName.fill('Second edit');
  assert.equal(await storedName(), undefined);
  await empty.clock.fastForward(50);
  assert.equal(await storedName(), 'Second edit');
  assert.equal(await empty.title(), '1');
  await demoName.fill('Before explicit save');
  await empty.locator('#master-cv-form').evaluate(form => {
    if (form instanceof HTMLFormElement) form.requestSubmit();
  });
  await empty.clock.fastForward(250);
  assert.equal(await empty.title(), '2');
  await demoName.fill('Hidden edit');
  await empty.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Reflect.deleteProperty(document, 'hidden');
  });
  assert.equal(await storedName(), 'Hidden edit');
  await demoName.fill('Page exit');
  await empty.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.equal(await storedName(), 'Page exit');
  await empty.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await empty.waitForFunction(() => document.querySelector('[data-cv-profile=name]')?.getAttribute('value') === 'Page exit');
  await empty.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function () {
      Storage.prototype.setItem = write;
      throw new Error('quota');
    };
  });
  await demoName.fill('Blocked switch');
  await empty.locator('[data-action=personal]').click();
  assert.equal(await demoName.inputValue(), 'Blocked switch');
  assert.equal(await storedName(), 'Page exit');
  await demoName.fill('Switch edit');
  await empty.locator('[data-action=personal]').click();
  assert.equal(await storedName(), 'Switch edit');
  await empty.locator('.workspace-note').waitFor({ state: 'detached' });
  await empty.clock.fastForward(300);
  assert.equal(await empty.evaluate(() => JSON.parse(localStorage.getItem('matchmappe.v1.personal')).profile.cv), undefined);
  const recovery = await browser.newPage();
  recovery.setDefaultTimeout(3000);
  await recovery.addInitScript(() => {
    window.fetch = () => new Promise(resolve => document.addEventListener('release', () => resolve(new Response('[]')), { once: true }));
    const key = 'matchmappe.v1.personal';
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({
        profile: { roles: null, location: 42, cvStyle: 2, achievements: [], cv: { roles: [null, { id: 'good', title: 'Engineer' }] } },
        savedSearches: [null, { id: 's', name: 'Good', query: '', filters: {} }],
        people: [{ name: 'Invalid', company: 42 }],
        jobs: [null, { id: 'bad', role: 'Bad', company: 'Invalid', application: 42 }, { id: 'keep', role: 'Developer', company: 'Company', stage: 'Saved' }],
      }));
      localStorage.setItem('matchmappe.v1.live-feeds', JSON.stringify({ broken: { checkedAt: new Date() } }));
    }
  });
  await recovery.goto(page.url());
  await recovery.getByRole('alert').waitFor();
  assert.equal(await recovery.locator('[data-cv-field=title]').inputValue(), 'Engineer');
  await recovery.locator('[data-view=jobs]').first().click();
  await recovery.getByRole('button', { name: 'Developer' }).waitFor();
  await recovery.locator('[data-view=discover]').first().click();
  assert.equal(await recovery.locator('#saved-search option').count(), 2);
  await recovery.locator('[aria-controls=extra-filters]').click();
  const terms = recovery.locator('[name=include]');
  await terms.fill('unfinished');
  await recovery.evaluate(() => document.dispatchEvent(new Event('release')));
  await recovery.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
  assert.equal(await terms.inputValue(), 'unfinished');
  assert.ok(await terms.evaluate(input => document.activeElement === input));
  await recovery.locator('[data-view=profile]').first().click();
  const name = recovery.locator('[data-cv-profile=name]');
  await name.fill('Protect original');
  await recovery.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.equal(await recovery.evaluate(() => JSON.parse(localStorage.getItem('matchmappe.v1.personal')).jobs[0]), null);
  await recovery.evaluate(() => localStorage.setItem('matchmappe.v1.personal', '{broken'));
  await recovery.reload();
  await name.fill('Protect JSON');
  await recovery.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.equal(await recovery.evaluate(() => localStorage.getItem('matchmappe.v1.personal')), '{broken');
  await recovery.evaluate(() => localStorage.setItem('matchmappe.v1.personal', '{"profile":{"achievements":[]},"jobs":[]}'));
  await recovery.reload();
  await name.pressSequentially('Persist me');
  await recovery.reload();
  assert.equal(await name.inputValue(), 'Persist me');
  await recovery.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (...args) {
      if (document.title === 'retry') return write.apply(this, args);
      throw new Error('quota');
    };
  });
  await name.fill('Unsaved');
  await recovery.getByText(/changes could not be saved/i).first().waitFor();
  await recovery.getByText('Paste a CV', { exact: true }).click();
  await recovery.locator('#master-cv-text').fill('Unsaved text');
  await recovery.locator('#master-cv-form button').click();
  await recovery.locator('#master-cv-text').fill('Other');
  await recovery.locator('#master-cv-text').fill('Unsaved text');
  assert.equal(await recovery.locator('#master-cv-status').innerText(), 'Unsaved changes');
  await recovery.locator('[data-view=jobs]').first().click();
  await recovery.locator('[data-action=demo]').click();
  assert.equal(await recovery.locator('.workspace-note').count(), 0);

  await recovery.evaluate(() => { document.title = 'retry'; });
  await recovery.locator('[data-action=demo]').click();
  await recovery.locator('.workspace-note').waitFor();
  assert.equal(await recovery.evaluate(() => JSON.parse(localStorage.getItem('matchmappe.v1.personal')).profile.masterCv), 'Unsaved text');

  const blocked = await browser.newPage();
  await blocked.addInitScript(() => {
    localStorage.setItem('matchmappe.v1.personal', 'original');
    Storage.prototype.getItem = () => { throw new Error('blocked read'); };
  });
  await blocked.goto(page.url());
  await blocked.getByRole('alert').filter({ hasText: /could not read the original data/ }).waitFor();
  assert.equal(await blocked.getByRole('alert').locator('button').count(), 0);
  await blocked.locator('[data-cv-profile=name]').fill('No replacement');
  await blocked.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.equal(await blocked.evaluate(() => localStorage['matchmappe.v1.personal']), 'original');
  const context = await browser.newContext();
  context.setDefaultTimeout(4000);
  const first = await context.newPage();
  const second = await context.newPage();
  const nameInput = tab => tab.locator('[data-cv-profile=name]');
  const saved = (tab, mode = 'personal') => tab.evaluate(key => JSON.parse(localStorage.getItem('matchmappe.v1.' + key))?.profile.cv?.name, mode);
  const flush = tab => tab.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Reflect.deleteProperty(document, 'hidden');
  });
  const key = 'matchmappe.v1.personal';
  const damagedContact = JSON.stringify({
    profile: { achievements: [] }, jobs: [],
    people: [{ name: 'Good', company: 'Berlin' }, { name: 'Bad', company: 42 }],
  }, null, 2) + '\r\n';
  for (const raw of [damagedContact, '{broken JSON\n']) {
    const tab = await browser.newPage();
    tab.setDefaultTimeout(4500);
    await tab.goto(page.url());
    await tab.locator('nav [data-view=profile]').click();
    await nameInput(tab).waitFor();
    await tab.evaluate(({ key, raw }) => {
      localStorage.setItem(key, raw);
      localStorage.setItem(key + '.backup.previous', 'Earlier backup');
    }, { key, raw });
    await tab.reload();
    const alert = tab.getByRole('alert');
    const pending = tab.waitForEvent('download');
    await alert.getByText('Download the original data').click();
    assert.deepEqual(await readFile(await (await pending).path()), Buffer.from(raw));
    await nameInput(tab).fill('Before recovery');
    await flush(tab);
    assert.equal(await tab.evaluate(key => localStorage.getItem(key), key), raw);
    const resume = alert.getByText('Continue with the recovered records');
    await tab.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.includes('.backup.')) {
          Storage.prototype.setItem = set;
          throw new DOMException('Full', 'QuotaExceededError');
        }
        set.call(this, key, value);
      };
    });
    await resume.click();
    await alert.getByText(/Could not back up/).waitFor();
    await nameInput(tab).fill('Retry edit');
    await flush(tab);
    assert.equal(await tab.evaluate(key => localStorage.getItem(key), key), raw);
    await resume.click();
    await alert.waitFor({ state: 'detached' });
    const data = await tab.evaluate(() => ({ ...localStorage }));
    assert.equal(data[key + '.backup.previous'], 'Earlier backup');
    assert.ok(Object.keys(data).some(k => k.startsWith(key + '.backup.') && data[k] === raw));
    assert.equal(JSON.parse(data[key]).profile.cv.name, 'Retry edit');
    if (raw === damagedContact) assert.deepEqual(JSON.parse(data[key]).people, [{ name: 'Good', company: 'Berlin' }]);
    await nameInput(tab).fill('After recovery');
    await flush(tab);
    await tab.reload();
    assert.equal(await nameInput(tab).inputValue(), 'After recovery');
    assert.equal(await alert.count(), 0);
    await tab.close();
  }

  const about = await first.context().newPage();
  await about.goto(base + '/about');
  await about.locator('.welcome-hero').waitFor();
  await first.goto(page.url());
  await first.locator('nav [data-view=profile]').click();
  await nameInput(first).fill('First writer');
  await flush(first);
  await second.goto(page.url());
  await second.getByText(/Read-only. Another tab/).waitFor();
  assert.ok(await nameInput(second).isDisabled());
  assert.equal(await nameInput(second).inputValue(), 'First writer');
  await nameInput(first).fill('Later change');
  await flush(first);
  await second.locator('[data-cv-profile=name][value="Later change"]').waitFor();
  await second.locator('nav [data-view=jobs]').click();
  await second.locator('[data-action=demo]').click();
  await second.locator('.workspace-note').waitFor();
  await second.locator('nav [data-view=profile]').click();
  await nameInput(second).fill('Demo writer');
  await nameInput(first).fill('Personal writer');
  await Promise.all([flush(first), flush(second)]);
  assert.equal(await saved(first, 'demo'), 'Demo writer');
  assert.equal(await saved(second), 'Personal writer');
  await second.locator('[data-action=personal]').click();
  await second.getByText(/Read-only. Another tab/).waitFor();
  await second.locator('nav [data-view=profile]').click();
  await first.evaluate(() => {
    const key = 'matchmappe.v1.personal';
    const data = JSON.parse(localStorage.getItem(key));
    data.profile.cv.name = 'Final snapshot';
    localStorage.setItem(key, JSON.stringify(data));
  });
  await first.close();
  await second.locator('[data-cv-profile=name]:enabled').waitFor();
  assert.equal(await nameInput(second).inputValue(), 'Final snapshot');
  await nameInput(second).fill('New owner');
  await flush(second);
  assert.equal(await saved(second), 'New owner');
  await context.close();

  const history = await browser.newContext();
  history.setDefaultTimeout(5000);
  await history.addInitScript(() => {
    if (location.href === 'about:blank') return;
    window.fetch = async () => Response.json({ jobs: [] });
    const key = 'matchmappe.v1.personal';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
      profile: { achievements: [] },
      jobs: ['Alpha', 'Beta'].map(id => ({ id, role: id, company: 'Company', stage: 'Saved' })),
    }));
  });
  const owner = await history.newPage();
  const reader = await history.newPage();
  await owner.goto(page.url());
  await owner.locator('nav [data-view=profile]').click();
  await nameInput(owner).fill('Before history');
  await flush(owner);
  await reader.goto(page.url());
  await reader.getByText(/Read-only. Another tab/).waitFor();
  await reader.locator('nav [data-view=jobs]').click();
  await reader.locator('[data-job=Beta]').click();
  await reader.locator('[data-action=back-to-list]').click();
  await reader.locator('[data-job=Beta]').click();
  await reader.locator('[data-panel=interview]').first().click();
  await nameInput(owner).fill('After edit');
  await flush(owner);
  await reader.evaluate(() => window.dispatchEvent(new StorageEvent('storage', { key: 'matchmappe.v1.personal' })));
  assert.equal(await reader.locator('.role-title h2').innerText(), 'Beta');
  await reader.locator('#interview-round').waitFor();
  await owner.getByText('Paste a CV', { exact: true }).click();
  await owner.locator('#master-cv-text').fill('Still drafting');
  await owner.locator('nav [data-view=jobs]').click();
  await owner.locator('[data-action=add]').click();
  await owner.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await reader.locator('#interview-round:enabled').waitFor();
  await owner.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await owner.getByText(/Read-only. Another tab/).waitFor();
  assert.equal(await owner.locator('dialog[open]').count(), 0);
  await owner.locator('nav [data-view=profile]').click();
  assert.equal(await owner.locator('#master-cv-text').inputValue(), 'Still drafting');
  await reader.locator('nav [data-view=discover]').click();
  const feedCopy = tab => tab.evaluate(() => localStorage.getItem('matchmappe.v1.live-feeds'));
  await reader.waitForFunction(() => localStorage.getItem('matchmappe.v1.live-feeds') !== null);
  await reader.close();
  await owner.locator('#master-cv-text:enabled').waitFor();
  assert.equal(await owner.locator('#master-cv-text').inputValue(), 'Still drafting');
  await owner.locator('nav [data-view=discover]').click();
  for (let i = 0; i < 2; i++) {
    await owner.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
    const before = await feedCopy(owner);
    await owner.locator('[data-action=refresh-live]').click();
    await owner.waitForFunction(raw => localStorage.getItem('matchmappe.v1.live-feeds') !== raw, before);
  }
  await history.close();
  const unlocked = await browser.newContext();
  unlocked.setDefaultTimeout(4000);
  await unlocked.addInitScript(() => {
    Object.defineProperty(navigator, 'locks', { value: undefined });
    Object.defineProperty(crypto, 'randomUUID', { value: undefined });
  });
  const a = await unlocked.newPage();
  const b = await unlocked.newPage();
  await Promise.all([a.goto(page.url()), b.goto(page.url())]);
  for(const tab of [a,b]) await tab.locator('nav [data-view=profile]').click();
  await a.getByText(/Tab locking is unavailable/).waitFor();
  assert.ok(await a.locator('[data-add-cv-entry=roles]').isVisible());
  await a.locator('[data-add-cv-entry=roles]').click();
  await a.locator('[data-cv-field=title]').fill('Engineer');
  await nameInput(a).fill('Saved elsewhere');
  await flush(a);
  await nameInput(b).fill('Keep locally');
  await flush(b);
  assert.equal(await saved(a), 'Saved elsewhere');
  assert.equal(await nameInput(b).inputValue(), 'Keep locally');
  await b.getByRole('button', { name: 'Discard edits and reload' }).click();
  await b.locator('[data-cv-profile=name][value="Saved elsewhere"]').waitFor();
  await a.evaluate(() => localStorage.removeItem('matchmappe.v1.personal'));
  await nameInput(b).fill('Keep after deletion');
  await flush(b);
  assert.equal(await saved(a), undefined);
  await unlocked.close();
  const deletion = await browser.newContext();
  deletion.setDefaultTimeout(5000);
  const erase = await deletion.newPage();
  await erase.goto(base + '/app');
  await erase.locator('nav [data-view=profile]').click();
  await erase.locator('[data-cv-profile=name]').fill('Fictional candidate');
  await erase.evaluate(() => {
    localStorage.setItem('matchmappe.v1.personal.backup.test','backup');
    localStorage.setItem('matchmappe.v1.demo','{}');
    localStorage.setItem('other-app','keep');
  });
  await erase.getByText('Local data',{exact:true}).click();
  const remove = erase.getByRole('button',{name:'Delete local Matchmappe data'});
  await remove.click();
  await erase.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(await erase.locator('[data-cv-profile=name]').inputValue(),'Fictional candidate');
  const mirror = await erase.context().newPage();
  await mirror.goto(base + '/app');
  await mirror.getByText(/Read-only. Another tab/).waitFor();
  assert.equal(await nameInput(mirror).inputValue(),'Fictional candidate');
  await remove.click();
  await Promise.all([mirror.waitForEvent('load'),erase.waitForEvent('load'),erase.getByRole('button',{name:'Delete permanently'}).click()]);
  for(const tab of [erase,mirror]) await tab.locator('nav [data-view=profile]').click();
  assert.equal(await erase.locator('[data-cv-profile=name]').inputValue(),'');
  assert.deepEqual(await erase.evaluate(()=>({...localStorage})),{'other-app':'keep'});
  assert.equal(await nameInput(mirror).inputValue(),'');
  await mirror.close();
  await deletion.close();
  const cvReview = await browser.newPage();
  try {
    await cvReview.addInitScript(() => {
      if (!localStorage.getItem('matchmappe.v1.personal')) localStorage.setItem('matchmappe.v1.personal', JSON.stringify({
        profile: { achievements: [] },
        jobs: [{ id: 'impact', role: 'Analytics Engineer', company: 'Example', stage: 'Saved',
          application: 'Built dashboards to track enrolment.\nKept the source data.', claimChecked: true }],
      }));
    });
    await cvReview.goto(page.url());
    await cvReview.getByRole('button', { name: 'Tracker', exact: true }).click();
    await cvReview.getByRole('button', { name: 'Analytics Engineer', exact: true }).click();
    await cvReview.getByRole('button', { name: 'Tailor CV', exact: true }).click();
    const draft = cvReview.getByLabel('CV draft');
    await draft.press('Control+Home');
    await cvReview.getByRole('button', { name: 'Improve bullet impact' }).click();
    const impact = cvReview.getByRole('dialog', { name: 'Describe the impact' });
    const answer = impact.getByRole('textbox');
    assert.equal(await answer.count(), 1);
    await answer.fill('I did not measure it');
    const use = impact.getByRole('button', { name: 'Use revised bullet' });
    assert.ok(await use.isDisabled());
    await answer.fill('Enrolment rose from 12% to 18% over three months');
    assert.equal(await impact.locator('[data-impact-preview] mark').textContent(), 'Enrolment rose from 12% to 18% over three months.');
    assert.equal(await draft.inputValue(), 'Built dashboards to track enrolment.\nKept the source data.');
    await use.click();
    const revised = 'Built dashboards to track enrolment. Enrolment rose from 12% to 18% over three months.\nKept the source data.';
    assert.equal(await draft.inputValue(), revised);
    assert.equal(await cvReview.locator('[name=claimChecked]').isChecked(), false);
    await cvReview.waitForFunction(text => JSON.parse(localStorage.getItem('matchmappe.v1.personal')).jobs[0].application === text, revised);
    await cvReview.reload();
    await cvReview.getByRole('button', { name: 'Tracker', exact: true }).click();
    await cvReview.getByRole('button', { name: 'Analytics Engineer', exact: true }).click();
    await cvReview.getByRole('button', { name: 'Tailor CV', exact: true }).click();
    assert.equal(await draft.inputValue(), revised);
  } finally {
    await cvReview.close();
  }
  assert.deepEqual(errors, []);
} finally {
  server.kill();
  await browser.close();
}
