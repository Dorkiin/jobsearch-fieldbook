import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const bullets = [
  'Built SQL models in dbt and scheduled automated data checks in Airflow for a SaaS platform.',
  'Used SQL and Python for pricing experimentation and cohort analysis with product teams.',
  'Designed and maintained production Python APIs on AWS and supported on-call rotations.'
];
const profile = ['Robin Example','robin@example.invalid','Experience','2019-2026','Software and Data Engineer @ Example Studio',
  ...bullets.map(text=>'- '+text),'Skills','SQL, Python, AWS'];
// Decisions made only for this fictional scenario. Never infer a response from the available options.
const declarations = new Map([
  ['Do you consent to having your interview(s) recorded by Metaview?', 'No'],
  ['Do you reside in or maintain an established permanent residence in any of the following countries: Cuba, Iran, North Korea, Syria, or the following territories of Ukraine (Luhansk, Donetsk, Crimea)?','No'],
  ['GDPR notice acknowledgement','I confirm'],
  ['City (offline, no geocoding)','Berlin'],
  ['How would you describe your gender identity? (mark all that apply)',"I don't wish to answer"],
  ['Do you live with a disability?', "I don't wish to answer"]
]);
const values = {first_name:'Robin',last_name:'Example',email:'robin@example.invalid',country:'Germany',phone:'151 00000000',
  linkedin:'https://example.invalid/robin',availability:'1 April 2027',desired:'85000',salary:'85000',
  relocation:'Yes',office:'Yes',heard:'LinkedIn Company Post',source:'Other - Job Site',previous:'No',rights:'Only in the European Union.'};

