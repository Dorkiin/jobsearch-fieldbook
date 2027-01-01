// Run after ingestion. The candidate and every answer are fictional.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { capture } from './preview/capture.mjs';
import { replay } from './preview/replay.mjs';

const browser=await chromium.launch({channel:'chrome'});
const remote=process.env.MATCHMAPPE_STAGING_URL;
const server=remote ? null : spawn(process.execPath,['dist/server/main.mjs'],{env:{...process.env,PORT:'0',MATCHMAPPE_LOCAL_MODEL:''}});
try {
  const base=remote ? new URL("/",remote).href : String((await once(server.stdout,'data'))[0]).trim().split(' ').at(-1)+'/';
  const page=await browser.newPage({serviceWorkers:'block'});
  const reads=[],blocked=[];
  page.setDefaultTimeout(9000);
  await page.route('**/*',route=>{
    const req=route.request();
    if (req.method()==='GET' && req.url().startsWith(base)) return route.continue();
    if (req.method()==='GET' && /^https:\/\/boards-api\.greenhouse\.io\/v1\/boards\/flaconi\/jobs\/\d+\?questions=true$/.test(req.url())) {
      reads.push(req.url());
      return route.continue();
    }
    blocked.push(req.method()+' '+new URL(req.url()).host);
    return route.abort();
  });
  const doc=await browser.newPage();
  await doc.setContent('<pre>Robin Example\nrobin@example.invalid\n+49 151 00000000\nExperience\n2019-2026\nClient Advisor @ Example Store\n- Helped customers choose fragrances.\nSkills\nCustomer service, sales</pre>');
  const buffer=await doc.pdf();
  await doc.close();
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.goto(base);
  await page.locator('[data-action=import-cv]').click();
  await page.locator('.cv-import input[type=file]').setInputFiles({name:'robin.pdf',mimeType:'application/pdf',buffer});
  await page.locator('[data-confirm]').waitFor();
  if (await page.locator('[data-reviewed]').isVisible()) await page.locator('[data-reviewed]').check();
  await page.locator('[data-confirm]').click();
  const [response]=await Promise.all([page.waitForResponse(base+'api/listings'),page.locator('nav [data-view=discover]').first().click()]);
  const entries=await response.json();
  const jobs=entries.flatMap(e=>e.jobs).filter(j=>j.segment);
  assert.equal(new Set(jobs.map(j=>j.canonicalId)).size,jobs.length);
  assert.equal(new Set(jobs.map(j=>j.url)).size,jobs.length);
  await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
  const sector=page.locator('select[name=segment]');
  const results=page.locator('[data-live-option]');
  for (const segment of new Set(jobs.map(j=>j.segment))) {
    await sector.selectOption(segment);
    assert.equal(await results.count(),jobs.filter(j=>j.segment===segment).length);
    console.log(segment,await results.count());
  }
  await sector.selectOption('retail');
  assert.equal(await results.count(),jobs.length);
  for (const [name,value,key] of [['employment','Part-time','employment'],['language','german-required','languageEvidence']]) {
    const field=page.locator('select[name="'+name+'"]');
    await field.selectOption(value);
    assert.equal(await results.count(),jobs.filter(j=>j[key]===value).length);
    await field.selectOption('');
  }
  const role=jobs.find(j=>j.parent==='flaconi' && /parfum/i.test(j.role));
  assert.ok(role);
  await page.locator('[data-live-option="'+role.feedId+'"]').click();
  await button('Save and review').click();
  await button('Tailor CV').click();
  await button('Start with my CV').click();
  await button('Apply').click();
  assert.ok(await page.locator('[name=claimChecked]').isVisible());
  await page.locator('[name=claimChecked]').check();
  const [questionnaire]=await Promise.all([page.waitForResponse(r=>r.url().includes('questions=true')),button('Apply').click()]);
  const data=await questionnaire.json();
  assert.equal(new URL(data.absolute_url).pathname,new URL(role.url).pathname);
  const panel=page.locator('#application-questions');
  const preview=panel.locator('[data-rehearse]');
  await preview.waitFor();
  assert.ok(await preview.isDisabled());
  const answers=new Map([['first_name','Robin'],['last_name','Example'],['email','robin@example.invalid'],
    ['phone','15100000000'],['country','Germany'],['preferred_name','Robin'],
    ['Wie viele Stunden pro Woche möchtest du arbeiten?','38'],
    ['Wohnst du bereits in Berlin oder Umgebung? Falls nicht, wärst du bereit für diese Stelle umzuziehen?','Yes'],
    ['Wie schätzt du deine Deutschkenntnisse ein?','C1'],['Wie schätzt du deine Englischkenntnisse ein?','C1'],
    ['Was ist deine Gehaltsvorstellung?','35.001€-40.000€'],
    ['Benötigst du Unterstützung bei der Beantragung eines Visums oder einer Arbeitserlaubnis, um in Deutschland arbeiten zu können?','No'],
    ['Erzähl uns von deinem Lieblingsparfum.','Ich mag leichte Düfte mit Bergamotte und Zedernholz.']]);
  const optional=panel.locator('[data-optional] summary');
  if (await optional.isVisible()) await optional.click();
  const plans=[];
  for (const q of data.questions) {
    const f=q.fields[0];
    if (['resume','cover_letter'].includes(f.name)) continue;
    plans.push({key:f.name,name:f.name,label:q.label,choices:(f.values || []).map(v=>v.label)});
    if (q.label.includes('Datenschutzerklärung')) continue;
    const value=answers.get(f.name) || answers.get(q.label);
    assert.ok(value,q.label);
    const prompt=panel.locator('[data-question="'+f.name+'"]');
    const input=prompt.locator('[name=value]');
    if (f.values?.length) await input.selectOption({label:value});
    else if (!await input.inputValue()) await input.fill(value);
    assert.equal(await input.inputValue(),value);
    await prompt.getByRole('button').click();
  }
  const country=panel.locator('[data-question="country"]');
  assert.equal(await country.locator('[name=value]').inputValue(),'Germany');
  await country.getByRole('button').click();
  await preview.click();
  const modal=page.locator('dialog.rehearsal');
  const consent=modal.locator('select:enabled');
  assert.equal(await consent.inputValue(),'');
  await consent.selectOption({label:'Bestätigen'});
  await button('Check local copy').click();
  assert.match(await modal.locator('[role=status]').innerText(),/Check your answers/);
  await modal.getByRole('checkbox').check();
  await button('Check local copy').click();
  await modal.locator('[role=status]').filter({hasText:createHash('sha256').update(buffer).digest('hex')}).waitFor();
  const values=await modal.locator('[data-fields] [name]').evaluateAll(list=>Object.fromEntries(list.map(el=>[el.getAttribute('name'),
    el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement ? el.value:''])));
  assert.equal(reads.length,1);
  assert.deepEqual(blocked,[]);
  console.log('Candidate reviewed',Object.keys(values).length,'fields and PDF in Matchmappe',role.url);
  const resources=await capture(browser,role.url);
  const image=await replay(browser,resources,plans,{answers:values,file:{name:'robin.pdf',data:buffer.toString('base64')}},role.url);
  assert.ok(image.length>1000);
  console.log('Offline employer controls verified. No submission.');
} finally { server?.kill(); await browser.close(); }
