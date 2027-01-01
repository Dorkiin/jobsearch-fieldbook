import { plainText } from '../domain/listings.mjs';

// Keep the original file only for this profile object and browser session.
const originals = new WeakMap();
export function rememberOriginal(profile, file) {
  if (file && /\.pdf$/i.test(file.name)) originals.set(profile,file);
}

export function contactHints(cv = {}) {
  const names = (cv.name || '').trim().split(/\s+/);
  const number = (cv.phone || '').replace(/[\s()-]/g,'');
  const german = /^(\+49|0049)\d+$/.test(number);
  return {first_name:names[0],last_name:names.length>1 ? names.at(-1) : '',email:cv.email,
    country:german ? 'Germany' : '',phone:german ? number.replace(/^(\+49|0049)/,'') : '',
    linkedin:cv.link?.match(/^(https?:\/\/)?(www\.)?linkedin\.com\//i) ?
      cv.link.replace(/^(?!https?:\/\/)/i,'https://') : ''};
}

// A hint can populate a field. Only a separate confirmation permits reuse.
export function contactDefaults(profile) {
  const hints = contactHints(profile.cv);
  const city = profile.cv?.location?.split(',')[0].trim();
  if (city && !/^(?:remote|hybrid|germany|deutschland)$/i.test(city)) hints.city = city;
  for (const row of profile.answers ?? []) {
    if (!row.url) hints[row.key] = '';
  }
  return hints;
}

function addField(parent,name,label,choices,value,required,description='') {
  const row = document.createElement('label');
  row.className='field';
  row.textContent=label + (required ? '' : ' (optional)');
  if (description) {
    const hint=document.createElement('small');
    hint.textContent=plainText(description);
    for (const [,url] of description.matchAll(/href="(https:\/\/[^"]+)"/g)) {
      const link=document.createElement('a');
      link.href=url;
      link.textContent=' '+new URL(url).hostname;
      link.target='_blank';
      link.rel='noopener noreferrer';
      hint.append(link);
    }
    row.append(hint);
  }
  const input = choices.length ? document.createElement('select') : document.createElement('textarea');
  if (input instanceof HTMLSelectElement) {
    input.add(new Option('Choose an answer',''));
    for (const choice of choices) input.add(new Option(choice,choice));
  } else input.rows=Math.min(10,Math.ceil(value.length/50)+1);
  input.name=name;
  input.required=required;
  input.value=value;
  input.disabled=!!value;
  row.append(input);
  parent.append(row);
  return input;
}

