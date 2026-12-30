import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { corpus, reserve, renderFile, seed } from './corpus.mjs';

const live = process.argv.includes('--local-qwen');
const hybrid = live || process.argv.includes('--simulate');
const development = process.argv.includes('--development');
const fresh = process.argv.includes('--reserve');
const output = fresh ? 'dist/reserve' : 'dist/benchmark';
await mkdir(output, {recursive:true});
const browser = await chromium.launch({channel:'chrome'});
const rows = [];
const server = spawn(process.execPath,['dist/server/main.mjs'],{env:{...process.env,PORT:'0',FIELDBOOK_LOCAL_MODEL:live?'qwen3:8b':'simulation-only'}});
try {
  const [line] = await once(server.stdout, 'data');
  const base = String(line).trim().split(' ').pop();
  const page = await browser.newPage();
  let requests = 0, tokens = null;
  page.on('response',async response=>{
    if (live && response.url() === base+'/api/cv-assist') {
      const data = await response.json().catch(()=>({}));
      if (Number.isInteger(data.inputTokens)) tokens = data.inputTokens + data.outputTokens;
    }
  });
  await page.route('**/api/cv-assist', route => {
    requests++;
    if (live) return route.continue();
    const {fragments} = route.request().postDataJSON();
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
    const file = output + '/case-' + c.id + '.' + c.format;
    await writeFile(file, await renderFile(c, writer));
    await page.locator('[data-action=import-cv]').click();
    const dialog = page.locator('.cv-import');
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
    if (requests-before !== Number(eligible && hybrid)) throw Error('Consent mismatch');
    const ms = Math.round(performance.now()-start);
    const actual = await dialog.evaluate(el => {
      const fields = scope => Object.fromEntries([...scope.querySelectorAll('input,textarea')].flatMap(f =>
        f instanceof HTMLInputElement || f instanceof HTMLTextAreaElement ? [[f.dataset.cvField || f.dataset.cvProfile,f.value]] : []));
      const section = key => Array.from(el.querySelectorAll('[data-editor-section="'+key+'"] [data-cv-entry]'),fields);
      return { ...fields(el.querySelector('.cv-section')), roles:section('roles'), education:section('education'), skills:section('skills'),
        notes: el.querySelector('.import-notes').textContent, raw: el.querySelector('.import-preview .import-source pre').textContent };
    });
    rows.push({id:c.id,layout:c.layout,format:c.format,held:c.held,truth:c.truth,actual,eligible,rejected,calls:requests-before,apiCostUsd:0,tokens:requests===before?0:tokens,ms,...score(c.truth,actual)});
    await dialog.locator('[data-cancel]').click();
  }
  if (hybrid && !live && !fresh) {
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

function score(t,a) {
  const tidy = s => (s || '').replace(/^[•▪●*-]\s*/, '').replace(/\s+/g,' ').trim();
  const fields = ['title','organisation','dates'];
  let correct = 0, expected = 0, errors = 0, roles = 0, claims = 0, extra = 0, missing = 0;
  function compare(value, truth) {
    if (truth) expected++;
    if (tidy(value) === tidy(truth)) {
      if (truth) correct++;
      return true;
    }
    if (value) errors++;
    else missing++;
    return false;
  }
  for (const k of ['name','email','location','summary']) compare(a[k], t[k]);
  compare(a.skills.map(s=>s.details).join(', '), t.skills);
  for (const k of fields) compare(a.education[0]?.[k],t.education[k]);
  const remaining = [...a.roles];
  let wrongAssociations = 0;
  for (const r of t.roles) {
    const idx = remaining.findIndex(e=>e.title === r.title);
    const e = idx < 0 ? {} : remaining.splice(idx,1)[0];
    const associated = fields.map(k=>compare(k==='dates' ? e[k]?.split(' · ')[0] : e[k],r[k])).every(Boolean);
    if (associated) roles++;
    else if (idx >= 0 && (e.organisation && e.organisation !== r.organisation || e.dates && e.dates.split(' · ')[0] !== r.dates)) wrongAssociations++;
    const lines = (e.details || '').split('\n').map(tidy).filter(Boolean);
    for (const claim of r.details) {
      const at = lines.indexOf(claim);
      if (at < 0) missing++;
      else { lines.splice(at,1); claims++; }
    }
    extra += lines.length;
  }
  extra += remaining.length + Math.max(0,a.education.length-1);
  const profile = {name:a.name, email:a.email, location:a.location, summary:a.summary, phone:a.phone, link:a.link, target:a.target};
  const unexpected = [a.phone,a.link,a.target,...a.education.map(r=>r.details)].filter(Boolean).length;
  extra += unexpected;
  const unsupported = [profile,...a.roles,...a.education,...a.skills].flatMap(e=>Object.values(e)).filter(v=>v &&
    !tidy(a.raw).replace(/- /g,'-').includes(tidy(v).replace(/- /g,'-')) &&
    !v.split(/\n| · /).every(s=>tidy(a.raw).replace(/- /g,'-').includes(tidy(s).replace(/- /g,'-')))).length;
  return {correct,expected,wrongAssociations,errors,roles,claims,totalClaims:t.roles.flatMap(r=>r.details).length,extra,missing,unsupported,
    fixes:missing+errors+extra, flagged:/unclear|unmapped|no experience|needs review/i.test(a.notes)};
}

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
await writeFile(output+'/'+(live?'local-qwen':hybrid?'simulated':'deterministic')+'.json', JSON.stringify({seed,groups,rows},null,2));
if (rows.some(r=>r.unsupported || r.wrongAssociations || (r.fixes && !r.flagged))) process.exitCode = 1;
