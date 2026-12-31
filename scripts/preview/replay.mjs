import { createHash } from 'node:crypto';
import { url as defaultUrl } from './mapping.mjs';

export async function replay(browser,resources,plans,{answers,file},url=defaultUrl) {
  const buffer = Buffer.from(file.data,'base64');
  if (buffer.length > 10*1024*1024 || buffer.subarray(0,5).toString() !== '%PDF-' ||
    !/^[^/\\]+\.pdf$/i.test(file.name)) throw Error('Expected PDF');
  for (const {key,choices} of plans) {
    if (!answers[key]?.trim() || (choices.length && !choices.includes(answers[key]))) throw Error('Missing answer');
  }
  if (answers.country !== 'Germany') throw Error('Unsupported phone country');
  const context = await browser.newContext({offline:true,serviceWorkers:'block',acceptDownloads:false});
  try {
    let sealed = false;
    await context.routeWebSocket('**/*',ws=>ws.close());
    await context.route('**/*',route=>{
      const req = route.request();
      const entry = resources[req.url()];
      if (sealed || req.method() !== 'GET' || !entry) return route.abort();
      return route.fulfill({contentType:entry.type,headers:{'access-control-allow-origin':'*',
        'content-security-policy':"connect-src 'self' https://job-boards.cdn.greenhouse.io; form-action 'none'; frame-src 'none'; object-src 'none'"},
        body:Buffer.from(entry.bytes,'base64')});
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(url,{waitUntil:'networkidle'});
    const country = page.locator('#country');
    await country.click();
    const germany = page.getByRole('option').filter({hasText:/Germany|Deutschland/});
    await germany.waitFor();
    sealed = true;
    await page.evaluate(()=>{
      const submit = document.querySelector('button[type=submit]');
      if (!(submit instanceof HTMLButtonElement)) throw Error('Unknown form');
      submit.disabled = true;
      submit.style.display = 'none';
      window.addEventListener('submit',e=>{
        e.preventDefault();
        e.stopImmediatePropagation();
        document.body.dataset.attempted = 'yes';
      },true);
      for (const type of ['change','input']) window.addEventListener(type,e=>{
        if (e.target instanceof HTMLInputElement && e.target.type==='file') e.stopImmediatePropagation();
      },true);
    });
    await country.fill((await germany.innerText()).includes('Deutschland') ? 'Deutschland' : answers.country);
    await germany.click();
    const form = page.locator('form').filter({has:country});
    const rows = plans.filter(p=>p.key!=='country');
    for (const {name,label,key,choices} of rows) {
      const field = form.locator('[id="'+name+'"]');
      if (/^\d+$/.test(name)) {
        await form.locator('[id="'+name+'"]').click();
        await page.getByRole('option',{name:answers[key],exact:true}).click();
        continue;
      }
      const actual = await form.locator('label[for="'+name+'"]').innerText();
      if (actual.replace(/\s*\*\s*$/,'').trim() !== label.trim()) throw Error('Changed label '+key);
      if (choices.length) {
        await field.click();
        await page.getByRole('option',{name:answers[key],exact:true}).click();
      } else await field.fill(answers[key]);
    }
    const input = form.locator('input#resume[type=file]');
    await input.setInputFiles({name:file.name,mimeType:'application/pdf',buffer});
    const digest = await input.evaluate(async e=>{
      if (!(e instanceof HTMLInputElement)) return;
      const pdf = e.files[0];
      const badge = document.createElement('p');
      badge.textContent = pdf.name+' (offline selection)';
      e.after(badge);
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await pdf.arrayBuffer())));
    });
    if (!digest || !Buffer.from(digest).equals(createHash('sha256').update(buffer).digest())) throw Error('File mismatch');
    for (const {name,key,choices} of rows) {
      const field = form.locator('[id="'+name+'"]');
      const value = choices.length ? await field.evaluate(e=>e.parentElement.parentElement.innerText.trim()) : await field.inputValue();
      if (key==='phone' ? value.replace(/\D/g,'') !== answers.phone.replace(/\D/g,'') : value !== answers[key])
        throw Error('Mismatch '+key);
    }
    if (!(await form.innerText()).includes('+49') || await page.locator('body').getAttribute('data-attempted'))
      throw Error('Incomplete preview');
    return (await form.screenshot()).toString('base64');
  } finally { await context.close(); }
}
