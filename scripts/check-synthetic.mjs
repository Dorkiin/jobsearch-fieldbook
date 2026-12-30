import { chromium } from 'playwright';
import assert from 'node:assert/strict';

export async function check(site,password,live) {
  assert.equal(site,'https://fieldbook-synthetic-eu.onrender.com');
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
        : req.method()==='POST' && url.pathname==='/api/cv-assist' && req.postData()==='{"consent":true,"fixture":"demo1"}');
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
    const second=await session();
    const empty=tab=>tab.evaluate(()=>!localStorage.length&&!sessionStorage.length&&!document.cookie);
    await first.locator('#start').click();
    const dialog=first.locator('dialog[open]');
    await dialog.locator('[data-consent]').waitFor();
    assert.equal(calls,0);
    assert.ok(await dialog.locator('[data-assist]').isDisabled());
    await dialog.locator('[data-cancel]').click();
    await first.locator('#start').click();
    await dialog.locator('[data-consent]').check();
    await dialog.locator('[data-assist]').click();
    await dialog.locator('[data-assist-result]').waitFor({state:'attached',timeout:65000});
    console.log('Hosted assist status',statuses);
    assert.deepEqual(statuses,[live?200:503]);
    assert.ok(await dialog.locator('[data-confirm]').isDisabled());
    if(live) assert.equal(await dialog.locator('[data-editor-section=roles] [data-cv-field=organisation]').first().inputValue(),'Vela AG');
    await dialog.locator('[data-reviewed]').check();
    await dialog.locator('[data-confirm]').click();
    await first.locator('main > label textarea').fill('FICTION draft A');
    await first.reload();
    assert.ok(await first.evaluate(()=>JSON.parse(sessionStorage.getItem('fieldbook.stage.profile')).cv.importSource.includes('robin@example.invalid')));
    assert.equal(await first.locator('main > label textarea').inputValue(),'FICTION draft A');
    assert.ok(await empty(second));
    await second.locator('main > label textarea').fill('FICTION draft B');
    await second.locator('#start').click();

    const other=second.locator('dialog[open]');
    await other.locator('[data-consent]').check();
    await other.locator('[data-assist]').click();
    await other.getByText('No suggestion applied. Review the original text and edit manually.').waitFor();
    assert.deepEqual(statuses,live?[200,429]:[503,503]);
    const manual=other.locator('.master-cv textarea').first();
    assert.match(await manual.inputValue(),/Vela AG/);
    await manual.fill('FICTION manual');
    await other.locator('[data-reviewed]').check();
    await other.locator('[data-confirm]').click();
    assert.ok(await second.evaluate(()=>sessionStorage.getItem('fieldbook.stage.profile').includes('FICTION manual')));
    for(const page of [first,second]){
      await page.evaluate(()=>localStorage.setItem('jobsearch-fieldbook.v1.personal.backup.test',sessionStorage.getItem('fieldbook.stage.profile')));
      page.once('dialog',d=>d.accept());
      await Promise.all([page.waitForEvent('load'),page.locator('#erase').click()]);
      await page.reload();
      assert.ok(await empty(page));
      if(page===first) assert.equal(await second.locator('main > label textarea').inputValue(),'FICTION draft B');
    }
    assert.equal(calls,2);
    assert.equal(violations,0);
    console.log('Consent, isolation, manual recovery, erasure and request checks passed');
  } finally {await browser.close();}
}