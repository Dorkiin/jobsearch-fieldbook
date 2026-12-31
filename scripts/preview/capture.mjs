import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { url, fields } from './mapping.mjs';

export async function capture(browser,url) {
  const host=new URL(url).origin;
  if (!/^https:\/\/job-boards(?:\.eu)?\.greenhouse\.io\/[a-zA-Z0-9_-]+\/jobs\/\d+$/.test(url))
    throw Error('Unsupported posting');
  const page = await browser.newPage({serviceWorkers:'block'});
  const resources = {};
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', async route => {
    const req = route.request();
    const u = new URL(req.url());
    const asset = [host,'https://job-boards.cdn.greenhouse.io'].includes(u.origin)
      && (['stylesheet','script'].includes(req.resourceType()) || u.pathname.startsWith('/locales/'));
    if (req.method() !== 'GET' || !(req.url() === url || asset)) return route.abort();
    const res = await route.fetch({maxRedirects:0});
    if (res.status() !== 200) return route.abort();
    resources[req.url()] = {type:res.headers()['content-type'],bytes:(await res.body()).toString('base64')};
    await route.fulfill({response:res});
  });
  await page.goto(url,{waitUntil:'networkidle'});
  await page.locator('#country').click({timeout:8000});
  await page.getByRole('option').filter({hasText:/Germany|Deutschland/}).waitFor({timeout:6000});
  await page.context().close();
  return resources;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const response = await fetch('https://boards-api.greenhouse.io/v1/boards/autoscout24/jobs/8218278003?questions=true',
    {redirect:'error',signal:AbortSignal.timeout(15000)});
  if (!response.ok) throw Error('Vacancy unavailable');
  const job = await response.json();
  fields(job);
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const resources=await capture(browser,url);
    await mkdir('.preview',{recursive:true});
    await writeFile('.preview/public.json',JSON.stringify({job,resources,at:new Date().toISOString()}));
    console.log('Captured public assets',Object.keys(resources).length);
  } finally { await browser.close(); }
}
