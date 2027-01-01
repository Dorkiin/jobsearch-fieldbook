import { routePage, publicPage, root, refreshWorkspace, click, submit, input, change, saved } from './actions.mjs';
import { followStorage, switchWorkspace, mode, leave, flushChanges, onSave } from './workspace.mjs';

onSave(saved);
document.addEventListener('click', click);
document.addEventListener('submit', submit);
root.addEventListener('input', input);
root.addEventListener('change', change);
window.addEventListener('pagehide', () => { if (!publicPage) leave(); });
window.addEventListener('storage', event => !publicPage && followStorage(event.key, refreshWorkspace));
window.addEventListener('pageshow', event => {
  if (event.persisted && !publicPage) switchWorkspace(mode, refreshWorkspace).then(() => refreshWorkspace());
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushChanges();
});

window.addEventListener('popstate', () => { void routePage(); });
void routePage();
