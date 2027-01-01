import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Two HTTPS origins served exclusively from the local build in a fresh browser.
const legacy = 'https://jobsearch-fieldbook.onrender.com';
const current = 'https://matchmappe.de';
const personal = 'jobsearch-fieldbook.v1.personal';
const raw = JSON.stringify({
  profile:{cv:{name:'Example Person', summary:'Büro München'}, masterCv:'Fictional CV', achievements:[]},
  jobs:[{id:'one',role:'Analyst',company:'Example Studio',stage:'Saved',application:'A draft',coverLetter:'Fictional letter'}],
  people:[{name:'Example contact'}], companies:[{name:'Example Studio'}],
  savedSearches:[{id:'s',name:'Local search',query:'Analyst',filters:{}}],
});
const browser = await chromium.launch({channel:'chrome'});
try {
  const context = await browser.newContext({ viewport:{width:390,height:844},acceptDownloads:true });
  context.setDefaultTimeout(5000);
  const network = [];
  await context.route('**/*', async route => {
    const request = route.request();
    const {origin,pathname} = new URL(request.url());
    if (![legacy,current].includes(origin) || request.method() !== 'GET' || pathname.includes('..')) {
      network.push(request.method());
      return route.abort();
    }
    const asset = pathname.replace(/^\/(app|about)\/?$/, '/index.html');
    return route.fulfill({ path:'dist/web'+(asset==='/' ? '/index.html' : asset) });
  });
  const get = page => page.evaluate(k=>localStorage.getItem(k),personal);
  const source = await context.newPage();
  await source.goto(legacy);
  await source.evaluate(({personal,raw})=>{
    localStorage.setItem(personal,raw);
    localStorage.setItem(personal+'.backup.test','excluded recovery data');
    localStorage.setItem(personal.replace('.personal','.demo'),'excluded demo data');
  },{personal,raw});
  await source.reload();
  const local = async page => {
    await page.locator('nav [data-view=profile]').first().click();
    await page.getByText('Local data',{exact:true}).click();
  };
  await local(source);
  await source.locator('[data-action=make-copy]').click();
  await source.getByText('Prepare encrypted copy',{exact:true}).click();
  const link = source.locator('a[download]');
  await link.waitFor();
  const code = await source.locator('dialog[open] input[readonly]').inputValue();
  const [file] = await Promise.all([source.waitForEvent('download'),link.click()]);
  const buffer = await readFile(await file.path());
  for (const word of ['Fictional CV','Example Person',code]) assert.ok(!buffer.includes(word));
  assert.equal(await get(source),raw);
  const target = await context.newPage();
  await target.goto(current);
  const start = () => target.locator('[data-action=restore-copy]').click();
  await start();
  const input = target.locator('dialog[open] input[type=file]');
  const review = async (data, secret) => {
    await input.setInputFiles({name:file.suggestedFilename(),mimeType:'application/octet-stream',buffer:data});
    await target.locator('dialog[open] input[type=password]').fill(secret);
    await target.getByText('Check file',{exact:true}).click();
  };
  const wrong = (code[0]==='a'?'b':'a') + code.slice(1);
  const tampered = Buffer.from(buffer);
  tampered[tampered.length-1] ^= 1;
  for (const [data,secret] of [[buffer,wrong],[tampered,code],[buffer.subarray(0,-1),code]]) {
    await review(data,secret);
    await target.getByText(/Nothing was imported/).waitFor();
    assert.equal(await get(target),null);
  }
  await review(buffer,code);
  await target.getByText(/Tracked jobs: 1/).waitFor();
  await target.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(await get(target),null);
  await review(buffer,code);
  const accept = target.getByRole('button',{name:'Save workspace',exact:true});
  await target.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.endsWith('.personal')) {
        Storage.prototype.setItem = write;
        throw new DOMException('Full','QuotaExceededError');
      }
      write.call(this,key,value);
    };
  });
  await accept.click();
  await target.getByText(/Could not save the copy/).waitFor();
  assert.equal(await get(target),null);
  await review(buffer,code);
  await Promise.all([target.waitForEvent('load'),accept.click()]);
  assert.equal(await get(target),raw);
  await local(target);
  assert.equal(await target.locator('[data-cv-profile=name]').inputValue(),'Example Person');
  await start();
  await target.getByText('Check file',{exact:true}).click();
  await target.getByText(/empty workspace/).waitFor();
  assert.equal(await get(target),raw);
  assert.equal(await get(source),raw);
  assert.deepEqual(network,[]);
  console.log('Offline domain transfer verified with fictional records');
} finally {
  await browser.close();
}
