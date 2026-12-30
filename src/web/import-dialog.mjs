import { mapCv } from '../domain/import-cv.mjs';
import { readCv } from './read-cv.mjs';
import { recordId } from './session.mjs';
import { createViews } from './views.mjs';
import { cvSections, cvDocument, cvText } from '../domain/fieldbook.mjs';

export function importDialog(profile, replacing, save) {
  const panel = document.createElement('dialog');
  panel.className = 'cv-import';
  panel.setAttribute('aria-labelledby', 'import-heading');
  panel.innerHTML = `<header class="dialog-header"><h2 id="import-heading">Import CV</h2>
    <button class="button text-button" data-cancel>Cancel</button></header>
    <div class="dialog-body">
      <div class="import-file">
        <label class="field">Choose your CV<input type="file" accept=".pdf,.docx,.odt,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,application/msword"></label>
        <p>PDF, DOCX or ODT up to 10 MB. Your file stays on this device.</p>
        <details><summary>Older DOC, scan or unusual layout?</summary>
          <p>Save a DOC as DOCX. For scans, use text recognition (OCR) on your device, then paste the result.</p>
          <label class="field">Text to import<textarea rows="8" maxlength="100000"></textarea></label>
          <button class="button secondary" data-map>Review text</button>
        </details>
      </div>
      <p role="status"></p>
      <div class="import-review"></div>
    </div>
    <footer class="dialog-footer" hidden>
      <button class="button secondary" data-preview>See preview</button>
      <button class="button primary" data-confirm>Confirm import</button>
    </footer>`;
  document.body.append(panel);
  const picker = panel.querySelector('input');
  const manual = panel.querySelector('textarea');
  const status = panel.querySelector('[role=status]');
  const review = panel.querySelector('.import-review');
  const footer = panel.querySelector('footer');
  let draft;
  let views;
  panel.onclose = () => panel.remove();
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') event.stopPropagation();
  });
  panel.showModal();

  function reviewText(text, warning = '', wraps = new Set()) {
    if (!text.trim()) { status.textContent = 'Add text before reviewing.'; return; }
    try {
      draft = mapCv(text, recordId, wraps);
    } catch (error) {
      status.textContent = error.message;
      return;
    }
    views = createViews({}, { profile: { ...profile, ...draft } }, 'personal', false, false);
    panel.classList.add('reviewing');
    footer.hidden = false;
    status.textContent = warning;
    review.innerHTML = `<ul class="import-notes">${draft.notes.map(note => `<li>${note}</li>`).join('')}</ul>
      <div class="cv-builder">
        <div class="master-cv">
          <label class="field" ${draft.masterCv ? '' : 'hidden'}>Unmapped text · included at the end<textarea rows="4" maxlength="100000"></textarea></label>
          ${views.cvFields()}
        </div>
        <section class="import-preview" tabindex="-1" aria-label="Import preview">
          <details class="import-source"><summary>Compare with extracted text</summary><pre></pre></details>
          <div class="import-paper"></div>
        </section>
      </div>`;
    review.querySelector('pre').textContent = text;
    review.querySelector('textarea').value = draft.masterCv;
    updatePreview();
    panel.scrollTop = 0;
    const heading = panel.querySelector('h2');
    heading.textContent = 'Review import';
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }

  function updatePreview() {
    review.querySelector('.import-paper').innerHTML = views.cvPaper(cvDocument(draft));
  }

  picker.onchange = async () => {
    const file = picker.files[0];
    if (!file) return;
    picker.disabled = true;
    panel.querySelector('[data-map]').setAttribute('disabled', '');
    status.textContent = 'Reading your CV…';
    try {
      const result = await readCv(file);
      if (panel.open) reviewText(result.text, result.warning, result.wraps);
    } catch (error) {
      status.textContent = error.message;
      panel.querySelector('details').open = true;
    } finally {
      picker.value = '';
      picker.disabled = false;
      panel.querySelector('[data-map]').removeAttribute('disabled');
    }
  };

  review.addEventListener('input', event => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    const { cvProfile, cvField } = field.dataset;
    if (cvProfile) draft.cv[cvProfile] = field.value;
    else if (cvField) {
      const key = field.closest('[data-editor-section]').getAttribute('data-editor-section');
      const id = field.closest('[data-cv-entry]').getAttribute('data-cv-entry');
      draft.cv[key].find(entry => entry.id === id)[cvField] = field.value;
    } else draft.masterCv = field.value;
    updatePreview();
  });

  panel.onclick = event => {
    event.stopPropagation();
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if ('cancel' in data) return panel.close();
    if ('map' in data) return reviewText(manual.value);
    if ('preview' in data) {
      const preview = review.querySelector('.import-preview');
      preview.scrollIntoView({ block: 'start' });
      preview.scrollTop = 0;
      if (preview instanceof HTMLElement) preview.focus({ preventScroll: true });
      return;
    }
    if ('confirm' in data) {
      if (!cvText(cvDocument(draft))) {
        status.textContent = 'Add CV content before confirming.';
        panel.scrollTop = 0;
        return;
      }
      if (replacing && !window.confirm('Replace your current master CV and its comparison text? Saved job drafts will stay unchanged.')) return;
      if (save(draft)) panel.close();
      else {
        status.textContent = 'Could not save. Your previous CV is unchanged. Copy your edits before closing.';
        panel.scrollTop = 0;
      }
      return;
    }
    const section = button.closest('[data-editor-section]');
    if (!section) return;
    const key = section.getAttribute('data-editor-section');
    const entries = draft.cv[key] ??= [];
    if (data.addCvEntry) entries.push({ id: recordId() });
    else draft.cv[key] = entries.filter(entry => entry.id !== data.removeCvEntry);
    section.outerHTML = views.cvEditorSection(cvSections.find(item => item.key === key), draft.cv[key]);
    const updated = review.querySelector('[data-editor-section="' + key + '"]');
    const focus = updated.querySelector(data.addCvEntry ? 'fieldset:last-of-type input' : 'button[data-add-cv-entry]');
    if (focus instanceof HTMLElement) focus.focus();
    updatePreview();
  };
}
