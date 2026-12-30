import { root, practiceDialog, render, click, submit, input, change, practice, saved } from './actions.mjs';
import { flushChanges, onSave } from './workspace.mjs';

onSave(saved);
document.addEventListener('click', click);
document.addEventListener('submit', submit);
root.addEventListener('input', input);
root.addEventListener('change', change);
practiceDialog.addEventListener('click', practice);
window.addEventListener('pagehide', flushChanges);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushChanges();
});

render();
