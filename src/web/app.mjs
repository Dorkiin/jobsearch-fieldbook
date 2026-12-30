import { root, practiceDialog, refreshWorkspace, click, submit, input, change, practice, saved } from './actions.mjs';
import { followStorage, switchWorkspace, mode, leave, flushChanges, onSave } from './workspace.mjs';

onSave(saved);
document.addEventListener('click', click);
document.addEventListener('submit', submit);
root.addEventListener('input', input);
root.addEventListener('change', change);
practiceDialog.addEventListener('click', practice);
window.addEventListener('pagehide', leave);
window.addEventListener('storage', event => followStorage(event.key, refreshWorkspace));
window.addEventListener('pageshow', event => {
  if (event.persisted) switchWorkspace(mode, refreshWorkspace).then(refreshWorkspace);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushChanges();
});

switchWorkspace(mode, refreshWorkspace).then(refreshWorkspace);
