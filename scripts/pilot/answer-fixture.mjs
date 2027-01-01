import assert from 'node:assert/strict';
import { scopedAnswers, answerFor } from '../../src/domain/answers.mjs';

// Fictional candidate declarations, never sourced from a real browser profile.
export async function confirmedFixture(browser) {
  const page = await browser.newPage({serviceWorkers:'block'});
  try {
    page.setDefaultTimeout(4000);
    await page.context().setOffline(true);
    await page.goto(new URL('../../dist/Matchmappe.html',import.meta.url).href);
    const open = () => page.locator('[data-cv-section=answers]').click();
    await open();
    const details = {first_name:'Robin',last_name:'Example',email:'robin@example.invalid',
      country:'Germany',phone:'151 00000000',city:'Berlin',linkedin:'https://example.invalid/robin',availability:'1 April 2027'};
    /** @type {Array<[string, Record<string,string>]>} */
    const applications = [
      ['https://job-boards.eu.greenhouse.io/thinkcellsoftware/jobs/5084230101',{desired:'85000'}],
      ['https://job-boards.greenhouse.io/autoscout24/jobs/8218278003',{salary:'85000',relocation:'Yes',office:'Yes'}],
      ['https://job-boards.greenhouse.io/planetlabs/jobs/8190766',{
        heard:'LinkedIn Company Post',source:'Other - Job Site',previous:'No',rights:'Only in the European Union.'}]
    ];
    const entry = key => page.locator('.answer-row[data-key="'+key+'"]');
    async function confirm(key,value) {
      const row = entry(key);
      const control = row.locator('[data-answer]');
      if (scopedAnswers.find(s=>s.key===key)?.options) await control.selectOption({label:value});
      else await control.fill(value);
      await row.locator('[data-confirm-answer]').check();
    }
    for (const [key,value] of Object.entries(details)) await confirm(key,value);
    const city = entry('city');
    await city.locator('[data-answer]').fill('Hamburg');
    assert.equal(await city.locator('[data-confirm-answer]').isChecked(),false);
    await confirm('city','Berlin');
    for (const [url,fields] of applications) {
      for (const [key,value] of Object.entries(fields)) {
        await page.locator('#add-answer input').fill(url);
        await page.locator('#add-answer select').selectOption(key);
        await page.locator('#add-answer button').click();
        await confirm(key,value);
      }
    }
    await page.reload();
    await open();
    const rows = await page.evaluate(()=>JSON.parse(localStorage.getItem('jobsearch-fieldbook.v1.personal')).profile.answers);
    for (const [url,fields] of applications) {
      for (const [key,value] of Object.entries({...details,...fields})) assert.equal(answerFor(rows,key,url),value);
    }
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({width:1280,height:840});
    await page.screenshot({path:'dist/greenhouse-check/library.png',fullPage:true});
    await entry('previous').getByRole('button',{name:'Remove'}).click();
    assert.equal(await entry('previous').count(),0);
    return rows;
  } finally { await page.context().close(); }
}
