import { hostedTailoring, tailoringNotice, rewriteRequest, validateRewrite } from '../domain/rewrite.mjs';

export function rewriteDialog(master,job,apply) {
  const draft=job.application.split('\n');
  const companyNames=[job.company,...master.sections.flatMap(s=>s.entries.map(e=>e.organisation)),master.name].filter(Boolean);
  function minimise(text) {
    for (const name of companyNames) text=text.replaceAll(name,'');
    return text.replace(/\S*(?:@|https?:|www\.)\S*/gi,'').trim();
  }
  const dialog=document.createElement('dialog');
  document.body.append(dialog);
  const controller=new AbortController();
  dialog.onclose=()=>{ controller.abort(); dialog.remove(); };
  dialog.innerHTML='<header class="dialog-header"><h2>Tailor with Mistral Small 4</h2><button type="button">Cancel</button></header><div class="dialog-body"></div><footer class="dialog-footer"><span role="status"></span><button class="button primary">Generate draft</button></footer>';
  dialog.querySelector('button').onclick=()=>dialog.close();
  const body=dialog.querySelector('.dialog-body');
  const status=dialog.querySelector('[role=status]');
  const button=dialog.querySelector('footer button');
  if (!(body instanceof HTMLElement) || !(button instanceof HTMLButtonElement)) return;
  function note(text) {
    const p=document.createElement('p');
    p.textContent=text;
    body.append(p);
  }
  function field(label,text) {
    const group=document.createElement('label');
    group.textContent=label;
    const input=document.createElement('textarea');
    input.rows=4;
    input.style.width='100%';
    input.value=text;
    group.append(input);
    body.append(group);
    return input;
  }
  function check(text) {
    const group=document.createElement('label');
    const input=document.createElement('input');
    input.type='checkbox';
    group.append(input,text);
    body.append(group);
    return input;
  }
  body.insertAdjacentHTML('beforeend',tailoringNotice);
  note('Optional private pilot. Render in Frankfurt forwards the text to Mistral in the EU/EEA for one draft. No training or text retention after inference. You can keep editing locally instead.');
  note('Review the text below. Remove identifiers and confidential details. Clear an excerpt to keep that line unchanged. Add only facts you can verify. Labels and your full document stay local.');
  const focus=field('Job focus',[job.role,job.mustHaves].filter(Boolean).map(minimise).join('\n').slice(0,900));
  const rows=[];
  for(const entry of master.sections.find(s=>s.key==='roles')?.entries??[]) {
    for(const line of (entry.details??'').split('\n')) {
      const index=draft.indexOf(line);
      if(!line.trim() || index<0 || index!==draft.lastIndexOf(line) || rows.length>=10) continue;
      rows.push({index,input:field(entry.title,minimise(line))});
    }
  }
  const token=document.createElement('input');
  token.type='password';
  token.placeholder='Private pilot access code';
  token.setAttribute('aria-label',token.placeholder);
  token.autocomplete='off';
  body.append(token);
  const consent=check('Send these excerpts once to Mistral’s EU API to draft my CV.');
  button.disabled=true;
  body.addEventListener('input',event=>{
    if(!consent.isConnected) return;
    if(event.target!==consent) consent.checked=false;
    button.disabled=!consent.checked;
  });
  const endpoint=hostedTailoring ? 'https://fieldbook-ingestion-staging-9iai.onrender.com/api/pilot/tailor' : '/api/pilot/tailor';
  button.onclick=async()=>{
    const chosen=rows.filter(row=>row.input.value.trim());
    const payload={consent:consent.checked,focus:focus.value,lines:chosen.map(row=>row.input.value.trim())};
    try { rewriteRequest(payload); if(!token.value) throw Error(); }
    catch { status.textContent='Check consent, token, job focus and at least one excerpt. Remove contact details.'; return; }
    button.disabled=true;
    status.textContent='Drafting…';
    body.inert=true;
    consent.checked=false;
    try {
      const response=await fetch(endpoint,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token.value},body:JSON.stringify(payload)});
      if(response.status===429) {
        status.textContent='Pilot limit reached. Wait at least 15 seconds or continue manually.';
        return;
      }
      if(!response.ok) throw Error();
      const edits=validateRewrite(payload,(await response.json()).edits);
      body.replaceChildren();
      status.textContent='';
      note('Check each claim against the original. A job requirement is not evidence of experience.');
      note('Original profile · '+(master.summary||'None'));
      note('Profile sources · '+edits.sources.map(i=>payload.lines[i]).join(' '));
      const summary=field('Suggested profile',edits.profile);
      const revised=chosen.map(({index},i)=>{
        note('Original · '+draft[index]);
        if(payload.lines[i]!==draft[index]) note('Reviewed evidence · '+payload.lines[i]);
        if (edits.bullets[i].keepOriginal) {
          note('Kept your original because the suggestion dropped a number or changed responsibility. Check any extra evidence above.');
          return field('Original achievement',draft[index]);
        }
        return field('Suggested achievement',edits.bullets[i].text);
      });
      const confirmed=check('I reviewed the changes and their sources.');
      button.textContent='Use in this draft';
      button.onclick=()=>{
        if(!confirmed.checked || !summary.value.trim() || revised.some(f=>!f.value.trim())) {
          status.textContent='Review and confirm each change first.';
          return;
        }
        const next=draft.slice();
        chosen.forEach(({index},i)=>{ next[index]=revised[i].value.trim(); });
        const text=next.join('\n');
        const result=master.summary ? text.replace(master.summary,()=>summary.value.trim()) : summary.value.trim()+'\n\n'+text;
        apply(result);
        dialog.close();
      };
      body.addEventListener('input',e=>{ if(e.target!==confirmed) confirmed.checked=false; });
      dialog.scrollTop=0;
    } catch { status.textContent='No changes made. Check your excerpts and access, or continue manually.'; }
    finally { token.value=''; button.disabled=consent.isConnected; body.inert=false; }
  };
  dialog.showModal();
}
