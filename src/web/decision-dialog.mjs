/** @param {{ title: string, message?: string, accept: string, initial?: string }} options */
export function askDecision({ title, message = '', accept, initial }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'decision-dialog';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<form>
    <header class="dialog-header"><h2></h2></header>
    <div class="dialog-body">
      <p hidden></p>
      <label class="field" hidden>Search name<input maxlength="80" required></label>
    </div>
    <footer class="dialog-footer">
      <button type="button" class="button secondary" autofocus>Cancel</button>
      <button type="submit" class="button primary"></button>
    </footer>
  </form>`;
  const form = dialog.querySelector('form');
  const text = dialog.querySelector('p');
  const input = dialog.querySelector('input');
  const cancel = dialog.querySelector('button');
  dialog.querySelector('h2').textContent = title;
  dialog.querySelector('button[type=submit]').textContent = accept;
  text.textContent = message;
  text.hidden = !message;
  if (initial !== undefined) {
    input.parentElement.hidden = false;
    input.value = initial.slice(0, 80);
    input.autofocus = true;
    cancel.autofocus = false;
  } else input.disabled = true;
  cancel.onclick = () => dialog.close();
  form.onsubmit = event => {
    event.preventDefault();
    event.stopPropagation();
    dialog.close('accepted');
  };
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      const answer = dialog.returnValue === 'accepted' ? input.value : null;
      dialog.remove();
      resolve(answer);
    }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
    if (!input.disabled) input.select();
  });
}

export async function confirmDecision(title, message, accept) {
  return await askDecision({ title, message, accept }) !== null;
}