export async function verifyBoards(page,browser,boards,db,submit) {
  const button = name=>page.getByRole('button',{name,exact:true});
  const modal = page.locator('dialog[open]');
  const state = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('jobsearch-fieldbook.v1.personal')));
  await button('Continue').click();
  await page.locator('nav [data-view=profile]').click();
  const generator = await browser.newPage();
  await generator.context().setOffline(true);
  await generator.setContent('<pre>'+profile.join('\n')+'</pre>');
  const buffer = await generator.pdf();
  await generator.context().close();
  await page.locator('[data-action=import-cv]').click();
  await modal.locator('input[type=file]').setInputFiles({name:'robin.pdf',mimeType:'application/pdf',buffer});
  assert.equal(await modal.locator('[data-editor-section=roles] [data-cv-field=organisation]').inputValue(),'Example Studio');
  await modal.locator('[data-confirm]').click();
  await page.reload();
  await button('My CV').click();
  assert.equal(await page.locator('[data-cv-profile=name]').inputValue(),'Robin Example');
  const results = [];
  for (const [index,{job,controls}] of boards.entries()) {
    const start = performance.now();
    await button('Tracker').click();
    await page.locator('[data-job="'+job.id+'"]').first().click();
    await button('Tailor CV').click();
    const lines = page.locator('[name=cvLine]');
    await lines.first().evaluate(el=>{el.closest('details').open=true;});
    assert.equal(await lines.count(),3);
    for (let i=0;i<3;i++) if (i!==index) await lines.nth(i).uncheck();
    await button('Start with my CV').click();
    const resume = await page.getByLabel('CV draft').inputValue();
    bullets.forEach((text,i)=>assert.equal(resume.includes(text),i===index));
    await page.locator('[name=claimChecked]').check();
    await button('Apply').click();
    await button('Write cover letter').click();
    const letter = 'Dear '+job.company+' team,\n\nI am applying for '+job.role+'. At Example Studio, I '+bullets[index][0].toLowerCase()+bullets[index].slice(1)+'\n\nRobin Example';
    await page.locator('[name=coverLetter]').fill(letter);
    await button('Back to application').click();
    const panel = page.locator('#application-questions');
    await panel.locator('[role=status]').waitFor();
    const reused = await panel.locator('dd').count();
    assert.equal(reused,index===0 ? 0 : 6);
    const review = button('Review & submit in sandbox');
    const approve = modal.locator('input[type=checkbox]');
    const send = button('Submit to sandbox');
    await review.click();
    await approve.click();
    assert.ok(await send.isDisabled());
    await modal.getByRole('button',{name:'Cancel'}).click();
    const answers = {};
    for (const c of controls.filter(c=>!c.manual)) {
      const expected = c.key ? values[c.key] : declarations.get(c.label);
      if (!expected) { assert.ok(!c.required); continue; }
      const form = panel.locator('[data-question="'+c.name+'"]');
      if (await form.count()) {
        if (!c.required && !(await form.isVisible())) await panel.locator('[data-optional] summary').click();
        const field = form.locator('[name=value]');
        if (c.choices.length) await field.selectOption({label:expected});
        else await field.fill(expected);
        if (c.key) await form.getByRole('checkbox').check();
        await form.getByRole('button').click();
      }
      assert.equal(await panel.locator('dd[data-field="'+c.name+'"]').textContent(),expected);
      answers[c.name] = expected;
    }
    await review.click();
    const manual = controls.filter(c=>c.manual);
    assert.ok(await send.isDisabled());
    assert.ok((await modal.innerText()).includes(job.url));
    assert.equal(await modal.getByText(resume,{exact:true}).count(),1);
    assert.equal(await modal.getByText(letter,{exact:true}).count(),1);
    if (manual.length) {
      await approve.click();
      assert.ok(await send.isDisabled());
    }
    for (const c of manual) {
      const value = declarations.get(c.label);
      assert.ok(value);
      const input = modal.locator('[name="'+c.name+'"]');
      if (c.choices.length) await input.selectOption({label:value});
      else await input.fill(value);
      answers[c.name] = value;
    }
    await approve.check();
    assert.ok(await send.isEnabled());
    if (manual.length) {
      const first = modal.locator('[name="'+manual[0].name+'"]');
      if (manual[0].choices.length) await first.selectOption('');
      else await first.fill('');
      assert.ok(await send.isDisabled());
      if (manual[0].choices.length) await first.selectOption({label:answers[manual[0].name]});
      else await first.fill(answers[manual[0].name]);
      assert.ok(await send.isDisabled());
      await approve.check();
    }
    const packet = {id:job.id,company:job.company,role:job.role,url:job.url,resume,cover_letter:letter,answers};
    assert.match(await submit({...packet,answers:{...answers,email:''}}),/^Manual review/);
    assert.equal(db.prepare('SELECT count(*) n FROM attempts').get().n,index);
    await page.setViewportSize({width:1280,height:2600});
    await modal.evaluate(el=>{el.scrollTop=0;});
    await modal.screenshot({path:'dist/'+job.id+'-review.png'});
    await page.setViewportSize({width:1280,height:800});
    const prepared = performance.now();
    await send.click();
    await modal.getByText(/^Confirmed /).waitFor();
    const elapsed = Math.round(performance.now()-prepared);
    await button('Close').click();
    await page.reload();
    await button('Tracker').click();
    await page.locator('[data-job="'+job.id+'"]').first().click();
    await button('Apply').click();
    const saved = (await state()).jobs.find(j=>j.id===job.id);
    assert.equal(saved.stage,'Applied');
    assert.equal(saved.submitted,resume);
    assert.equal(saved.coverLetter,letter);
    const digest = createHash('sha256').update(JSON.stringify(packet)).digest('hex');
    const audit = db.prepare('SELECT a.status,r.receipt FROM attempts a JOIN receipts r USING(candidate,digest) WHERE a.digest=?').get(digest);
    assert.equal(audit.status,'Confirmed '+audit.receipt);
    assert.equal(saved.sandboxReceipt,audit.status);
    await page.getByText(audit.status,{exact:true}).waitFor();
    assert.equal(await review.count(),0);
    assert.match(await submit(packet),/^Already attempted/);
    assert.equal(db.prepare('SELECT count(*) n FROM receipts').get().n,index+1);
    await page.screenshot({path:'dist/'+job.id+'-tracker.png',fullPage:true});
    const result = {sandbox:true,source:job.url,role:job.role,reused,manual:manual.length,required:controls.filter(c=>c.required).length+1,
      preparationMs:Math.round(prepared-start),executionMs:elapsed,receipt:audit.receipt,digest};
    console.log(result);
    results.push(result);
  }
  await writeFile('dist/sandbox-receipts.json',JSON.stringify(results,null,2));
}
