import assert from 'node:assert/strict';

export async function verify(page) {
  const start=Date.now();
  page.setDefaultTimeout(12000);
  await page.locator('#choose').click();
  await page.locator('.cv-import input[type=file]').setInputFiles(process.env.MATCHMAPPE_TEST_CV);
  await page.locator('[data-confirm]').waitFor();
  if (await page.locator('[data-reviewed]').isVisible()) await page.locator('[data-reviewed]').check();
  await page.locator('[data-confirm]').click();
  const field=key=>page.locator('[name="'+key+'"]');
  for (const key of ['first_name','last_name','phone','linkedin','email','country']) {
    assert.ok(await field(key).inputValue(),key);
  }
  const expected=JSON.parse(process.env.MATCHMAPPE_TEST_CONTACT || '{}');
  for (const [key,value] of Object.entries(expected)) assert.ok(await field(key).inputValue()===value,key);
  console.log(Object.keys(expected).length,'reference fields matched');
  await field('salary').fill(process.env.MATCHMAPPE_TEST_SALARY);
  for (const key of ['office','relocation']) await field(key).selectOption({label:'Yes'});
  await field('acknowledgement').selectOption({label:'I confirm'});
  const button=page.locator('#app form button');
  await button.click();
  assert.equal(await page.locator('#app img[src]').count(),0);
  await page.locator('#review').check();
  assert.deepEqual(await page.locator('#app form :invalid').evaluateAll(list=>list.map(e=>e.getAttribute('name'))),[]);
  await button.click();
  await page.locator('#result').filter({hasText:/incomplete|byte for byte/}).waitFor({timeout:30000});
  console.log(await page.locator('#result').innerText(),Date.now()-start,'ms');
  assert.ok(await page.locator('#app img').isVisible());
  await field('salary').fill('');
  assert.equal(await page.locator('#app img[src]').count(),0);
  assert.equal(await page.locator('#review').isChecked(),false);
}
