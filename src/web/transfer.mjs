import { canReceiveCopy, inspectCopy, installCopy, savedCopy } from './workspace.mjs';
import { confirmDecision } from './decision-dialog.mjs';

const destination = 'https://matchmappe.de';
const sources = ['https://jobsearch-fieldbook.onrender.com', 'https://fieldbook.chirac-berlin.de'];
const encoder = new TextEncoder();
const header = encoder.encode('Matchmappe/personal/v1\n');
const maxBytes = 12 * 1024 * 1024;
const random = size => crypto.getRandomValues(new Uint8Array(size));
const keyFrom = bytes => crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt','decrypt']);

// Each file has an independent random key. Only the candidate receives that key.
export async function sealCopy(raw) {
  inspectCopy(raw);
  const secret = random(16);
  const iv = random(12);
  const sealed = await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData:header },
    await keyFrom(secret), encoder.encode(raw));
  const file = new Blob([header, iv, sealed], { type:'application/octet-stream' });
  if (file.size > maxBytes) throw Error('Workspace too large');
  const code = Array.from(secret, byte => byte.toString(16).padStart(2,'0')).join('');
  return { file, code };
}

export async function openCopy(file, code) {
  const ascii = code.trim().toLowerCase();
  if (!/^[\da-f]{32}$/.test(ascii) || !file || file.size > maxBytes) throw Error('Invalid copy');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!header.every((byte,i) => bytes[i] === byte)) throw Error('Unknown format');
  const secret = Uint8Array.from(ascii.match(/../g), pair => parseInt(pair,16));
  const iv = bytes.slice(header.length, header.length + 12);
  const plain = await crypto.subtle.decrypt({ name:'AES-GCM', iv, additionalData:header },
    await keyFrom(secret), bytes.slice(header.length + 12));
  return new TextDecoder('utf-8', { fatal:true }).decode(plain);
}

export function transferButton(origin, welcome = false) {
  if (origin === destination) return '<button type="button" class="button secondary" data-action="restore-copy">Import saved workspace</button>';
  if (!welcome && sources.includes(origin)) return '<button type="button" class="button secondary" data-action="make-copy">Copy workspace to matchmappe.de</button>';
  return '';
}

export function transferDialog(exporting) {
  if (exporting ? !sources.includes(location.origin) : location.origin !== destination) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'decision-dialog';
  const title = exporting ? 'Copy workspace to matchmappe.de' : 'Import saved workspace';
  dialog.setAttribute('aria-label',title);
  dialog.innerHTML = `<header class="dialog-header"><h2>${title}</h2></header>
    <div class="dialog-body">
      ${exporting ? `<p>Save your edits first. The encrypted file includes your saved CV, drafts, tracker, answers, contacts and searches. Your original stays here.</p>
        <p>Keep the original CV file separately. Unsaved edits and uploaded attachments are excluded.</p>
        <section hidden>
          <p>Download the file and save this code separately before closing. Anyone with both can open your data.</p>
          <label class="field">Transfer code<input readonly spellcheck="false" autocomplete="off"></label>
          <p>Keep this code separate from the file. Open <a href="https://matchmappe.de/" target="_blank" rel="noopener noreferrer">matchmappe.de</a> and choose Import saved workspace. If you lose the code, make a fresh copy here.</p>
          <a class="button primary" download="matchmappe-v1.matchmappe">Download encrypted copy</a>
        </section>` : `<p>Choose your own encrypted Matchmappe file. It opens here in this browser. You can check the contents before saving.</p>
        <label class="field">Workspace file<input type="file" accept=".matchmappe"></label>
        <label class="field">Transfer code<input type="password" maxlength="64" autocomplete="off" spellcheck="false"></label>`}
      <p role="alert"></p>
    </div>
    <footer class="dialog-footer">
      <button class="button secondary" autofocus>Close</button>
      <button class="button primary">${exporting ? 'Prepare encrypted copy' : 'Check file'}</button>
    </footer>`;
  const [close, next] = dialog.querySelectorAll('button');
  const note = dialog.querySelector('[role=alert]');
  let url;
  close.onclick = () => dialog.close();
  dialog.onclose = () => {
    if (url) URL.revokeObjectURL(url);
    dialog.remove();
  };
  next.onclick = async () => {
    next.disabled = true;
    note.textContent = '';
    try {
      if (exporting) {
        const raw = savedCopy();
        if (!raw) {
          note.textContent = 'Save your CV or tracker first. Resolve any storage warnings before making a copy.';
          return;
        }
        const {file,code} = await sealCopy(raw);
        if (!dialog.open) return;
        url = URL.createObjectURL(file);
        dialog.querySelector('a[download]').setAttribute('href', url);
        dialog.querySelector('input').value = code;
        dialog.querySelector('section').hidden = false;
        next.hidden = true;
        dialog.querySelector('input').select();
        return;
      }
      if (!canReceiveCopy()) {
        note.textContent = 'Import needs an empty workspace and exclusive tab access. Use a fresh browser profile with one Matchmappe tab. Existing data stays here.';
        return;
      }
      const [picker, key] = dialog.querySelectorAll('input');
      const raw = await openCopy(picker.files[0], key.value);
      if (!dialog.open) return;
      const {profile, jobs, people = [], companies = [], savedSearches = []} = inspectCopy(raw);
      const summary = [
        profile.masterCv || profile.cv ? 'Includes CV data.' : 'No CV.',
        `Tracked jobs: ${jobs.length}. People: ${people.length}. Companies: ${companies.length}. Saved searches: ${savedSearches.length}.`,
        'This saves the copy as plain text in this browser. The original workspace stays on the old site.'
      ];
      if (!await confirmDecision('Save this workspace?', summary.join(' '), 'Save workspace') || !dialog.open) return;
      try {
        installCopy(raw);
      } catch {
        note.textContent = 'Could not save the copy. Check available browser space and whether another tab has saved data. Keep the original.';
        return;
      }
      location.reload();
    } catch {
      note.textContent = exporting ? 'Could not create a copy. Check storage and resolve any recovery warnings.'
        : 'Check the file and transfer code. Use a complete Matchmappe v1 backup. Nothing was imported.';
    } finally { next.disabled = false; }
  };
  document.body.append(dialog);
  dialog.showModal();
}
