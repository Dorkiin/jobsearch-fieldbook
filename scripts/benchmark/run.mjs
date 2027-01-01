import { score } from './score.mjs';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { corpus, reserve, renderFile, seed } from './corpus.mjs';

const live = process.argv.includes('--local-qwen');
const paid = process.argv.includes('--nano');
if (paid && (live || !process.argv.includes('--reuse'))) throw Error('Run paid comparison separately with --reuse');
const hybrid = paid || live || process.argv.includes('--simulate');
const development = process.argv.includes('--development');
const fresh = process.argv.includes('--reserve');
const repeat = process.argv.includes('--repeat');
if (repeat && (!fresh || !process.argv.includes('--reuse'))) throw Error('Repeat only the frozen reserve panel');
const source = fresh ? 'dist/reserve' : 'dist/benchmark';
const output = repeat ? 'dist/repeat' : source;
await mkdir(output, {recursive:true});
const router = paid ? await (await import('./router.mjs')).compareRouter(output) : null;
const browser = await chromium.launch({channel:'chrome'});
const rows = [];
const server = spawn(process.execPath,['dist/server/main.mjs'],{env:{...process.env,PORT:'0',MATCHMAPPE_LOCAL_MODEL:live?'qwen3:8b':'simulation-only'}});
try {
  const [line] = await once(server.stdout, 'data');
  const base = String(line).trim().split(' ').pop();
  const page = await browser.newPage();
  let usage = {}, failure;
  let requests = 0, tokens = null, inputHash = '', status = 0;
  page.on('response',async response=>{
    if (live && response.url() === base+'/api/cv-assist') {
      status = response.status();
      const data = await response.json().catch(()=>({}));
      if (Number.isInteger(data.inputTokens)) tokens = data.inputTokens + data.outputTokens;
    }
  });
  await page.route('**/api/cv-assist', async route => {
    requests++;
    inputHash = createHash('sha256').update(route.request().postData()).digest('hex');
    if (live) return route.continue();
    const {fragments} = route.request().postDataJSON();
    if (router) {
      try {
        const reply = await router(route.request().postDataJSON(),inputHash);
        status = reply.status;
        const {inputTokens,outputTokens,model,provider,apiCostUsd} = reply.json;
        tokens = inputTokens+outputTokens;
        usage = {inputTokens,outputTokens,model,provider,apiCostUsd};
        return route.fulfill(reply);
      } catch (error) {
        failure = error;
        return route.fulfill({status:503});
      }
    }
    // Simulated service only. Classify header triples by position, never consult truth.
    const labels = fragments.map((text,i) => {
      if (/^\d{2,4}[./– -]/.test(text) || /^\d{4}$/.test(text)) return 'date';
      const date = j => /^\d{4}|^\d\d\//.test(fragments[j] || '');
      if (date(i+1)) return 'title';
      if (date(i-1)) return 'employer';
      return /^\p{Ll}/u.test(text) ? 'continuation' : 'achievement';
    });
    return route.fulfill({ json:{references:labels.map((label,span)=>({span,label}))} });
  });
  const writer = await browser.newPage();
  await page.goto(base);
  for (const c of fresh ? reserve(seed) : corpus()) {
    if (development && c.held) continue;
    const file = source + '/case-' + c.id + '.' + c.format;
    if (!process.argv.includes('--reuse')) await writeFile(file, await renderFile(c, writer));
    inputHash = '';
    status = 0;
    await page.locator('[data-action=import-cv]').click();
    const dialog = page.locator('.cv-import');
    usage = {};
    tokens = null;
    const before = requests;
    const start = performance.now();
    await dialog.locator('input[type=file]').setInputFiles(file);
    await dialog.locator('.import-paper').waitFor({timeout:90000});
    const eligible = await dialog.locator('[data-assist]').count() > 0;
    let rejected = false;
    if (eligible && hybrid) {
      await dialog.locator('[data-consent]').check();
      await dialog.locator('[data-assist]').click();
      const result = dialog.locator('[data-assist-result]');
      await result.waitFor({state:'attached',timeout:90000});
      rejected = await result.getAttribute('data-assist-result') !== 'suggested';
    }
    if (failure) throw failure;
    if (requests-before !== Number(eligible && hybrid)) throw Error('Consent mismatch');
    const ms = Math.round(performance.now()-start);
    const actual = await dialog.evaluate(el => {
      const fields = scope => Object.fromEntries([...scope.querySelectorAll('input,textarea')].flatMap(f =>
        f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement ? [[f.dataset.cvField || f.dataset.cvProfile,f.value]] : []));
      const section = key => Array.from(el.querySelectorAll('[data-editor-section="'+key+'"] [data-cv-entry]'),fields);
      return { ...fields(el.querySelector('.cv-section')), roles:section('roles'), education:section('education'), skills:section('skills'),
        notes: el.querySelector('.import-notes').textContent, raw: el.querySelector('.import-preview .import-source pre').textContent };
    });
    rows.push({id:c.id,layout:c.layout,format:c.format,held:c.held,truth:c.truth,actual,eligible,rejected,inputHash,status,calls:requests-before,apiCostUsd:0,...usage,tokens:requests===before?0:tokens,ms,...score(c.truth,actual)});
    if (eligible && hybrid) console.log(c.id,c.layout,status,rejected,ms,tokens);
    await dialog.locator('[data-cancel]').click();
  }
  if (hybrid && !live && !paid && !fresh) {
    // Fault cases are outside the timing sample. No provider traffic leaves this browser.
    for (const fault of ['unavailable','invalid','timeout']) {
      const fixture = corpus().find(c=>c.layout==='broken');
      await page.route('**/api/cv-assist', route => {
        if (fault === 'unavailable') return route.fulfill({ status:503 });
        if (fault === 'timeout') return;
        return route.fulfill({json:{labels:['fabricated experience']}});
      });
      if (fault === 'timeout') await page.clock.install();
      await page.locator('[data-action=import-cv]').click();
      const dialog = page.locator('.cv-import');
      await dialog.locator('input[type=file]').setInputFiles(output+'/case-'+fixture.id+'.'+fixture.format);
      const original = dialog.locator('.master-cv > label textarea');
      const raw = await original.inputValue();
      if (await dialog.locator('[data-assist]').isEnabled()) throw Error('Consent missing');
      await dialog.locator('[data-consent]').check();
      await dialog.locator('[data-assist]').click();
      if (fault === 'timeout') await page.clock.fastForward(61000);
      await dialog.locator('[data-assist-result="failed"]').waitFor({timeout:4000});
      if (!raw || await original.inputValue() !== raw || !await original.isEditable()) throw Error('Manual recovery failed');
      await dialog.locator('[data-cancel]').click();
    }
    console.log('Offline, invalid response and timeout retained editable text.');
  }
} finally { server.kill(); await browser.close(); }

