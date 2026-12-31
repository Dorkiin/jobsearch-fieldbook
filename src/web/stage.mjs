import './app.mjs';
import {leave} from './workspace.mjs';

document.querySelector('#erase').addEventListener('click',()=>{
  if (!confirm('Erase this tab’s workspace, drafts, original CV text and recovery copies?')) return;
  leave();
  try {
    sessionStorage.clear();
    localStorage.clear();
    location.replace('/');
  } catch {
    alert('Storage could not be cleared. Clear site data in your browser.');
  }
});
window.addEventListener('pageshow',event=>{ if(event.persisted) location.reload(); });
const source=document.querySelector('#bullet-samples');
if(!(source instanceof HTMLTemplateElement)) throw Error('Missing samples');
const samples=JSON.parse(source.content.textContent);
function mount(){
  const controls=document.querySelector('[data-action=ask-impact]')?.parentElement;
  const draft=document.querySelector('#application-form [name=application]');
  if(!controls || !(draft instanceof HTMLTextAreaElement) || draft.disabled || draft.readOnly || controls.querySelector('[data-optimize]')) return;
  const button=document.createElement('button');
  button.type='button';
  button.className='button secondary';
  button.dataset.optimize='';
  button.textContent='Optimise a bullet with Mistral';
  button.onclick=()=>reviewBullet(draft);
  controls.prepend(button);
}
new MutationObserver(mount).observe(document.querySelector('#app'),{childList:true,subtree:true});
mount();

function reviewBullet(draft){
  const before=draft.value;
  const panel=document.createElement('dialog');
  panel.className='cv-import';
  panel.setAttribute('aria-label','Review fictional bullet');
  panel.innerHTML=`<header class="dialog-header"><h2>Optimise one bullet</h2>
    <button class="button text-button" data-dismiss>Cancel</button></header>
    <div class="dialog-body">
      <label class="field">Fictional achievement<select></select></label>
      <h3>Original</h3><p data-original></p>
      <p data-focus></p>
      <label class="practice-check"><input type="checkbox" data-allow> Send these two fictional clauses and the focus above to Mistral EU once. Only the order can change.</label>
      <button class="button secondary" disabled data-request>Preview suggestion</button>
      <p role="status"></p>
      <section hidden><h3>Proposed wording</h3><p data-proposal></p>
        <label class="practice-check"><input type="checkbox" data-approved> I approve this wording for this draft.</label>
      </section>
    </div><footer class="dialog-footer"><button class="button primary" disabled data-apply>Apply to this draft</button></footer>`;
  document.body.append(panel);
  const find=selector=>panel.querySelector(selector);
  const select=find('select');
  const consent=find('[data-allow]');
  const request=find('[data-request]');
  const approved=find('[data-approved]');
  const apply=find('[data-apply]');
  const progress=find('[role=status]');
  const controller=new AbortController();
  panel.onclose=()=>{ controller.abort(); panel.remove(); };
  find('[data-dismiss]').onclick=()=>panel.close();
  const lines=before.split('\n');
  const targets=new Map();
  for(const [id,sample] of Object.entries(samples)){
    const index=lines.findIndex(line=>line.trim().replace(/^[-•] +/,'')===sample.text);
    if(!before.trim() || index>=0) targets.set(id,index);
  }
  const ids=[...targets.keys()];
  if(!ids.length) {
    find('.dialog-body').textContent='Use an empty fictional job draft or a matching sample bullet. Edited text stays local.';
    apply.hidden=true;
    panel.showModal();
    return;
  }
  for(const id of ids) select.add(new Option(samples[id].focus,id));
  let revision='';
  select.onchange=()=>{
    const sample=samples[select.value];
    find('[data-original]').textContent=sample.text;
    find('[data-focus]').textContent='Focus · '+sample.focus;
    progress.textContent=before.trim()?'Replace the selected sample only.':'Approval adds this bullet to your empty job draft.';
    consent.checked=approved.checked=false;
    request.disabled=apply.disabled=find('section').hidden=true;
    revision='';
  };
  select.onchange();
  consent.onchange=()=>{ request.disabled=!consent.checked; };
  approved.onchange=()=>{apply.disabled=!approved.checked||!revision;};
  request.onclick=async()=>{
    if(!consent.checked || request.disabled) return;
    const fixture=select.value;
    select.disabled=consent.disabled=request.disabled=true;
    progress.textContent='Checking the wording with Mistral EU…';
    try{
      const response=await fetch('/api/bullet-assist',{method:'POST',redirect:'error',
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(60000)]),
        headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,fixture})});
      if(!panel.open) return;
      if(response.status===429){
        const {reason}=await response.json();
        progress.textContent=reason==='wait'?'Wait 15 seconds and reopen to try again.':'Daily test limit reached. Edit manually.';
        return;
      }
      if(!response.ok) throw Error();
      const {status,edits}=await response.json();
      if(status==='abstain'){progress.textContent='Keep the original wording. Close to edit manually.';return;}
      const [edit]=edits;
      if(status!=='suggest'||edits.length!==1||edit.start!==0||edit.end!==samples[fixture].text.length||
        edit.evidenceIds?.[0]!=='original'||!edit.replacement) throw Error();
      revision=edit.replacement;
      find('[data-proposal]').textContent=revision;
      find('section').hidden=false;
      progress.textContent='Compare both versions. Your draft is unchanged until you apply.';
      approved.focus();
    } catch { progress.textContent='Suggestion unavailable. Close to edit your draft manually.'; }
  };
  apply.onclick=()=>{
    if(!approved.checked||!revision||!panel.open) return;
    if(!draft.isConnected||draft.disabled||draft.readOnly||draft.value!==before){
      apply.disabled=true;
      progress.textContent='Draft changed. Close and review again.';
      return;
    }
    const original=samples[select.value].text;
    const index=targets.get(select.value);
    if(index>=0) lines[index]=lines[index].replace(original,revision);
    draft.value=index>=0?lines.join('\n'):revision;
    draft.dispatchEvent(new Event('input',{bubbles:true}));
    panel.close();
    draft.focus();
  };
  panel.showModal();
}