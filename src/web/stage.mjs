import { importDialog } from './import-dialog.mjs';

const saved = document.querySelector('#saved');
const draft = document.querySelector('textarea');
const key = 'fieldbook.stage.profile';
const refresh = () => {
  const value = JSON.parse(sessionStorage.getItem(key) || 'null');
  saved.textContent = value ? value.cv.name + ' · ' + (value.cv.roles?.[0]?.title || 'Manual review') : 'No confirmed CV';
};
draft.value = sessionStorage.getItem('fieldbook.stage.draft') || '';
draft.oninput = () => sessionStorage.setItem('fieldbook.stage.draft',draft.value);
document.querySelector('#start').addEventListener('click',()=>{
  importDialog({},!!sessionStorage.getItem(key),result=>{
    sessionStorage.setItem(key,JSON.stringify(result));
    refresh();
    return true;
  });
});
document.querySelector('#erase').addEventListener('click',()=>{
  if (!confirm('Erase all Fieldbook data on this staging origin in this tab?')) return;
  sessionStorage.clear();
  localStorage.clear();
  draft.value='';
  refresh();
  location.replace('/');
});
window.addEventListener('pageshow',event=>{ if(event.persisted) location.reload(); });
refresh();
