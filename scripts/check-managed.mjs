import {chromium,webkit} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const boards=JSON.parse(await readFile(process.argv[2],'utf8'));
const server=spawn(process.execPath,['dist/server/main.mjs'],{env:{...process.env,
  PORT:'0',MATCHMAPPE_HOST:'127.0.0.1',MATCHMAPPE_DB:'',MATCHMAPPE_SCHEDULE:'0',
  MATCHMAPPE_AI_ORIGIN:'http://127.0.0.1:1',MATCHMAPPE_AI_REVIEW:'approved',MATCHMAPPE_LOCAL_MODEL:'',
  MISTRAL_API_KEY:'invalid-test-only',MATCHMAPPE_PILOT_TOKEN:'test'.repeat(10),
  MATCHMAPPE_AI_LEDGER:resolve('dist/managed-test.sqlite')}});
try {
  const base=String((await once(server.stdout,'data'))[0]).trim().split(' ').pop();
  for(const engine of [chromium,webkit]){
    const browser=await engine.launch(engine===chromium?{channel:'chrome'}:{});
    try{
      const page=await browser.newPage({viewport:{width:390,height:844}});
      page.setDefaultTimeout(7500);
      await page.clock.setFixedTime(new Date(Math.max(...boards.map(b=>Date.parse(b.checkedAt)))));
      let sent=0,broken=false;
      const errors=[];
      page.on('pageerror',err=>errors.push(err.name));
      await page.route('**/*',route=>{
        const req=route.request(),url=req.url();
        if(url===base+'/api/pilot/structure'){
          sent++;
          const body=req.postDataJSON();
          assert.deepEqual(body.fragments,['analyst','[date]','[hidden] ag','[sentence]']);
          assert.equal(body.consent,true);
          return route.fulfill({status:broken?503:200,json:{references:['title','date','employer','achievement'].map((label,span)=>({span,label}))}});
        }
        if(!url.startsWith(base+'/')||req.method()!=='GET'||url.includes('/e5-')){
          errors.push('Unexpected request');return route.abort();
        }
        if(url===base+'/api/listings')return route.fulfill({json:boards});
        if(url===base+'/pilot-index.json'&&broken)return route.fulfill({status:503,body:''});
        return route.continue();
      });
      await page.goto(base + '#matcher-lab');
      for(const fail of [true,false]){
        broken=fail;
        await page.locator('[data-action=import-cv]').click();
        const dialog=page.locator('.cv-import');
        await dialog.locator('details summary').first().click();
        await dialog.locator('textarea').fill('Robin Example\nExperience\nAnalyst / 2020 / Vela AG\nBuilt dashboards.\nEducation\nBA History | Example College | 2019');
        await dialog.locator('[data-map]').click();
        await dialog.locator('[data-pilot]').fill('fictional');
        assert.equal(await dialog.locator('[data-assist]').isDisabled(),true);
        assert.equal(sent,fail?0:1);
        await dialog.locator('[data-consent]').check();
        await dialog.locator('[data-assist]').click();
        if(fail){
          await dialog.locator('[data-assist-result=failed]').waitFor({state:'attached'});
          assert.ok(await dialog.locator('textarea').last().isEditable());
          await dialog.locator('[data-cancel]').click();
        }else{
          await dialog.locator('[data-assist-result=suggested]').waitFor({state:'attached'});
          assert.ok(await dialog.locator('[data-confirm]').isDisabled());
          await dialog.locator('[data-reviewed]').check();
          await dialog.locator('[data-confirm]').click();
        }
      }
      const form=page.locator('#recommendation-form');
      await form.getByLabel(/Target roles/).fill('Data analytics');
      await form.getByLabel('Location in Germany').fill('Berlin');
      await form.getByLabel('Employment type').selectOption('Full-time');
      await form.getByRole('button',{name:'Find matching jobs'}).click();
      await page.locator('[data-action=refresh-live][aria-disabled=false]').waitFor();
      const results=()=>page.locator('[data-live-option]').evaluateAll(items=>items.map(x=>x.getAttribute('data-live-option')));
      const standard=await results();
      const start=page.locator('[data-action=managed]');
      broken=true;
      await start.click();
      await start.waitFor();
      assert.deepEqual(await results(),standard);
      broken=false;
      const t=performance.now();
      await start.click();
      const goal=page.locator('[data-goal]').first();
      await goal.waitFor();
      assert.equal(await page.locator('[data-goal]').count(),8);
      await page.getByText(/does not provide personalized CV matching/).waitFor();
      const ready=performance.now();
      await goal.click();
      await page.locator('[data-engine=trial][aria-pressed=true]').waitFor();
      const ids=await results();
      assert.ok(ids.length&&ids.length<=5);
      console.log(engine.name(),'catalog ms',Math.round(ready-t),'selection ms',Math.round(performance.now()-ready),'results',ids.length);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.locator('[data-action=timer]').click();
      await page.locator('[data-live-option]').first().click();
      await page.locator('[data-useful]').click();
      await page.getByRole('button',{name:'Back to results'}).click();
      assert.match(await page.locator('[data-engine=trial]').innerText(),/First mark/);
      await page.locator('[data-engine=standard]').click();
      assert.deepEqual(await results(),standard);
      assert.equal(sent,2);
      assert.deepEqual(errors,[]);
    }finally{await browser.close();}
  }
}finally{server.kill();}
