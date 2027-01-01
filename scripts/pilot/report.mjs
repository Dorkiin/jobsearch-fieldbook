// Only called from the scripted fictional run. Keep screenshots in memory until all checks pass.
export function walkthrough() {
  const slides = [];
  async function capture(page, title, caption) {
    const bytes = await page.screenshot({animations:'disabled'});
    slides.push({title,caption,image:bytes.toString('base64')});
  }
  async function save(browser, proof) {
    const page = await browser.newPage();
    await page.context().setOffline(true);
    const html = slides.map(({title,caption,image},i)=>`<section>
      <header>Matchmappe &nbsp; / &nbsp; Offline application &nbsp; · &nbsp; Linden Market #101 <b>${i+1} / ${slides.length+1}</b></header>
      <h1>${title}</h1><p>${caption}</p><img src="data:image/png;base64,${image}"></section>`).join('');
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      @page{size:1360px 1150px;margin:0}body{margin:0;color:#142930;font:21px Arial}
      section{padding:32px 40px;break-after:page}header{color:#386463;font-weight:bold}
      b{float:right}h1{font-size:38px;margin:16px 0 0}p{margin:10px 0 22px}
      img{width:100%;border:1px solid #ddd}pre{white-space:pre-wrap;font:21px/1.45 monospace}
      article{padding:40px}</style>${html}<article><header>Matchmappe &nbsp; / &nbsp; Verified fictional application <b>${slides.length+1} / ${slides.length+1}</b></header>
      <h1>Submission record</h1><pre></pre></article>`);
    await page.locator('pre').evaluate((el,{receipt,digest,expected:a})=>{
      el.textContent = [
        'Receipt    '+receipt,'SHA-256    '+digest,'',
        a.company+' · '+a.role,'https://greenhouse.invalid/linden/jobs/101',
        a.first_name+' '+a.last_name+' · '+a.email,'Hybrid in Berlin? '+a.hybrid,
        '', 'CV',a.resume,'','Cover letter',a.cover_letter,
      ].join('\n');
    },proof);
    await page.pdf({path:'dist/application-demo.pdf',printBackground:true,preferCSSPageSize:true});
    await page.close();
    console.log('Verified fictional receipt',proof.receipt);
  }
  return {capture,save};
}