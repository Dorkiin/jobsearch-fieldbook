// Public forms only. The network is disabled before any fictional data enters the page.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

import { confirmedFixture } from './answer-fixture.mjs';
import { collectAnswers } from './question-fixture.mjs';

const fixtures = [
  ['thinkcellsoftware', '5084230101', 'Analytics Engineer'],
  ['autoscout24', '8218278003', 'Expert Data Analyst'],
  ['planetlabs', '8190766', 'Software Engineer'],
];
async function check(browser, board, id, title, approved, remembered) {
  const host = board === 'thinkcellsoftware' ? 'job-boards.eu.greenhouse.io' : 'job-boards.greenhouse.io';
  const url = 'https://' + host + '/' + board + '/jobs/' + id;
  // Exercise Matchmappe's real public GET in a separate, empty browser context.
  const reader = await browser.newPage({serviceWorkers:'block'});
  const api = 'https://boards-api.greenhouse.io/v1/boards/' + board + '/jobs/' + id + '?questions=true';
  let job;
  try {
    reader.setDefaultTimeout(14000);
    await reader.route('https://**/*',route=>route.request().url() === api &&
      route.request().method() === 'GET' ? route.continue() : route.abort());
    await reader.addInitScript(record=>localStorage.setItem('jobsearch-fieldbook.v1.personal',
      JSON.stringify({profile:{achievements:[]},jobs:[record]})),{id,role:title,company:board,url,stage:'Saved'});
    await reader.goto(new URL('../../dist/Matchmappe.html',import.meta.url).href);
    await reader.getByRole('button',{name:'Tracker',exact:true}).click();
    await reader.locator('[data-job]').first().click();
    const [response] = await Promise.all([reader.waitForResponse(api),reader.locator('.tab[data-panel=apply]').click()]);
    assert.equal(response.status(),200);
    job = await response.json();
    await reader.locator('#application-questions [role=status]').waitFor();
  } finally { await reader.context().close(); }
  assert.ok(job.title.startsWith(title) && job.location.name.includes('Berlin') && job.absolute_url === url);
  const {rows,values} = await collectAnswers(browser,job,approved,remembered);
  remembered.splice(0,remembered.length,...rows);
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    let sealed = false;
    const blocked = new Set();
    await context.routeWebSocket('**/*', ws => ws.close());
    await context.route('**/*', route => {
      const req = route.request();
      const u = new URL(req.url());
      const asset = [host, 'job-boards.cdn.greenhouse.io'].includes(u.hostname) &&
        (['script','stylesheet'].includes(req.resourceType()) || u.pathname.startsWith('/locales/'));
      if (!sealed && req.method() === 'GET' && u.protocol === 'https:' && (req.url() === url || asset))
        return route.continue();
      blocked.add(u.hostname);
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const navigation = await page.goto(url, {waitUntil:'domcontentloaded'});
    assert.equal(navigation.status(), 200);
    await page.waitForLoadState('networkidle');
    assert.equal(page.url(), url);
    const countryName = values.country;
    assert.equal(countryName,'Germany');
    await page.locator('#country').click();
    await page.getByRole('option').filter({hasText:countryName}).waitFor();
    sealed = true;
    await context.setOffline(true);
    await page.evaluate(() => {
      document.addEventListener('submit', event => {
        event.preventDefault();
        event.stopImmediatePropagation();
        document.body.dataset.attempted = 'yes';
      }, true);
      const submit = document.querySelector('button[type=submit]');
      if (!(submit instanceof HTMLButtonElement)) throw Error('Unexpected form');
      submit.disabled = true;
    });

    const country = page.locator('#country');

    await country.fill(countryName);
    await page.getByRole('option').filter({hasText:countryName}).click();
    const text = new Map();
    for (const key of ['first_name','last_name','email','phone']) {
      const value = values[key];
      if (value) text.set(key,value);
    }
    const choices = new Map();
    for (const question of job.questions) {
      const key = question.fields[0].name;
      const value = values[key];
      if (!value || !/^question_\d+$/.test(key)) continue;
      const label = await page.locator('label[for="'+key+'"]').innerText();
      assert.equal(label.replace(/\s*\*\s*$/,'').trim(),question.label.trim());
      if (question.fields[0].type === 'multi_value_single_select') choices.set(key,value);
      else text.set(key,value);
    }
    for (const [key,value] of text) await page.locator('#'+key).fill(value);
    for (const [key,value] of choices) {
      await page.locator('#'+key).click();
      await page.getByRole('option',{name:value,exact:true}).click();
    }
    const city = approved.find(row=>row.key==='city')?.value;
    const location = page.locator('#candidate-location');
    if (city && await location.count()) {
      await location.fill(city);
      await location.press('Tab');
      console.log(board, 'City after blur (unverified)', await location.inputValue());
    }
    const documents = new Map([
      ['resume_text','Robin Example\nrobin@example.invalid\nBerlin\nFictional test CV\nBuilt SQL models and automated Python reporting for Example Studio.'],
      ['cover_letter_text','Fictional test letter for ' + title + ' at ' + board + '.\nRobin Example']
    ]);
    const manual = page.getByRole('button',{name:/enter manually/i});
    assert.equal(await manual.count(), 2);
    for (const [key,value] of documents) {
      await (key === 'resume_text' ? manual.first() : manual.last()).click();
      await page.locator('#'+key).fill(value);
    }
    await page.locator('#cover_letter_text').press('Tab');
    const form = page.locator('form').filter({has:country});
    await form.screenshot({path:'dist/greenhouse-check/'+board+'.png'});
    for (const [key,value] of [...text,...documents]) {
      const actual = await page.locator('#'+key).inputValue();
      if (key === 'phone') assert.ok(actual.replace(/\D/g,'').endsWith(value.replace(/\D/g,'')));
      else assert.equal(actual,value);
    }
    assert.ok((await form.innerText()).includes('+49'));
    for (const [key,value] of choices) {
      const control = await page.locator('#'+key).evaluate(e=>e.parentElement.parentElement.innerText);
      assert.equal(control.trim(),value);
    }
    assert.equal(await page.locator('body').getAttribute('data-attempted'),null);
    const remaining = job.questions.filter(q => q.required && !text.has(q.fields[0].name)
      && !choices.has(q.fields[0].name) && q.fields[0].name !== 'resume');
    const required = job.questions.filter(q => q.required).length;
    const extras = await form.locator('input[aria-required=true][id]').evaluateAll(inputs =>
      inputs.map(i => i.id).filter(id => id === 'country' || id === 'candidate-location' || /^\d+$/.test(id)));
    assert.ok(extras.includes('country'));
    const filled = required - remaining.length + 1; // Country was verified. No geocoding or demographics.
    console.log(board, { filled, total:required + extras.length, extras, text:text.size, choices:choices.size, country:'DE', documents:documents.size,
      unansweredApiQuestions:remaining.map(q=>q.label.slice(0,55)), blockedHosts:[...blocked] });
  } finally { await context.close(); }
}

await mkdir('dist/greenhouse-check',{recursive:true});
const browser = await chromium.launch({channel:'chrome'});
try {
  const rows = await confirmedFixture(browser);
  const remembered = [];
  for (const [board,id,title] of fixtures) {
    try { await check(browser,board,id,title,rows,remembered); }
    catch (error) { console.error(board,error.stack.slice(0,480)); process.exitCode = 1; }
  }
} finally { await browser.close(); }
