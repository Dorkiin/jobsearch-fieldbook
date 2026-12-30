// Public forms only. The network is disabled before any fictional data enters the page.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const fixtures = [
  ['thinkcellsoftware', '5084230101', 'Analytics Engineer'],
  ['autoscout24', '8218278003', 'Expert Data Analyst'],
  ['planetlabs', '8190766', 'Software Engineer'],
];
const answers = new Map([
  ['What is your desired salary?', '85000'],
  ['What is your availability?', '1 April 2027'],
  ['Please provide your LinkedIn profile', 'https://example.invalid/robin'],
  ['What is your annual gross salary expectation?', '85000'],
  ['Are you open to relocating or do you live close by already?', 'Yes'],
  ['Our New Ways of Working require weekly office attendance. Are you open to coming to the office up to 3 times a week?', 'Yes'],
]);

async function check(browser, board, id, title) {
  const host = board === 'thinkcellsoftware' ? 'job-boards.eu.greenhouse.io' : 'job-boards.greenhouse.io';
  const url = 'https://' + host + '/' + board + '/jobs/' + id;
  const response = await fetch('https://boards-api.greenhouse.io/v1/boards/' + board + '/jobs/' + id + '?questions=true',
    { redirect: 'error', signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200);
  const job = await response.json();
  assert.ok(job.title.startsWith(title) && job.location.name.includes('Berlin') && job.absolute_url === url);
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
    await page.locator('#country').click();
    await page.getByRole('option').filter({hasText:'Germany'}).waitFor();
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

    await country.fill('Germany');
    await page.getByRole('option').filter({hasText:'Germany'}).click();
    const text = new Map([['first_name','Robin'], ['last_name','Example'],
      ['email','robin@example.invalid'], ['phone','151 00000000']]);
    const choices = [];
    for (const question of job.questions) {
      const key = question.fields[0].name;
      const value = answers.get(question.label.trim());
      if (!value || !/^question_\d+$/.test(key)) continue;
      if (value === 'Yes') choices.push(key);
      else text.set(key,value);
    }
    for (const [key,value] of text) await page.locator('#'+key).fill(value);
    for (const key of choices) {
      await page.locator('#'+key).click();
      await page.getByRole('option',{name:'Yes',exact:true}).click();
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
    assert.equal(await form.getByText('Yes',{exact:true}).count(),choices.length);
    assert.equal(await page.locator('body').getAttribute('data-attempted'),null);
    const remaining = job.questions.filter(q => q.required && !text.has(q.fields[0].name)
      && !choices.includes(q.fields[0].name) && q.fields[0].name !== 'resume');
    console.log(board, { text:text.size, choices:choices.length, country:'DE', documents:documents.size,
      unansweredApiQuestions:remaining.map(q=>q.label.slice(0,55)), blockedHosts:[...blocked] });
  } finally { await context.close(); }
}

await mkdir('dist/greenhouse-check',{recursive:true});
const browser = await chromium.launch({channel:'chrome'});
try {
  for (const [board,id,title] of fixtures) {
    try { await check(browser,board,id,title); }
    catch (error) { console.error(board,error.message.slice(0,260)); process.exitCode = 1; }
  }
} finally { await browser.close(); }