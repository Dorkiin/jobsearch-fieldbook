import { capture } from './capture.mjs';
import { replay } from './replay.mjs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { declarations } from '../pilot/question-fixture.mjs';
import { snapshots } from '../pilot/boards.mjs';

const boards=await snapshots(true);
const browser=await chromium.launch({channel:'chrome'});
const server=spawn(process.execPath,['dist/server/main.mjs'],{env:{...process.env,PORT:'0',FIELDBOOK_LOCAL_MODEL:''}});
const [line]=await once(server.stdout,'data');
const base=String(line).trim().split(' ').at(-1)+'/';
try {
  const page=await browser.newPage({serviceWorkers:'block'});
  const blocked=[],reads=[];
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>blocked.push(e.message.slice(0,120)));
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request();
    if (req.method()==='GET' && req.url().startsWith(base)) return route.continue();
    if (req.method()==='GET' && boards.some(b=>b.api===req.url())) {
      reads.push(req.url());
      return route.continue();
    }
    blocked.push(req.method()+' '+new URL(req.url()).host);
    return route.abort();
  });
  const generator=await browser.newPage();
  await generator.setContent('<pre>Robin Example\nrobin@example.invalid\n+49 151 00000000\nExperience\n2019-2026\nData Engineer @ Example Studio\n- Built SQL models for product analytics.\nSkills\nSQL, Python</pre>');
  const buffer=await generator.pdf();
  await generator.close();
  const hash=createHash('sha256').update(buffer).digest('hex');
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.goto(base);
  await page.locator('#app button').first().waitFor();
  if (await button('Continue').isVisible()) await button('Continue').click();
  await page.locator('[data-action=import-cv]').click();
  await page.locator('.cv-import input[type=file]').setInputFiles({name:'robin.pdf',mimeType:'application/pdf',buffer});
  await page.locator('[data-confirm]').waitFor();
  if (await page.locator('[data-reviewed]').isVisible()) await page.locator('[data-reviewed]').check();
  await page.locator('[data-confirm]').click();
  const answers={first_name:'Robin',last_name:'Example',country:'Germany',phone:'15100000000',
    email:'robin@example.invalid',linkedin:'https://example.invalid/robin',desired:'85000',salary:'85000',
    availability:'1 April 2027',relocation:'Yes',office:'Yes',heard:'LinkedIn Company Post',source:'Other - Job Site',
    previous:'No',rights:'Only in the European Union.'};
  for (const [i,{job,controls,api}] of boards.entries()) {
    await button('Tracker').click();
    await page.locator('[data-action=add]').first().click();
    const form=page.locator('#job-form');
    for (const key of ['company','role','url','location']) await form.locator('[name='+key+']').fill(job[key]);
    await form.locator('[type=submit]').click();
    const [response]=await Promise.all([page.waitForResponse(api,{timeout:16000}),page.locator('.tab[data-panel=apply]').click()]);
    assert.equal(response.status(),200);
    const panel=page.locator('#application-questions');
    const trigger=panel.locator('[data-rehearse]');
    await trigger.waitFor();
    assert.ok(await trigger.isDisabled());
    const reused=await panel.locator('dd').count();
    assert.equal(reused,i?6:0);
    const expected=new Map();
    for (const c of controls.filter(c=>'key' in c)) {
      const value=c.key?answers[c.key]:declarations.get(c.label);
      if (!value) { assert.ok(!c.required); continue; }
      expected.set(c.name,value);
      const prompt=panel.locator('[data-question="'+c.name+'"]');
      if (!await prompt.count()) continue;
      if (!c.required && !await prompt.isVisible()) await panel.locator('[data-optional] summary').click();
      const field=prompt.locator('[name=value]');
      if (['first_name','last_name','country','phone','email'].includes(c.key)) assert.equal(await field.inputValue(),value);
      else if (c.choices.length) await field.selectOption({label:value});
      else await field.fill(value);
      if (['first_name','last_name','country','phone','email','linkedin'].includes(c.key))
        await prompt.getByRole('checkbox').check();
      await prompt.getByRole('button').click();
    }
    await trigger.click();
    const modal=page.locator('dialog.rehearsal');
    for (const [name,value] of expected) assert.equal(await modal.locator('[name="'+name+'"]').inputValue(),value);
    for (const c of controls.filter(c=>'manual' in c)) {
      const field=modal.locator('[name="'+c.name+'"]');
      assert.equal(await field.inputValue(),'');
      if (c.name==='city') await field.fill('Berlin');
      else await field.selectOption({label:c.name.startsWith('demographic_')?"I don't wish to answer":'I confirm'});
    }
    const check=modal.getByRole('button',{name:'Check local copy'});
    await check.click();
    const status=modal.locator('[role=status]');
    assert.match(await status.innerText(),/Check your answers/);
    await modal.getByRole('checkbox').check();
    await check.click();
    await status.filter({hasText:hash}).waitFor();
    assert.equal((await status.innerText()).includes('Manual steps remain'),i===2);
    const values=await modal.locator('[data-fields] [name]').evaluateAll(list=>
      Object.fromEntries(list.map(el=>[el.getAttribute('name'),el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement ? el.value:''])));
    const plans=controls.filter(c=>c.name!=='city' && values[c.name]).map(c=>({
      key:c.name,name:c.name.replace(/^demographic_/,''),choices:c.choices,label:c.label
    }));
    const resources=await capture(browser,job.url);
    const image=await replay(browser,resources,plans,{answers:values,file:{name:'robin.pdf',data:buffer.toString('base64')}},job.url);
    assert.ok(image.length>1000);
    await page.setViewportSize({width:390,height:844});
    assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth));
    console.log(job.company,{reused,mirrored:expected.size,manual:controls.filter(c=>'manual' in c).length,pdf:true});
    await modal.locator('input[type=file]').setInputFiles([]);
    assert.ok(!await modal.getByRole('checkbox').isChecked());
    assert.equal(await status.innerText(),'');
    await modal.getByRole('button',{name:'Close'}).click();
    const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('jobsearch-fieldbook.v1.personal')));
    assert.ok(saved.jobs.every(j=>j.stage==='Saved'));
    assert.equal(saved.profile.answers.length,6);
    assert.ok(!JSON.stringify(saved).includes('I confirm'));
    await page.setViewportSize({width:1280,height:850});
  }
  assert.deepEqual(blocked,[]);
  assert.deepEqual(reads,boards.map(b=>b.api));
  console.log('Candidate page external requests: three public GETs');
} finally { server.kill(); await browser.close(); }