function summary(group) {
  const sum = k => group.reduce((n,r)=>n+Number(r[k]),0);
  const times = group.map(r=>r.ms).sort((a,b)=>a-b);
  const pct = p => times[Math.ceil(times.length*p)-1];
  return {n:group.length, roles:sum('roles'), claims:sum('claims'), totalClaims:sum('totalClaims'), correct:sum('correct'),
    expected:sum('expected'), wrongFields:sum('errors'), extra:sum('extra'), wrongAssociations:sum('wrongAssociations'), unsupported:sum('unsupported'),
    fixes:sum('fixes'), exact:group.filter(r=>!r.fixes).length, flagged:sum('flagged'),
    unflaggedErrors:group.filter(r=>r.fixes && !r.flagged).length, calls:sum('calls'), rejected:sum('rejected'), eligible:sum('eligible'), p50:pct(.5),p95:pct(.95),max:pct(1)};
}
const groups = {overall:summary(rows)};
if (!fresh) groups['development']=summary(rows.filter(r=>!r.held));
if (!development) groups['held']=summary(rows.filter(r=>r.held));
groups['layouts'] = Object.fromEntries([...new Set(rows.map(r=>r.layout))].map(l=>[l,summary(rows.filter(r=>r.layout===l))]));
console.log(groups.overall,groups['held']);
await writeFile(output+'/'+(paid?'gpt-5.4-nano':live?'local-qwen':hybrid?'simulated':'deterministic')+'.json', JSON.stringify({seed,groups,rows},null,2));
if (rows.some(r=>r.unsupported || r.wrongAssociations || (r.fixes && !r.flagged))) process.exitCode = 1;
