import assert from 'node:assert/strict';
import { applicationQuestions } from '../../src/domain/answers.mjs';

// Explicit declarations by the fictional candidate. Unknown prompts stay unanswered.
export const declarations = new Map([
  ['Do you consent to having your interview(s) recorded by Metaview?', 'No'],
  ['Do you reside in or maintain an established permanent residence in any of the following countries: Cuba, Iran, North Korea, Syria, or the following territories of Ukraine (Luhansk, Donetsk, Crimea)?', 'No']
]);

export async function collectAnswers(browser, vacancy, approved, remembered) {
  const page = await browser.newPage({serviceWorkers:'block'});
  const url = vacancy.absolute_url;
  const board = url.split('/')[3];
  const api = 'https://boards-api.greenhouse.io/v1/boards/'+board+'/jobs/'+vacancy.id+'?questions=true';
  const {plans} = applicationQuestions(url,vacancy);
  const panel = page.locator('#application-questions');
  const storage = 'jobsearch-fieldbook.v1.personal';
  try {
    page.setDefaultTimeout(5000);
    await page.context().setOffline(true);
    await page.route('https://**/*',route=>{
      assert.equal(route.request().method(),'GET');
      assert.equal(route.request().url(),api);
      return route.fulfill({json:vacancy,headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await page.addInitScript(({key,job,answers})=>{
      if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({profile:{achievements:[],answers},jobs:[job]}));
    },{key:storage,job:{id:String(vacancy.id),company:board,role:vacancy.title,url,stage:'Saved'},answers:remembered});
    const open = async () => {
      await page.getByRole('button',{name:'Tracker',exact:true}).click();
      await page.locator('[data-job]').first().click();
      await page.locator('.tab[data-panel=apply]').click();
      await panel.locator('[role=status]').waitFor();
    };
    await page.goto(new URL('../../dist/Matchmappe.html',import.meta.url).href);
    await open();
    const count = () => panel.locator('form').count();
    const before = await count();
    const optional = panel.locator('[data-optional] summary');
    if (await optional.isVisible()) await optional.click();
    const reused = await panel.locator('dd').count();
    let temporary = 0;
    for (const plan of plans) {
      const expected = plan.key ? approved.find(r => r.key===plan.key && (!r.url || r.url===url))?.value : declarations.get(plan.label);
      if (!expected) continue;
      const prompt = panel.locator('[data-question="'+plan.name+'"]');
      if (await prompt.count()) {
        const input = prompt.locator('[name=value]');
        if (plan.choices.length) await input.selectOption({label:expected});
        else await input.fill(expected);
        const remember = prompt.getByRole('checkbox');
        if (plan.key) {
          assert.equal(await remember.isChecked(),false);
          await remember.check();
        } else {
          assert.equal(await remember.count(),0);
          temporary++;
        }
        await prompt.getByRole('button').click();
      }
      assert.equal(await panel.locator('dd[data-field="'+plan.name+'"]').textContent(),expected);
    }
    const values = await panel.locator('dd').evaluateAll(nodes=>Object.fromEntries(nodes.map(el=>[el.getAttribute('data-field'),el.textContent])));
    if (await optional.isVisible()) await optional.click();
    await panel.getByText('Review answers',{exact:true}).click();
    await panel.screenshot({path:'dist/greenhouse-check/'+board+'-review.png',style:'#notice {visibility:hidden}'});
    const remaining = await count();
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({width:1280,height:840});
    await page.locator('[data-panel=overview]').first().click();
    await page.locator('.tab[data-panel=apply]').click();
    await panel.locator('[role=status]').waitFor();
    assert.equal(await count(),remaining);
    await page.reload();
    await open();
    assert.equal(await count(),remaining+temporary);
    const rows = await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).profile.answers,storage);
    console.log(board,{before,reused,remembered:rows.length-remembered.length,temporary,remaining});
    return {rows,values};
  } finally { await page.context().close(); }
}
