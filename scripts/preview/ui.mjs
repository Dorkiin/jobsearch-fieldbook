import { importDialog } from '../../src/web/import-dialog.mjs';
import { companyReportMatches } from '../../src/domain/matchmappe.mjs';

export function start({plans,at,mode,notice,description},render) {
  const app = document.getElementById('app');
  app.innerHTML = `<style>
    #app {max-width:1100px;margin:auto;padding:20px;display:block}
    #app header {display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #ccc;padding-bottom:16px}
    #app mark {background:var(--accent);padding:4px 9px;font-weight:600}
    #app article {display:grid;grid-template-columns:1fr 1fr;gap:40px}
    #app section {min-width:0} #app h1 {font-size:32px;line-height:1.2;margin:24px 0 4px}
    #app p {margin:8px 0 18px} #app small {display:block;line-height:1.45;color:#555}
    #app details {border-block:1px solid #ddd;padding:12px 0;margin:16px 0}
    #app summary {cursor:pointer;font-weight:500} #app label {display:block;margin:15px 0}
    #app input:not([type=checkbox]), #app select {display:block;width:100%;margin-top:5px;border:1px solid #999;border-radius:6px;padding:9px;font:inherit;background:white}
    #app aside {background:#f6f6f3;padding:18px;align-self:start;border-radius:12px}
    #app img {width:100%;display:block} #app img:not([src]) {display:none}
    @media(max-width:740px){#app article{grid-template-columns:1fr;gap:22px}}
  </style>
  <header><b>Matchmappe</b><mark>Offline rehearsal</mark></header>
  <h1>Expert Data Analyst</h1><p>AutoScout24 · Berlin or Munich · Greenhouse #8218278003</p>
  <article><section>
  <small id="capture"></small>
  <details><summary>Role and employer reports</summary>
  <p>Principal-level marketplace analytics, experimentation and coaching. Check the office requirement before proceeding.</p>
  <div id="reports"></div></details>
  <details><summary>Read the full vacancy</summary><p id="description" style="white-space:pre-line"></p></details>
  <h2>1. Review your CV</h2>
  <p>Choose the original PDF. Corrections to imported details will only change your form answers.</p>
  <button class="button secondary" id="choose">Import PDF</button><p id="file"></p>
  <form hidden autocomplete="off">
  <h2>2. Check your answers</h2>
  <small>Verify the name split and contact details. This rehearsal supports German phone numbers (+49).</small>
  <div id="questions"></div>
  <label><input type="checkbox" required id="review"> I checked these answers and the original PDF.</label>
  <button class="button primary">Preview filled form</button>
  </form></section>
  <aside><h2>3. Inspect the result</h2>
  <p role="status" id="result">The filled Greenhouse form will appear here. No upload or submission is possible. Close this window to end the session.</p>
  <img alt="Filled offline form"></aside></article>`;
  const el = id=>document.getElementById(id);
  el('description').textContent=description;
  el('capture').textContent = 'Form captured '+new Date(at).toLocaleString()+' · '+mode;
  for (const r of companyReportMatches({company:'AutoScout24'})) {
    const p = document.createElement('p');
    p.textContent = r.kind+' · '+r.date+' · '+r.summary+' '+r.source;
    el('reports').append(p);
  }
  const form = app.querySelector('form');
  const img = app.querySelector('img');
  const review = form.querySelector('input');
  const submit = form.querySelector('button');
  const result = el('result');
  const controls = new Map();
  for (const {key,label,choices,type} of plans) {
    const row = document.createElement('label');
    row.textContent = key==='phone' ? 'Phone without +49' : label;
    if (key==='acknowledgement') {
      const help = document.createElement('small');
      help.textContent = notice+' · Preview only';
      row.append(help);
    }
    const field = choices.length ? document.createElement('select') : document.createElement('input');
    if (field instanceof HTMLSelectElement) {
      field.add(new Option('Choose an answer',''));
      for (const value of choices) field.add(new Option(value,value));
    } else {
      field.type = type;
      if (key==='salary') field.placeholder='Annual gross in EUR';
      if (key==='country') {field.value='Germany';field.readOnly=true;}
      if (key==='phone') field.pattern='[0-9]{5,15}';
    }
    field.required=true;
    field.name=key;
    controls.set(key,field);
    row.append(field);
    el('questions').append(row);
  }
  let original;
  let revision=0;
  function invalidate() {
    revision++;
    img.removeAttribute('src');
    review.checked=false;
    result.textContent='Review your answers to generate a new offline preview. No files are uploaded.';
  }
  form.oninput=e=>{if(e.target!==review || !review.checked) invalidate();};
  el('choose').onclick=()=>{
    importDialog({},false,({cv},file)=>{
      invalidate();
      form.hidden=true;
      original=undefined;
      if (!file || !/\.pdf$/i.test(file.name)) {
        el('file').textContent='Choose a PDF for this rehearsal.';
        return true;
      }
      form.reset();
      original=file;
      const parts=(cv.name||'').trim().split(/\s+/);
      const phone=(cv.phone||'').replace(/[\s()-]/g,'');
      const values={first_name:parts[0],last_name:parts.length>1?parts.at(-1):'',email:cv.email,
        phone:/^(\+49|0049|0)\d+$/.test(phone)?phone.replace(/^(\+49|0049|0)/,''):'',
        linkedin:cv.link?cv.link.replace(/^(?!https?:\/\/)/,'https://'):''};
      for (const [key,value] of Object.entries(values)) controls.get(key).value=value||'';
      controls.get('country').value='Germany';
      el('file').textContent=file.name+' · '+file.size+' bytes · Original, unchanged. No cover letter.';
      form.hidden=false;
      return true;
    });
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if (!original || !review.checked || submit.disabled) return;
    const current=revision;
    submit.disabled=true;
    result.textContent='Filling the offline form and checking the PDF…';
    try {
      const answers=Object.fromEntries(new FormData(form));
      const reader=new FileReader();
      const file=original;
      const data=await new Promise((resolve,reject)=>{
        reader.onload=()=>resolve(String(reader.result).split(',')[1]);
        reader.onerror=reject;
        reader.readAsDataURL(file);
      });
      const image=await render({answers,file:{name:file.name,data}});
      if (revision!==current) return;
      if (!image) throw Error();
      img.src='data:image/png;base64,'+image;
      result.textContent='10 fields checked. Original PDF verified byte for byte. Nothing uploaded or submitted.';
      result.scrollIntoView({block:'start'});
    } catch {
      if (revision===current) result.textContent='Preview incomplete. Check your PDF and answers. Nothing was sent.';
    } finally {submit.disabled=false;}
  };
}
