import { diagnostic, reportImport } from '../domain/diagnostics.mjs';
import { pilotAccess } from './rewrite-dialog.mjs';
import { hostedTailoring, gatewayOrigin, tailoringNotice } from '../domain/rewrite.mjs';
import { spanLabels, fragmentsFor, groundedRoles } from '../domain/import-cv.mjs';
import { parseImport } from './read-cv.mjs';
import { maskedSpan } from '../domain/pilot.mjs';
import { confirmDecision } from './decision-dialog.mjs';
import { recordId } from './session.mjs';
import { createViews, refreshEmployers } from './views.mjs';
import { cvSections, cvDocument, cvText } from '../domain/matchmappe.mjs';

export function importDialog(profile, replacing, save, start = '') {
  const panel = document.createElement('dialog');
  panel.className = 'cv-import';
  panel.setAttribute('aria-labelledby', 'import-heading');
  panel.innerHTML = `<header class="dialog-header"><h2 id="import-heading">Import CV</h2>
    <button class="button text-button" data-cancel>Cancel</button></header>
    <div class="dialog-body">
      <div class="import-file">
        <p>Matchmappe works best with CVs in English or German. You can still import a CV in another language.</p>
        <label class="field">Choose your CV<input type="file" accept=".pdf,.docx,.odt,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,application/msword"></label>
        <p>PDF, DOCX or ODT up to 10 MB. Your file stays on this device.</p>
        <details><summary>Paste text or import an older format</summary>
          <p>Save a DOC as DOCX. For scans, use text recognition (OCR) on your device, then paste the result.</p>
          <label class="field">Text to import<textarea rows="8" maxlength="100000"></textarea></label>
          <button class="button secondary" data-map>Review text</button>
        </details>
      </div>
      <div data-counts hidden>
        <label><input type="checkbox" autocomplete="off"> Share import diagnostics for this dialog (optional)</label>
        <details><summary>Privacy and withdrawal</summary>
          <p>Help us find import problems. With your consent we count starts, successful saves and failure categories by file format, browser and device family, reader version and processing time range. No CV content, filename or candidate ID is included.</p>
          <p>Our Frankfurt service keeps daily totals for 14 days. Render receives network details such as IP address and browser headers during delivery. Uncheck to stop future reports. Closing this dialog resets your choice. Earlier counts cannot be linked back to remove your contribution.</p>
        </details>
      </div>
      <p role="status"></p>
      <div data-diagnostics hidden>
        <button type="button" class="button secondary" data-copy-diagnostics>Copy diagnostics</button>
        <small aria-live="polite"></small>
        <details><summary>View diagnostics</summary><pre></pre></details>
      </div>
      <div class="import-review"></div>
    </div>
    <footer class="dialog-footer" hidden>
      <label hidden><input type="checkbox" data-reviewed> I checked the employers, titles and dates against the source.</label>
      <button class="button secondary" data-preview>See preview</button>
      <button class="button primary" data-confirm>Confirm import</button>
    </footer>`;
  document.body.append(panel);
  const picker = panel.querySelector('.import-file').querySelector('input');
  const manual = panel.querySelector('textarea');
  const source = document.querySelector('#synthetic-source');
  const synthetic = source instanceof HTMLTemplateElement;
  const managed = !synthetic && !document.querySelector('meta[name=local-cv-assist]') && (hostedTailoring || !!document.querySelector('meta[name=managed-cv]'));
  if (synthetic) {
    manual.value = source.content.textContent;
    manual.readOnly = true;
    panel.querySelector('.import-file').setAttribute('hidden','');
  }
  const status = panel.querySelector('[role=status]');
  const details = panel.querySelector('div[data-diagnostics]');
  const report = details.querySelector('pre');
  const feedback = details.querySelector('small');
  const counts = panel.querySelector('[data-counts]');
  const consent = counts.querySelector('input');
  const enabled = !synthetic && location.origin === 'https://matchmappe.de' &&
    document.querySelector('meta[name=import-counts]')?.getAttribute('content') === 'enabled';
  counts.toggleAttribute('hidden', !enabled);
  let reporting = false;
  consent.checked = false;
  consent.onchange = () => { if (!consent.checked) reporting = false; };

  function format() {
    if (!original) return 'text';
    const ext = original.name.split('.').pop().toLowerCase();
    return ['pdf','docx','odt','doc'].includes(ext) ? ext : 'other';
  }

  function count(outcome) {
    if (!reporting || !consent.checked) return;
    const elapsed = draft?.cv?.importStats?.ms ?? performance.now() - started;
    void reportImport(outcome, format(), elapsed).catch(() => {});
    if (outcome !== 'attempt') reporting = false;
  }

  function failure(reason, message) {
    if (!panel.open || controller.signal.aborted) return;
    const code = diagnostic(reason);
    status.textContent = message;
    if (synthetic) return;
    details.removeAttribute('hidden');
    feedback.textContent = '';
    report.textContent = 'Matchmappe CV import v1 · ' + code + '\nFormat: ' + (original ? format() : 'pasted text');
    if (code !== 'save' && code !== 'picker') {
      const elapsed = performance.now() - started;
      report.textContent += '\nDuration: ' + (elapsed < 1000 ? 'under 1 s' : elapsed < 10000 ? '1–10 s' : '10 s or more');
    }
    count(code);
  }

  const review = panel.querySelector('.import-review');
  const footer = panel.querySelector('footer');
  const reviewed = footer.querySelector('input');
  const confirmImport = footer.querySelector('button[data-confirm]');
  function updateReview() {
    confirmImport.toggleAttribute('disabled', !reviewed.parentElement.hidden && !reviewed.checked);
  }
  reviewed.onchange = updateReview;
  function resetReview() {
    reviewed.checked = false;
    updateReview();
  }
  let original;
  let draft;
  let reviewStarted;
  let reviewWait = 0;
  const changed = new Set();
  let views;
  let started = performance.now();
  const controller = new AbortController();
  panel.onclose = () => {
    controller.abort();
    panel.remove();
  };
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') event.stopPropagation();
  });
  panel.showModal();

  function reviewText(mapped, warning = '') {
    draft = mapped;
    reviewStarted = performance.now();
    draft.cv.importStats = { ms:Math.round(performance.now()-started), fallback:'unused', inputTokens:0, outputTokens:0, apiCostUsd:0 };
    status.textContent = warning;
    showDraft();
  }

  function showDraft() {
    views = createViews({}, { profile: { ...profile, ...draft } }, 'personal', false, false);
    panel.classList.add('reviewing');
    footer.hidden = false;
    reviewed.parentElement.hidden = !draft.pending.length && draft.cv.importStats.fallback !== 'suggested';
    resetReview();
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
    if (draft.pending.length) {
      const warning = document.createElement('p');
      warning.setAttribute('role','alert');
      warning.textContent = 'Check the work history in Unmapped text. An employer may come before the job title. Move each role into Experience or keep the original text below.';
      review.prepend(warning);
    }
    review.querySelector('pre').textContent = draft.cv.importSource;
    review.querySelector('textarea').value = draft.masterCv;
    updatePreview();
    if (draft.pending.length && (managed || synthetic || document.querySelector('meta[name=local-cv-assist]'))) offerHelp();
    panel.scrollTop = 0;
    const heading = panel.querySelector('h2');
    heading.textContent = 'Review import';
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }

  function offerHelp() {
    const fragments = fragmentsFor(draft.pending);
    if (!fragments.length || (managed && fragments.length>32)) return;
    const block = document.createElement('section');
    block.className = 'import-source';
    block.innerHTML = `<details><summary>Review text for optional local model</summary><pre></pre></details>
      <label class="practice-check"><input type="checkbox" data-consent> Send only these lines to the local Ollama service for this import.</label>
      <button type="button" class="button secondary" data-assist disabled>Suggest structure</button>
      <p role="status">You can edit the fields yourself instead.</p>`;
    if (synthetic) {
      block.querySelector('summary').textContent='Review fixed synthetic excerpt for Mistral EU';
      block.querySelector('label').lastChild.textContent=' Allow Mistral EU to label this fictional excerpt once. You can edit manually instead.';
    }
    review.prepend(block);
    const parts = managed ? fragments.map(maskedSpan) : fragments.map(f => f.text);
    if (managed) {
      block.querySelector('details').open=true;
      block.querySelector('summary').textContent='Check the masked text and line order before sharing';
      block.querySelector('label').lastChild.textContent=' I agree to send these markers and job terms once through Matchmappe in Frankfurt to Mistral EU for CV structure suggestions. I can edit locally instead.';
      block.insertAdjacentHTML('afterbegin',tailoringNotice+'<label class="field">Pilot access code<input type="password" data-pilot autocomplete="off"></label>');
    }
    block.querySelector('pre').textContent = parts.join('\n');
    const check = block.querySelector('label.practice-check').querySelector('input');
    const code = block.querySelector('label.field')?.querySelector('input');
    const access=code && pilotAccess(code);
    if(code) code.oninput=event=>event.stopPropagation();
    const suggest = block.querySelector('button');
    const progress = block.querySelector('p');
    check.oninput = event => { event.stopPropagation(); suggest.disabled = !check.checked; };
    suggest.onclick = async () => {
      if (!check.checked || controller.signal.aborted) return;
      const request=managed && access();
      if (managed && !request.code) {progress.textContent='Enter the pilot access code or continue manually.';return;}
      check.checked=false;
      suggest.disabled = check.disabled = true;
      const stats = draft.cv.importStats;
      if(managed) stats.apiCostUsd=null;
      stats.fallback = 'attempted';
      stats.inputTokens = stats.outputTokens = null;
      const before = JSON.stringify(draft);
      const then = performance.now();
      const timeout = setTimeout(() => controller.abort(), Math.min(60000, 89000 - stats.ms));
      progress.textContent = 'Checking the selected lines. You can still edit manually.';
      try {
        const headers=new Headers({'Content-Type':'application/json'});
        if (managed) {
          headers.set('Authorization','Bearer '+request.code);
          code.value='';
        }
        const response = await fetch(managed?gatewayOrigin+'/api/pilot/structure':'/api/cv-assist', {
          method:'POST', signal:controller.signal, headers,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
          body:JSON.stringify(synthetic ? {consent:true,fixture:'demo1'} : {consent:true, fragments:parts, lines:fragments.map(f=>managed?f.index-fragments[0].index:f.index)}),
        });
        if (!panel.open) throw Error();
        if(managed && (response.ok || response.status===403)) request.finish(response.ok);
        const prediction = await response.json();
        if (!panel.open || before !== JSON.stringify(draft)) throw Error();
        stats.inputTokens = prediction.inputTokens ?? null;
        stats.outputTokens = prediction.outputTokens ?? null;
        if(managed) stats.apiCostUsd=stats.inputTokens==null||stats.outputTokens==null?null:
          (stats.inputTokens*.15+stats.outputTokens*.60)/1e6;
        if (!response.ok) throw Error();
        const roles = groundedRoles(fragments, spanLabels(fragments,prediction.references), recordId);
        if ((draft.cv.roles?.length ?? 0) + roles.length > 200) throw Error();
        stats.fallback = 'suggested';
        draft.cv.roles = [...(draft.cv.roles || []), ...roles];
        draft.masterCv = draft.masterCv.slice(0, -draft.pending.map(p=>p.line).join('\n').length).trimEnd();
        draft.pending = [];
        draft.notes = draft.notes.filter(note=>!note.startsWith('Experience needs') && !note.startsWith('No experience') && (draft.masterCv || !note.startsWith('Unmapped')));
        draft.notes.push('Model suggestion needs review. Compare each role and achievement with the source before confirming.');
        showDraft();
        status.textContent = 'Suggested structure ready for review.';
      } catch {
        progress.textContent = 'No suggestion applied. Review the original text and edit manually.';
        stats.fallback = 'failed';
      } finally {
        clearTimeout(timeout);
        const elapsed = Math.round(performance.now()-then);
        reviewWait += elapsed;
        stats.ms += elapsed;
        status.setAttribute('data-assist-result', stats.fallback);
      }
    };
  }

  function updatePreview() {
    review.querySelector('.import-paper').innerHTML = views.cvPaper(cvDocument(draft));
  }

  if (synthetic) void read(null);
  else {
    picker.onchange = () => { if (picker.files[0]) void read(picker.files[0]); };
    if (start === 'paste-cv') {
      manual.closest('details').open = true;
      manual.focus();
    } else if (start === 'import-cv' && !enabled) {
      try { picker.click(); }
      catch { failure('picker', 'Choose your CV below or paste its text.'); }
    }
  }

  async function read(file) {
    if (picker.disabled) return;
    if (!file && !manual.value.trim()) { status.textContent = 'Add text before reviewing.'; return; }
    details.setAttribute('hidden', '');
    report.textContent = '';
    original = file;
    picker.disabled = manual.disabled = true;
    started = performance.now();
    reporting = enabled && consent.checked;
    count('attempt');
    panel.querySelector('[data-map]').setAttribute('disabled', '');
    status.textContent = 'Reading your CV…';
    let extracted = '';
    try {
      const result = await parseImport(file ? {file} : {result:{text:manual.value}}, controller.signal, text=>{ extracted = text; status.textContent = 'Mapping extracted text…'; });
      if (panel.open) reviewText(result.draft,result.warning);
    } catch (error) {
      if (controller.signal.aborted || !panel.open) return;
      if (!manual.value && extracted) manual.value = extracted;
      const code = error?.cause || (draft ? 'review' : extracted ? 'mapping' : 'unknown');
      failure(code, diagnostic(error?.cause) === 'unknown'
        ? 'Could not prepare your CV. Try pasted text or enter your details manually.' : error.message);
      manual.closest('details').open = true;
      details.scrollIntoView({ block: 'nearest' });
    } finally {
      manual.disabled = false;
      picker.value = '';
      picker.disabled = false;
      panel.querySelector('[data-map]').removeAttribute('disabled');
    }
  };

  review.addEventListener('input', event => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
    if (field.hasAttribute('data-consent')) return;
    resetReview();
    review.querySelector('[data-assist]')?.closest('section')?.remove();
    const { cvProfile, cvField } = field.dataset;
    changed.add(cvProfile || (cvField ? field.closest('[data-cv-entry]').getAttribute('data-cv-entry') + ':' + cvField : 'unmapped'));
    if (cvProfile) draft.cv[cvProfile] = field.value;
    else if (cvField) {
      const key = field.closest('[data-editor-section]').getAttribute('data-editor-section');
      const id = field.closest('[data-cv-entry]').getAttribute('data-cv-entry');
      draft.cv[key].find(entry => entry.id === id)[cvField] = field.value;
      if (cvField === 'organisation') refreshEmployers(field.closest('[data-editor-section]'));
    } else draft.masterCv = field.value;
    updatePreview();
  });

  panel.onclick = async event => {
    event.stopPropagation();
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset;
    if ('copyDiagnostics' in data) {
      try {
        await navigator.clipboard.writeText(report.textContent);
        feedback.textContent = 'Diagnostics copied.';
      } catch {
        report.closest('details').open = true;
        feedback.textContent = 'Select and copy the code below.';
      }
      return;
    }
    if ('cancel' in data) return panel.close();
    if ('map' in data) return read(null);
    if ('preview' in data) {
      const preview = review.querySelector('.import-preview');
      preview.scrollIntoView({ block: 'start' });
      preview.scrollTop = 0;
      if (preview instanceof HTMLElement) preview.focus({ preventScroll: true });
      return;
    }
    if ('confirm' in data) {
      if (!reviewed.parentElement.hidden && !reviewed.checked) return;
      if (!cvText(cvDocument(draft))) {
        status.textContent = 'Add CV content before confirming.';
        panel.scrollTop = 0;
        return;
      }
      if (replacing && !await confirmDecision('Replace master CV?',
        'This replaces your master CV and its comparison text. Saved job drafts stay as they are.', 'Replace CV')) return;
      if (!panel.open) return;
      // Local review observations, never uploaded. Includes idle time.
      draft.cv.importStats.reviewMs = Math.max(0, Math.round(performance.now()-reviewStarted)-reviewWait);
      draft.cv.importStats.editedFields = changed.size;
      if (save(draft,original)) {
        count('success');
        panel.close();
      } else {
        failure('save', 'Could not save. Your previous CV is unchanged. Copy your edits before closing.');
        details.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    const section = button.closest('[data-editor-section]');
    if (!section) return;
    resetReview();
    review.querySelector('[data-assist]')?.closest('section')?.remove();
    const key = section.getAttribute('data-editor-section');
    const entries = draft.cv[key] ??= [];
    draft.cv.importStats.entryChanges = (draft.cv.importStats.entryChanges || 0) + 1;
    if (data.addCvEntry) entries.push({ id: recordId() });
    else draft.cv[key] = entries.filter(entry => entry.id !== data.removeCvEntry);
    section.outerHTML = views.cvEditorSection(cvSections.find(item => item.key === key), draft.cv[key]);
    const updated = review.querySelector('[data-editor-section="' + key + '"]');
    const focus = updated.querySelector(data.addCvEntry ? 'fieldset:last-of-type input' : 'button[data-add-cv-entry]');
    if (focus instanceof HTMLElement) focus.focus();
    updatePreview();
  };
}
