import { samples } from '../src/server/synthetic.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

export async function check(site,password,live) {
  if(live || !/^http:\/\/127\.0\.0\.1:\d+$/.test(site)) assert.equal(site,'https://fieldbook-synthetic-eu.onrender.com');
  const anonymous=await fetch(site,{redirect:'error'});
  assert.equal(anonymous.status,401);
  const browser=await chromium.launch({channel:'chrome'});
  let violations=0;
  let calls=0;
  const statuses=[];
  async function session() {
    const context=await browser.newContext({httpCredentials:{origin:site,username:'tester',password},serviceWorkers:'block'});
    await context.route('**/*',route=>{
      const req=route.request();
      const url=new URL(req.url());
      const allowed=url.origin===site && !url.search && (req.method()==='GET' ?
        /^\/(?:[\w.-]+\.(?:mjs|css|svg)|(?:assets|domain|readers)\/[\w.-]+)?$/.test(url.pathname)
        : req.method()==='POST' && url.pathname==='/api/cv-assist' && req.postData()===JSON.stringify({consent:true,fixture:calls===0?'demo1':'demo2'}));
      if(!allowed){violations++;return route.abort();}
      if(req.method()==='POST') calls++;
      return route.continue();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror',()=>violations++);
    page.on('console',msg=>{if(/Robin|Vela|FICTION|@example|Built dashboards/i.test(msg.text())) violations++;});
    page.on('response',response=>{
      if(response.url()===site+'/api/cv-assist') statuses.push(response.status());
    });
    await page.goto(site);
    return page;
  }
  try{
    const first=await session();
    await first.getByRole('button',{name:'Application answers',exact:true}).click();
    await first.getByRole('button',{name:'Content',exact:true}).click();
    const second=await session();
    await second.setViewportSize({width:390,height:844});
    await second.locator('[data-action=import-cv]').waitFor();
    assert.ok(await second.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const empty=tab=>tab.evaluate(()=>!localStorage.length&&!sessionStorage.length&&!document.cookie);
    const start = tab=>tab.locator('[data-action=import-cv]').click();
    await start(first);
    const dialog=first.locator('dialog[open]');
    await dialog.getByText('Try Robin Example').click();
    await dialog.locator('[data-consent]').waitFor();
    assert.equal(calls,0);
    assert.ok(await dialog.locator('[data-assist]').isDisabled());
    await dialog.locator('[data-cancel]').click();
    await start(first);
    await dialog.locator('summary').first().click();
    await dialog.locator('textarea').first().fill(samples.demo1.replace('Robin','Fiction'));
    await dialog.locator('[data-map]').click();
    await dialog.getByText(/Local review only/).waitFor();
    assert.equal(await dialog.locator('[data-assist]').count(),0);
    await dialog.locator('[data-cancel]').click();
    await start(first);
    const writer=await browser.newPage();
    await writer.setContent('<pre>'+samples.demo1+'</pre>');
    const buffer=await writer.pdf();
    await writer.close();
    await dialog.locator('input[type=file]').setInputFiles({name:'fictional.pdf',mimeType:'application/pdf',buffer});
    const preview=dialog.locator('section:has([data-consent]) pre');
    await preview.waitFor({timeout:4500}).catch(async error=>{
      console.log('Import diagnostics',violations,await dialog.locator('[role=status]').allTextContents());
      throw error;
    });
    assert.equal(await preview.textContent(),'Analyst\n2020\nVela AG\nBuilt dashboards.');
    assert.equal(calls,0);
    await dialog.locator('[data-consent]').check();
    await dialog.locator('[data-assist]').click();
    await dialog.locator('[data-assist-result]').waitFor({state:'attached',timeout:65000});
    console.log('Hosted assist status',statuses);
    assert.deepEqual(statuses,[live?200:503]);
    assert.ok(await dialog.locator('[data-confirm]').isDisabled());
    if(live) assert.equal(await dialog.locator('[data-editor-section=roles] [data-cv-field=organisation]').first().inputValue(),'Vela AG');
    await dialog.locator('[data-reviewed]').check();
    await dialog.locator('[data-confirm]').click();
    await first.reload();
    const profile=tab=>tab.evaluate(()=>JSON.parse(sessionStorage.getItem('jobsearch-fieldbook.v1.personal')).profile);
    const cv=(await profile(first)).cv;
    assert.equal(cv.importSource,samples.demo1);
    console.log('Token counts',cv.importStats.inputTokens,cv.importStats.outputTokens);
    assert.ok(await empty(second));
    await start(second);
    const other=second.locator('dialog[open]');
    await other.getByText('Try Lina Sample').click();
    await other.locator('[data-consent]').check();
    await other.locator('[data-assist]').click();
    await other.getByText('No suggestion applied. Review the original text and edit manually.').waitFor();
    assert.deepEqual(statuses,live?[200,429]:[503,503]);
    const manual=other.locator('.master-cv textarea').first();
    assert.match(await manual.inputValue(),/Delta GmbH/);
    await manual.fill('FICTION manual');
    await other.locator('[data-reviewed]').check();
    await other.locator('[data-confirm]').click();
    assert.ok(await second.evaluate(()=>sessionStorage.getItem('jobsearch-fieldbook.v1.personal').includes('FICTION manual')));
    for(const page of [first,second]){
      await page.evaluate(()=>{const data=sessionStorage.getItem('jobsearch-fieldbook.v1.personal');localStorage.setItem('jobsearch-fieldbook.v1.personal.backup.test',data);sessionStorage.setItem('jobsearch-fieldbook.v1.personal.backup.test',data);sessionStorage.setItem('fieldbook.stage.draft','FICTION draft');});
      page.once('dialog',d=>d.accept());
      await Promise.all([page.waitForEvent('load'),page.locator('#erase').click()]);
      await page.reload();
      assert.ok(await empty(page));
      if(page===first) assert.equal((await profile(second)).masterCv,'FICTION manual');
    }
    assert.equal(calls,2);
    assert.equal(violations,0);
    const mobile=second;
    if(live) await new Promise(resolve=>setTimeout(resolve,15100));
    await mobile.locator('button[data-view=jobs]').first().click();
    await mobile.locator('[data-action=demo]').click();
    await mobile.locator('button[data-job=linden]:visible').first().click();
    await mobile.locator('button[data-panel=application]:visible').first().click();
    const draft=mobile.locator('#application-form [name=application]');
    await draft.waitFor();
    assert.equal(await draft.inputValue(),'');
    await mobile.locator('[data-sample-lines]').click();
    const original=await draft.inputValue();
    const remaining=original.split('\n')[1];
    const editor=mobile.locator('dialog[open]');
    const ask=editor.locator('section button');
    assert.ok(await ask.isDisabled());
    await editor.locator('section input').check();
    await mobile.route('**/api/bullet-assist',route=>{
      assert.ok(['{"consent":true,"fixture":"sql01"}','{"consent":true,"fixture":"art02"}'].includes(route.request().postData()));
      if(!live && route.request().postData().includes('sql01')) return route.fulfill({json:{
        status:'suggest',edits:[{start:0,end:'Gave four teams weekly reports and built SQL models for order tracking.'.length,
        replacement:'Built SQL models for order tracking and gave four teams weekly reports.',evidenceIds:['original']}]
      }});
      return route.continue();
    });
    const answer=mobile.waitForResponse(r=>r.url()===site+'/api/bullet-assist',{timeout:65000});
    await ask.click();
    assert.equal((await answer).status(),200);
    {
      await editor.getByText(/Mistral EU preview/).waitFor();
      const revision=await editor.locator('[data-revision]').inputValue();
      assert.equal(revision,'Built SQL models for order tracking and gave four teams weekly reports.');
      assert.equal(await draft.inputValue(),original);
      const apply=editor.locator('[data-replace]');
      assert.ok(await apply.isDisabled());
      assert.ok(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth));
      await editor.locator('[data-reviewed-line]').check();
      await editor.locator('[data-revision]').fill(revision+' ');
      assert.ok(await apply.isDisabled());
      await editor.locator('[data-revision]').fill(revision);
      await editor.locator('[data-reviewed-line]').check();
      await apply.click();
      assert.equal(await draft.inputValue(),revision+'\n'+remaining);
      await mobile.waitForFunction(()=>sessionStorage.getItem('jobsearch-fieldbook.v1.demo')?.includes('Built SQL models for order tracking'));
    }
    if(!live){
      await draft.fill(original);
      await mobile.locator('[data-action=edit-lines]').click();
      await editor.locator('select').selectOption('1');
      await editor.locator('section input').check();
      await ask.click();
      await editor.getByText(/Suggestion unavailable/).waitFor();
      assert.ok(await editor.locator('[data-replace]').isDisabled());
      await editor.locator('[data-dismiss]').click();
    }
    await draft.fill('FICTION user edits');
    await mobile.locator('[data-action=edit-lines]').click();
    assert.ok(await editor.locator('section input').isHidden());
    await editor.locator('[data-dismiss]').click();
    mobile.once('dialog',d=>d.accept());
    await Promise.all([mobile.waitForEvent('load'),mobile.locator('#erase').click()]);
    assert.ok(await empty(mobile));
    assert.equal(violations,0);
    console.log('Bullet review and deletion passed');
    console.log('Consent, isolation, manual recovery, erasure and request checks passed');
  } finally {await browser.close();}
}