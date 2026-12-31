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
  const controls=document.querySelector('.start-cv');
  const draft=document.querySelector('#application-form [name=application]');
  if(!controls || !(draft instanceof HTMLTextAreaElement) || controls.querySelector('[data-sample-lines]')) return;
  const button=document.createElement('button');
  button.type='button';
  button.className='button secondary';
  button.dataset.sampleLines='';
  button.textContent='Try two fictional bullets';
  button.onclick=()=>{
    if(draft.disabled || draft.readOnly || draft.value.trim()) return;
    draft.value=Object.values(samples).map(sample=>sample.text).join('\n');
    draft.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('[data-action=edit-lines]')?.dispatchEvent(new MouseEvent('click',{bubbles:true}));
  };
  controls.prepend(button);
}
new MutationObserver(mount).observe(document.querySelector('#app'),{childList:true,subtree:true});

source.addEventListener('stage-editor',event=>{
  if(!(event instanceof CustomEvent)) return;
  const {dialog,current,signal,version,preview}=event.detail;
  const section=document.createElement('section');
  section.innerHTML=`<label class="practice-check"><input type="checkbox"> <span></span></label>
    <button class="button secondary" disabled>Preview with Mistral EU</button>
    <p role="status"></p>`;
  dialog.querySelector('[data-local-note]').after(section);
  const allow=section.querySelector('input');
  const request=section.querySelector('button');
  const message=section.querySelector('p');
  let fixture;
  dialog.addEventListener('stage-line-change',()=>{
    fixture=Object.keys(samples).find(id=>samples[id].text===current() &&
      dialog.querySelector('[data-revision]').value===current());
    section.hidden=!fixture;
    request.disabled=true;
    allow.checked=false;
    message.textContent='';
    if(fixture) section.querySelector('span').textContent=
      'Send only the fictional line above and its focus ('+samples[fixture].focus+') to Mistral EU once. Only the clause order can change.';
  });
  allow.onchange=()=>{request.disabled=!allow.checked;};
  request.onclick=async()=>{
    if(!fixture || !allow.checked || request.disabled) return;
    const id=fixture;
    const ticket=version();
    allow.checked=false;
    request.disabled=allow.disabled=true;
    message.textContent='Reviewing the fictional line…';
    try{
      const response=await fetch('/api/bullet-assist',{method:'POST',redirect:'error',
        signal:AbortSignal.any([signal,AbortSignal.timeout(60000)]),
        headers:{'Content-Type':'application/json'},body:JSON.stringify({consent:true,fixture:id})});
      const data=await response.json();
      if(!dialog.open || version()!==ticket) return;
      if(response.status===429){
        message.textContent=data.reason==='wait'?'Wait 15 seconds before trying again.':'Daily test limit reached.';
        return;
      }
      if(!response.ok) throw Error();
      if(data.status==='abstain'){message.textContent='Keep the original wording.';return;}
      const [edit]=data.edits;
      if(data.status!=='suggest'||data.edits.length!==1||edit.start!==0||edit.end!==current().length||
        edit.evidenceIds?.[0]!=='original'||!edit.replacement) throw Error();
      preview(edit.replacement);
    }catch{
      if(dialog.open && version()===ticket) message.textContent='Suggestion unavailable. You can edit manually.';
    }finally{allow.disabled=false;}
  };
});