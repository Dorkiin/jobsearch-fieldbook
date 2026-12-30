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