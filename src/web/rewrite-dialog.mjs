import { gatewayOrigin, jobFocus, selectEvidence, tailoringNotice, rewriteRequest, validateRewrite } from '../domain/rewrite.mjs';

// A successful request can unlock the current tab. Never persist codes or consent.
let savedCode='';
if (typeof window!=='undefined') window.addEventListener('pagehide',forgetCode);
export function forgetCode() { savedCode=''; }

export function pilotAccess(input) {
  const label=document.createElement('label');
  label.className='practice-check';
  const keep=document.createElement('input');
  keep.type='checkbox';
  keep.checked=!!savedCode;
  keep.oninput=event=>{
    event.stopPropagation();
    if (!keep.checked) {
      forgetCode();
      input.placeholder='Private pilot access code';
    }
  };
  if(savedCode) input.placeholder='Unlocked for this tab';
  label.append(keep,' Remember access code in this tab until reload');
  (input.closest('label')??input).after(label);
  return ()=>{
    const code=input.value.trim() || savedCode;
    input.value='';
    return {code,finish(ok){
      if (!ok && code===savedCode) {
        forgetCode();
        input.placeholder='Private pilot access code';
      }
      if(ok && keep.checked && input.isConnected) savedCode=code;
    }};
  };
}

export function rewriteDialog(master,job,apply,evidence=[],single=-1) {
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
  const focus=field('Job focus',minimise(jobFocus(job)));
  const rows=[];
  if(single>=0) rows.push({index:single,title:'Achievement',text:draft[single]});
  else for(const entry of master.sections.filter(s=>['roles','projects'].includes(s.key)).flatMap(s=>s.entries)) {
    for(const line of (entry.details??'').split('\n')) {
      const index=draft.indexOf(line);
      if(!line.trim() || index<0 || index!==draft.lastIndexOf(line)) continue;
      rows.push({index,title:entry.title,text:line});
    }
  }
  const selected=selectEvidence(rows,evidence);
  note('Only checked lines will be sent. Unchecked lines stay in your draft. Select one to revise just that line, or two to ten for a new profile too.');
  const controls=rows.map(row=>{
    const include=check('Include · '+row.title);
    include.checked=selected.has(row);
    const input=field('Evidence',minimise(row.text));
    input.rows=include.checked?4:2;
    return {index:row.index,input,include};
  });
  const token=document.createElement('input');
  token.type='password';
  token.placeholder='Private pilot access code';
  token.setAttribute('aria-label',token.placeholder);
  token.autocomplete='off';
  body.append(token);
  const access=pilotAccess(token);
  const consent=check('Send these excerpts once to Mistral’s EU API to draft my CV.');
  consent.dataset.consent='';
  button.disabled=true;
  body.addEventListener('input',event=>{
    if(!consent.isConnected) return;
    if(event.target!==consent) consent.checked=false;
    button.disabled=!consent.checked;
  });
  const endpoint=gatewayOrigin+'/api/pilot/tailor';
  button.onclick=async()=>{
    const chosen=controls.filter(row=>row.include.checked && row.input.value.trim());
    const payload={consent:consent.checked,focus:focus.value,lines:chosen.map(row=>row.input.value.trim())};
    if (new TextEncoder().encode(JSON.stringify(payload)).length>6000) {
      status.textContent='Select fewer lines or shorten the excerpts.';
      return;
    }
    const request=access();
    try { rewriteRequest(payload); if(!request.code) throw Error(); }
    catch { status.textContent='Check consent, token, job focus and at least one excerpt. Remove contact details.'; return; }
    button.disabled=true;
    status.textContent='Drafting…';
    body.inert=true;
    consent.checked=false;
    try {
      const response=await fetch(endpoint,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+request.code},body:JSON.stringify(payload)});
      if(response.ok || response.status===403) request.finish(response.ok);
      if(response.status===429) {
        status.textContent='Pilot limit reached. Wait at least 15 seconds or continue manually.';
        return;
      }
      if(!response.ok) throw Error();
      const edits=validateRewrite(payload,(await response.json()).edits);
      body.replaceChildren();
      status.textContent='';
      note('Check each claim against the original. A job requirement is not evidence of experience.');
      let summary;
      if(edits.profile) {
        note('Original profile · '+(master.summary||'None'));
        note('Profile sources · '+edits.sources.map(i=>payload.lines[i]).join(' '));
        summary=field('Suggested profile',edits.profile);
      }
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
        if(!confirmed.checked || (summary && !summary.value.trim()) || revised.some(f=>!f.value.trim())) {
          status.textContent='Review and confirm each change first.';
          return;
        }
        const next=draft.slice();
        chosen.forEach(({index},i)=>{ next[index]=revised[i].value.trim(); });
        const text=next.join('\n');
        const result=!summary ? text : master.summary ? text.replace(master.summary,()=>summary.value.trim()) : summary.value.trim()+'\n\n'+text;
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