export function rehearse(panel,job,profile,data,plans,answers) {
  const dialog=document.createElement('dialog');
  dialog.className='rehearsal';
  dialog.setAttribute('aria-label','Greenhouse preview');
  dialog.innerHTML=`<header class="dialog-header"><h2>Application preview</h2>
    <button class="button secondary">Close</button></header>
    <div class="dialog-body"><h3></h3><p class="paragraph"></p>
    <p>Local copy of Greenhouse questions. Close to edit confirmed answers. Choices made here clear when you close.</p>
    <div data-fields></div>
    <h3>Documents</h3>
    <label class="field">CV · PDF up to 10 MB<input type="file" accept=".pdf,application/pdf"></label>
    <p class="muted">Check the exact PDF. Edits to your Matchmappe draft do not change this file.</p>
    <div data-letter></div><p data-gaps></p>
    <label class="practice-check"><input type="checkbox"> I checked my answers and documents.</label>
    <button class="button primary">Check local copy</button><p role="status"></p></div>`;
  dialog.querySelector('h3').textContent=[data.company_name,data.title].join(' · ');
  dialog.querySelector('.paragraph').textContent=job.url;
  const fields=dialog.querySelector('[data-fields]');
  const gaps=[];
  const controls=[];
  const attachment=data.questions.find(q=>q.fields[0].name==='resume');
  if (!attachment?.fields.some(f=>f.type==='input_file')) gaps.push('Check the CV format.');
  for (const q of data.questions) {
    const f=q.fields[0];
    if (['resume','cover_letter'].includes(f.name)) continue;
    const plan=plans.find(p=>p.name===f.name);
    const notice=['GDPR notice acknowledgement','Ich bestätige, die unten stehende Datenschutzerklärung gelesen zu haben:'].includes(q.label) && q.fields.length===1 &&
      f.type==='multi_value_single_select' && f.values?.length===1 && ['I confirm','Bestätigen'].includes(f.values[0].label) && q.description;
    if (!plan && !notice) { gaps.push(q.label); continue; }
    if (f.name==='phone') controls.push(addField(fields,'country','Phone country',[],answers.country||'',q.required));
    const value=plan ? answers[f.name] : '';
    if (!value && !q.required) continue;
    controls.push(addField(fields,f.name,q.label,plan?.choices ?? [f.values[0].label],value||'',q.required,q.description));
  }
  if (data.location_questions?.length) {
    const location = profile.answers?.filter(row => row.key === 'city' && !row.url) ?? [];
    const city = location.length === 1 && location[0].confirmed ? location[0].value : contactDefaults(profile).city;
    const input = addField(fields,'city','City (local text only)',[],city || '',true);
    input.disabled = false;
    if (city) input.before(document.createTextNode(location.length ? 'Prefilled from your answers' : 'Prefilled from your CV'));
    controls.push(input);
    gaps.push('Select a city from the employer’s suggestions. Coordinates are unverified.');
  }
  for (const q of data.demographic_questions?.questions ?? []) {
    if (q.type!=='multi_value_single_select' || !q.answer_options?.length) { gaps.push(q.label); continue; }
    controls.push(addField(fields,'demographic_'+q.id,q.label,q.answer_options.map(o=>o.label),'',q.required));
  }
  if (data.data_compliance?.some(c=>c.requires_consent || c.requires_processing_consent || c.requires_retention_consent))
    gaps.push('Review the employer’s data consent requirements.');
  const letter=data.questions.find(q=>q.fields[0].name==='cover_letter');
  if (letter?.fields.some(f=>f.name==='cover_letter_text' && f.type==='textarea') && job.coverLetter?.trim())
    controls.push(addField(dialog.querySelector('[data-letter]'),'cover_letter_text','Cover letter',[],job.coverLetter,letter.required));
  else if (letter?.required) gaps.push('Add the required cover letter.');
  else dialog.querySelector('[data-letter]').textContent='No cover letter included.';
  dialog.querySelector('[data-gaps]').textContent=gaps.length ? 'Finish on Greenhouse · '+gaps.join(' ') : '';
  const file=dialog.querySelector('input[type=file]');
  const review=dialog.querySelector('input[type=checkbox]');
  const status=dialog.querySelector('[role=status]');
  const check=dialog.querySelector('button.primary');
  const close=dialog.querySelector('header button');
  if (!(file instanceof HTMLInputElement && review instanceof HTMLInputElement &&
    check instanceof HTMLButtonElement && close instanceof HTMLButtonElement)) return;
  const original=originals.get(profile);
  if (original && typeof DataTransfer==='function') {
    const transfer=new DataTransfer();
    transfer.items.add(original);
    file.files=transfer.files;
  }
  let revision=0;
  dialog.oninput=e=>{
    revision++;
    status.textContent='';
    if (e.target!==review) review.checked=false;
  };
  check.onclick=async ()=>{
    const current=++revision;
    const pdf=file.files[0];
    const missing=controls.find(c=>c.required && !c.value.trim());
    if (missing) { missing.reportValidity(); status.textContent='Complete the required questions.'; return; }
    if (!pdf || !/\.pdf$/i.test(pdf.name) || pdf.size>10*1024*1024) {
      status.textContent='Choose a PDF up to 10 MB.'; return;
    }
    if (!review.checked) { status.textContent='Check your answers and documents first.'; return; }
    try {
      const bytes=await pdf.arrayBuffer();
      if (new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-') throw Error();
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      if (current!==revision || !dialog.open) return;
      const id=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
      status.textContent=(gaps.length?'Manual steps remain. ':'Local review complete. ')+
        controls.filter(c=>c.value.trim()).length+' answers · '+pdf.name+' · SHA-256 '+id+' · Nothing uploaded or submitted.';
      status.scrollIntoView({block:'nearest'});
    } catch { if (current===revision) status.textContent='Could not read the PDF. Check the file and use HTTPS or localhost.'; }
  };
  close.onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  panel.append(dialog);
  dialog.showModal();
}
