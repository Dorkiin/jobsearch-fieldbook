import { chromium,webkit } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const entries=JSON.parse(await readFile(process.argv[2],'utf8'));
const server=spawn(process.execPath,['dist/server/main.mjs'],{
  env:{...process.env,PORT:'0',MATCHMAPPE_DB:'',MATCHMAPPE_SCHEDULE:'0',MATCHMAPPE_HOST:'127.0.0.1'}
});
try {
  const base=String((await once(server.stdout,'data'))[0]).trim().split(' ').pop();
  let extracted='';
  for (const engine of [chromium,webkit]) {
    const width=engine===chromium?1280:390;
    const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
    try {
      const page=await browser.newPage({viewport:{width,height:840}});
      const errors=[],assets=new Set();
      page.on('pageerror',()=>errors.push('Page error'));
      await page.route('**/*',route=>{
        const req=route.request();
        if (!req.url().startsWith(base+'/')||req.method()!=='GET'||req.postData()) {
          errors.push('Unexpected request');
          return route.abort();
        }
        if (req.url()===base+'/api/listings') return route.fulfill({json:entries});
        if(req.url().includes('/e5-')) assets.add(req.url());
        return route.continue();
      });
      await page.goto(base + '#matcher-lab');
      await page.getByRole('button',{name:'Start with my CV',exact:true}).click();
      const review=page.locator('.cv-import');
      if (engine===chromium) {
        await review.locator('input[type=file]').setInputFiles({
          name:'CV.pdf',mimeType:'application/pdf',buffer:await readFile(process.argv[3]),
        });
        extracted=await review.locator('.import-source pre').textContent();
        assert.ok(extracted.length>100);
      } else {
        await review.locator('details summary').first().click();
        await review.locator('textarea').fill(extracted);
        await review.locator('[data-map]').click();
      }
      await review.locator('.import-paper').waitFor({state:'attached'});
      if(await review.locator('[data-reviewed]').isVisible()) await review.locator('[data-reviewed]').check();
      await review.getByRole('button',{name:'Confirm import'}).click();
      const form=page.locator('#recommendation-form');
      await form.getByLabel(/Target roles/).fill('Business intelligence, Data analytics, Data engineering');
      await form.getByLabel('Location in Germany').fill('Berlin');
      await form.getByLabel('Employment type').selectOption('Full-time');
      await form.getByRole('button',{name:'Find matching jobs'}).click();
      await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
      const results=()=>page.locator('[data-live-option]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-live-option')));
      const standard=await results();
      assert.equal(assets.size,0);
      for(let run=0;run<2;run++) {
        await page.locator('details.matcher-test summary').click();
        await page.locator('[data-personal-goal]').fill('Build reliable reporting pipelines and dashboards for decision makers');
        await page.locator('[data-use-history]').setChecked(run===0);
        const t=performance.now();
        await page.locator('[data-action=semantic]').click();
        await page.locator('[data-engine=trial][aria-pressed=true]').waitFor({timeout:240000});
        const list=await results();
        console.log(engine.name(),width,run,Math.round(performance.now()-t),'ms',list.length,'results',assets.size,'assets');
        assert.ok(list.length>0&&list.length<=5);
        console.log('Use CV',run===0,await page.locator('[data-live-option] strong').allTextContents());
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        await page.locator('[data-engine=standard]').click();
        assert.deepEqual(await results(),standard);
        await page.locator('[data-action=end-comparison]').click();
      }
      assert.deepEqual(errors,[]);
    } finally {await browser.close();}
  }
} finally {server.kill();}
