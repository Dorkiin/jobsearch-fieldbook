import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Back up and restore between isolated profiles on the same origin.
const current = 'https://matchmappe.de';
const personal = 'matchmappe.v1.personal';
const raw = JSON.stringify({
  profile:{cv:{name:'Example Person', summary:'Büro München'}, masterCv:'Fictional CV', achievements:[]},
  jobs:[{id:'one',role:'Analyst',company:'Example Studio',stage:'Saved',application:'A draft',coverLetter:'Fictional letter'}],
  people:[{name:'Example contact'}], companies:[{name:'Example Studio'}],
  savedSearches:[{id:'s',name:'Local search',query:'Analyst',filters:{}}],
});
const browser = await chromium.launch({channel:'chrome'});
try {
  const network = [];
  const profile = async (prefix) => {
    const context = await browser.newContext({ viewport:{width:390,height:844},acceptDownloads:true });
    context.setDefaultTimeout(5000);
    await context.route('**/*', async route => {
      const request = route.request();
      const {origin,pathname} = new URL(request.url());
      if (origin !== current || request.method() !== 'GET' || pathname.includes('..')) {
        network.push(request.method());
        return route.abort();
      }
      const asset = pathname.replace(/^\/(app|about)\/?$/, '/index.html');
      if (prefix && asset === '/') {
        const html = await readFile('dist/web/index.html','utf8');
        return route.fulfill({ contentType:'text/html', body:html.replace('<head>', `<head><meta name="storage-prefix" content="${prefix}">`) });
      }
      return route.fulfill({ path:'dist/web'+(asset==='/' ? '/index.html' : asset) });
    });
    return context;
  };
  const context = await profile('existing.v1.');
  const get = page => page.evaluate(k=>localStorage.getItem(k),page === source ? sourceKey : personal);
  const source = await context.newPage();
  await source.goto(current);
  // A deployment may still own pre-existing storage and locks under a different prefix.
  const sourceKey = 'existing.v1.personal';
  await source.evaluate(({personal,raw})=>{
    localStorage.setItem(personal,raw);
    localStorage.setItem(personal+'.backup.test','excluded recovery data');
    localStorage.setItem(personal.replace('.personal','.demo'),'excluded demo data');
  },{personal:sourceKey,raw});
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
  const target = await (await profile()).newPage();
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
  console.log('Encrypted workspace transfer verified with fictional records');
} finally {
  await browser.close();
}
