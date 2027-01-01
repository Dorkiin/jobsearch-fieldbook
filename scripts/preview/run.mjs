import { plainText } from '../../src/domain/listings.mjs';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { fields,mapLabels } from './mapping.mjs';
import { replay } from './replay.mjs';

const check = process.argv.includes('--check');
const {job,resources,at} = JSON.parse(await readFile('.preview/public.json','utf8'));
let plans=fields(job);
let mode='Local rules';
if (process.argv.includes('--mistral')) {
  const saved = JSON.parse(await readFile('.preview/labels.json','utf8'));
  const validated = saved.at===at && mapLabels(plans,saved.labels);
  if (!validated) throw Error('Run without --mistral for local rules');
  plans=validated;
  mode='Verified public labels · '+saved.model;
}
const notice=job.questions.find(q=>q.label==='GDPR notice acknowledgement').description.replace(/<[^>]*>/g,'');
const shell=await readFile('dist/Matchmappe.html','utf8');
const ui=(await readFile('scripts/preview/ui.mjs','utf8'))
  .replace('../../src/web/import-dialog.mjs','matchmappe-import')
  .replace('../../src/domain/matchmappe.mjs','matchmappe-domain');
const html=shell.replace("import 'matchmappe-app';",()=>ui+'\nstart(await window.postingDetails(),window.localPreview);');
const browser=await chromium.launch({channel:'chrome',headless:check});
try {
  const context=await browser.newContext({offline:true,serviceWorkers:'block'});
  const origin='https://matchmappe.invalid/';
  await context.routeWebSocket('**/*',ws=>ws.close());
  await context.route('**/*',route=>route.request().url()===origin && route.request().method()==='GET' ?
    route.fulfill({contentType:'text/html',body:html}) : route.abort());
  const page=await context.newPage();
  if (html===shell) throw Error('Preview entry point missing');
  await page.exposeFunction('postingDetails',()=>({plans,mode,at,notice,description:plainText(job.content)}));
  await page.exposeBinding('localPreview',async ({frame},payload)=>{
    if (frame!==page.mainFrame() || frame.url()!==origin) return;
    const worker=await chromium.launch({channel:'chrome'});
    try {
      return await replay(worker,resources,plans,payload);
    } catch (e) {
      if (check) console.log('Replay error',e.message.split('\n')[0].slice(0,90));
    } finally {await worker.close();}
  });
  if (check) page.on('pageerror',err=>console.log(err.message.slice(0,100)));
  await page.goto(origin);
  console.log(mode);
  if (check) {
    const {verify}=await import('./verify.mjs');
    await verify(page);
  } else await page.waitForEvent('close',{timeout:0});
} finally {await browser.close();}
