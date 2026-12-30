import { createSession, workspaceSelection, openJob, visibleJobs, filteredLiveRows, liveRows, currentFeed, resumePanel, today, prepareJob } from './session.mjs';
import { cvDocument, cvSections, cvText, findDuplicate, jobsCsv, sourceUrl } from '../domain/fieldbook.mjs';
import { mode, state, damaged, saveFailed, onSave, loadWorkspace, loadFeeds, storeFeeds, persist, flushChanges, scheduleSave, switchWorkspace } from './workspace.mjs';
import { refreshLiveFeeds } from './live.mjs';
import { createViews } from './views.mjs';

const root = document.querySelector('#app');
const dialog = document.querySelector('dialog');
const practiceDialog = document.createElement('dialog');
practiceDialog.setAttribute('aria-labelledby', 'practice-title');
document.body.append(practiceDialog);
const notice = document.querySelector('#notice');
let noticeTimer;
const ui = createSession(state, loadFeeds());
const narrowScreen = matchMedia('(max-width: 700px)');
const views = () => createViews(ui, state, mode, damaged.has(mode), saveFailed);
function render() {
  root.innerHTML = views().render();
}

function showJobForm(job = {}, tailor = false) {
  dialog.innerHTML = views().showJobForm(job, tailor);
  dialog.showModal();
}

function reviewPracticeBrief(job) {
  practiceDialog.innerHTML = views().reviewPracticeBrief(job);
  practiceDialog.showModal();
}

function toast(message) {
  if (saveFailed) return;
  notice.textContent = message;
  notice.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('visible'), 3200);
}

onSave((ok, message, recovered) => {
  if (!ok) {
    clearTimeout(noticeTimer);
    notice.textContent = 'Changes could not be saved. Keep this tab open and copy your work.';
    notice.classList.add('visible');
    return;
  }
  if (recovered) {
    notice.classList.remove('visible');
    const status = root.querySelector('#master-cv-status');
    if (ui.masterCvInput === state.profile.masterCv) ui.masterCvInput = undefined;
    if (status && ui.masterCvInput === undefined) status.textContent = 'Stored in this browser as plain text';
  }
  if (message) toast(message);
});

window.addEventListener('pagehide', flushChanges);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushChanges();
});

async function updateLiveFeeds() {
  if (ui.liveLoading) return;
  ui.liveLoading = true;
  const refresh = root.querySelector('[data-action="refresh-live"]');
  refresh?.setAttribute('aria-disabled', 'true');
  if (refresh) refresh.textContent = 'Checking employers…';
  root.querySelector('#live-status').innerHTML = views().liveStatus();
  const results = await refreshLiveFeeds();
  ui.liveCache = Object.fromEntries(results.map(result => [result.key, result]));
  try { storeFeeds(ui.liveCache); }
  catch { toast('This browser couldn’t keep a copy of the listings.'); }
  ui.liveLoading = false;
  if (ui.view === 'discover') {
    const control = root.querySelector('[data-action="refresh-live"]');
    control.setAttribute('aria-disabled', 'false');
    control.textContent = 'Refresh listings';
    root.querySelector('.feed-checks').innerHTML = views().feedChecks();
    showLiveFilterResults();
  }
}

function showLiveFilterResults() {
  const listScroll = root.querySelector('.live-results-list')?.scrollTop ?? 0;
  const roles = filteredLiveRows(ui);
  root.querySelector('#live-list').innerHTML = views().liveList(roles);
  root.querySelector('#live-status').innerHTML = views().liveStatus(roles.length);
  const list = root.querySelector('.live-results-list');
  if (list) list.scrollTop = listScroll;
}

function saveLiveRole(feedId) {
  const job = liveRows(ui).find(role => role.feedId === feedId);
  if (!job) { toast('Refresh listings before saving this job.'); return; }
  if (mode === 'demo' && !enterWorkspace('personal')) return;
  const existing = findDuplicate(state.jobs, job);
  if (existing) return existing;
  const saved = { ...job, id: crypto.randomUUID(), stage: 'Saved', savedDate: today() };
  state.jobs = [saved, ...state.jobs];
  persist('Job saved to your tracker');
  return saved;
}

practiceDialog.addEventListener('click', async event => {
  if (!(event.target instanceof Element)) return;
  const action = event.target.closest('button')?.dataset.briefAction;
  if (!action) return;
  if (action === 'close') { practiceDialog.close(); return; }
  const editor = practiceDialog.querySelector('textarea');
  const status = practiceDialog.querySelector('[role="status"]');
  if (!editor.value.trim()) {
    status.textContent = 'Write a brief before exporting.';
    editor.focus();
    return;
  }
  if (action === 'download') {
    const url = URL.createObjectURL(new Blob([editor.value], { type: 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'interview-practice-brief.md';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = 'Markdown downloaded.';
    return;
  }
  try {
    await navigator.clipboard.writeText(editor.value);
    status.textContent = 'Brief copied.';
  } catch {
    editor.focus();
    editor.select();
    status.textContent = 'Brief selected. Use your keyboard to copy it.';
  }
});

function updateSelected(changes, message) {
  state.jobs = state.jobs.map(job => job.id === ui.selected ? { ...job, ...changes } : job);
  if (ui.filter !== 'All jobs' && changes.stage && changes.stage !== ui.filter) ui.filter = 'All jobs';
  persist(message);
  const formId = document.activeElement?.closest('form')?.id;
  render();
  if (formId) root.querySelector(`#${formId} button[type="submit"]`)?.focus({ preventScroll: true });
}

function saveJob(form) {
  const input = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value).trim()]));
  const problem = message => { form.querySelector('#form-error').textContent = message; };
  const switchWorkspace = mode === 'demo' && !input.id;
  const destination = switchWorkspace ? loadWorkspace('personal') : state;
  const { job, current, error } = prepareJob(input, destination);
  if (error) return problem(error);
  if (switchWorkspace && !enterWorkspace('personal', destination)) return;
  if (ui.view === 'discover') ui.searchOrigin = searchPosition();
  state.jobs = current ? state.jobs.map(item => item.id === job.id ? job : item) : [job, ...state.jobs];
  openJob(ui, job.id, current ? ui.panel : form.dataset.tailor ? 'application' : 'overview');
  ui.trackerSection = 'jobs';
  if (form.dataset.tailor) {
    ui.matchOrigin = true;
    ui.matchingJobId = job.id;
  }
  dialog.close();
  persist('Job saved');
  render();
  focusSelectedJob();
}

function focusSelectedJob() {
  const focusDetail = ui.searchOrigin || ui.matchOrigin || ui.trackerView === 'table' || narrowScreen.matches;
  const target = focusDetail ? root.querySelector('.role-title h2') : root.querySelector(`[data-job="${CSS.escape(ui.selected ?? '')}"]`);
  target?.focus({ preventScroll: !focusDetail });
}

function searchPosition(button) {
  const row = button?.closest('[data-result]');
  return {
    result: row?.dataset.result,
    previewOpen: Boolean(row?.querySelector('details[open]')),
    scroll: window.scrollY,
    listScroll: root.querySelector('.live-results-list')?.scrollTop ?? 0,
  };
}

function openSearchJob(job, button) {
  ui.searchOrigin = searchPosition(button);
  ui.matchOrigin = false;
  openJob(ui, job.id, resumePanel(job));
  render();
  window.scrollTo(0, 0);
  focusSelectedJob();
}

function backToSearch() {
  const origin = ui.searchOrigin;
  ui.searchOrigin = null;
  ui.mobileDetail = false;
  ui.view = 'discover';
  render();
  const row = origin.result && root.querySelector(`[data-result="${CSS.escape(origin.result)}"]`);
  const preview = row && row.querySelector('details');
  if (preview && origin.previewOpen) preview.open = true;
  const focus = row ? row.querySelector('[data-open-saved]') : root.querySelector('#live-query');
  const list = root.querySelector('.live-results-list');
  if (list) list.scrollTop = origin.listScroll;
  window.scrollTo(0, origin.scroll);
  focus?.focus({ preventScroll: true });
}

function readLiveFilters(form) {
  const data = new FormData(form);
  const values = Object.fromEntries(data);
  return { ...values, arrangements: data.getAll('arrangements') };
}

function saveSearch() {
  const saved = state.savedSearches ??= [];
  const filters = readLiveFilters(root.querySelector('#live-filter-form'));
  const setup = { query: ui.liveQuery, includeUnconfirmed: ui.includeUnconfirmed, filters };
  const name = window.prompt('Name this search', ui.liveQuery.trim() || 'Berlin jobs')?.trim().slice(0, 80);
  if (!name) return;
  const existing = saved.find(search => search.name.toLowerCase() === name.toLowerCase());
  if (existing) Object.assign(existing, setup);
  else saved.push({ id: crypto.randomUUID(), name, ...setup });
  persist('Search saved');
  render();
  root.querySelector('#saved-search').focus();
}

function showJobCv() {
  ui.returnToJobCv = false;
  ui.view = 'jobs';
  render();
  root.querySelector('.tab[data-panel="application"]')?.focus();
}

function updateMatchEvidence() {
  const results = root.querySelector('#match-evidence');
  results.innerHTML = views().matchEvidence();
  results.focus();
}

function updateCvPreview() {
  const preview = root.querySelector('#cv-preview-paper');
  if (preview) preview.innerHTML = views().cvPaper();
}

function updateCvEntries(button, idToRemove) {
  const details = button.closest('[data-editor-section]');
  const key = details.dataset.editorSection;
  const section = cvSections.find(item => item.key === key);
  const content = state.profile.cv ??= {};
  const entries = content[key] ??= [];
  const nextId = idToRemove ? '' : crypto.randomUUID();
  content[key] = idToRemove ? entries.filter(entry => entry.id !== idToRemove) : [...entries, { id: nextId }];
  persist();
  details.outerHTML = views().cvEditorSection(section, content[key]);
  const updated = root.querySelector(`[data-editor-section="${key}"]`);
  updated.open = true;
  const focus = nextId ? updated.querySelector(`[data-cv-entry="${nextId}"] input`) : updated.querySelector('[data-add-cv-entry]');
  focus?.focus();
  updateCvPreview();
}

function printCv(doc) {
  document.querySelector('.cv-print-sheet')?.remove();
  const sheet = document.createElement('div');
  sheet.className = 'cv-print-sheet';
  sheet.innerHTML = views().cvPaper(doc);
  document.body.append(sheet);
  window.addEventListener('afterprint', () => sheet.remove(), { once: true });
  window.print();
}

function exportCsv() {
  const url = URL.createObjectURL(new Blob([jobsCsv(state.jobs)], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = mode === 'demo' ? 'fieldbook-demo.csv' : 'fieldbook-vacancies.csv';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('CSV exported');
}

document.addEventListener('click', async event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('button');
  if (!button) return;
  const { action, job, panel: nextPanel, view: nextView, removeEvidence, stageFilter, saveLive, openSaved, cvSection: nextCvSection, matchJob, tailorJob, addCvEntry, removeCvEntry, liveOption, trackerSection: nextTrackerSection, trackerView: nextTrackerView, sortJob } = button.dataset;
  if (nextView) {
    if (nextView === 'discover' && mode === 'demo' && !enterWorkspace('personal')) return;
    ui.view = nextView;
    ui.returnToJobCv = false;
    ui.searchOrigin = null;
    ui.matchOrigin = false;
    ui.letterOrigin = '';
    if (ui.view === 'profile') ui.cvSection = 'master';
    if (ui.view === 'jobs') ui.trackerSection = 'jobs';
    ui.mobileDetail = false;
    render();
    window.scrollTo(0, 0);
    root.querySelector('#main-content').focus({ preventScroll: true });
    if (ui.view === 'discover' && !Object.values(ui.liveCache).some(currentFeed)) updateLiveFeeds();
    return;
  }
  if (nextCvSection) {
    ui.cvSection = nextCvSection;
    render();
    root.querySelector(`.cv-tabs [data-cv-section="${nextCvSection}"]`)?.focus();
    return;
  }
  if (addCvEntry || removeCvEntry) { updateCvEntries(button, removeCvEntry); return; }
  if (action === 'print-cv') { printCv(); return; }
  if (action === 'print-draft') {
    const job = state.jobs.find(item => item.id === ui.selected);
    if (job?.application?.trim()) printCv({ contacts: [], sections: [], pasted: job.application });
    return;
  }
  if (matchJob) {
    ui.matchingJobId = matchJob;
    root.querySelector('#match-options').innerHTML = views().trackedMatchResults();
    updateMatchEvidence();
    return;
  }
  if (tailorJob) {
    openJob(ui, tailorJob, 'application');
    ui.searchOrigin = null;
    ui.matchOrigin = true;
    render();
    window.scrollTo(0, 0);
    focusSelectedJob();
    return;
  }
  if (saveLive) {
    const saved = saveLiveRole(saveLive);
    if (saved) openSearchJob(saved, button);
    return;
  }
  if (openSaved) {
    const saved = state.jobs.find(item => item.id === openSaved);
    if (saved) openSearchJob(saved, button);
    return;
  }
  if (action === 'refresh-live') { await updateLiveFeeds(); return; }
  if (liveOption || action === 'back-to-live-list') {
    if (liveOption) ui.liveSelected = liveOption;
    ui.liveDetailOpen = Boolean(liveOption);
    showLiveFilterResults();
    const active = narrowScreen.matches && ui.liveDetailOpen
      ? root.querySelector('.live-detail > h3') : root.querySelector('[data-live-option][aria-pressed="true"]');
    active?.focus();
    return;
  }
  if (action === 'clear-live-filters') {
    ui.liveFilters = {};
    ui.includeUnconfirmed = false;
    ui.liveDetailOpen = false;
    render();
    root.querySelector('#live-query').focus();
    return;
  }
  if (action === 'save-search') { saveSearch(); return; }
  if (nextTrackerSection || nextTrackerView || sortJob) {
    if (nextTrackerSection) { ui.trackerSection = nextTrackerSection; ui.directoryOpen = false; }
    if (nextTrackerView) ui.trackerView = nextTrackerView;
    if (sortJob) ui.trackerSort = { key: sortJob, ascending: ui.trackerSort.key === sortJob ? !ui.trackerSort.ascending : sortJob !== 'salaryMax' };
    render();
    const selector = nextTrackerSection ? `[data-tracker-section="${nextTrackerSection}"]` : nextTrackerView ? `[data-tracker-view="${nextTrackerView}"]` : `[data-sort-job="${sortJob}"]`;
    root.querySelector(selector)?.focus();
    return;
  }
  if (action === 'add-directory' || action === 'cancel-directory') {
    ui.directoryOpen = action === 'add-directory';
    render();
    root.querySelector(ui.directoryOpen ? '#directory-form [name="name"]' : '[data-action="add-directory"]')?.focus();
    return;
  }
  if (stageFilter) { ui.filter = stageFilter; selectVisibleJob(); render(); root.querySelector(`[data-stage-filter="${stageFilter}"]`)?.focus(); return; }
  if (job) {
    ui.trackerBackSection = ui.trackerSection;
    if (ui.trackerSection !== 'jobs') { ui.trackerSection = 'jobs'; ui.filter = 'All jobs'; ui.query = ''; }
    ui.selected = job;
    ui.panel = resumePanel(state.jobs.find(item => item.id === ui.selected));
    ui.mobileDetail = true;
    render();
    focusSelectedJob();
    return;
  }
  if (nextPanel) { ui.panel = nextPanel; render(); root.querySelector(`.tab[data-panel="${nextPanel}"]`)?.focus(); return; }
  if (removeEvidence) {
    state.profile.achievements = state.profile.achievements.filter(item => item.id !== removeEvidence);
    for (const savedJob of state.jobs) {
      if (savedJob.proof !== removeEvidence) continue;
      savedJob.proof = '';
      if (savedJob.rehearsal === 'Rehearsed') savedJob.rehearsal = 'Needs another pass';
    }
    persist('Achievement removed');
    render();
  }
  if (action === 'add' || action === 'edit') showJobForm(action === 'edit' ? state.jobs.find(item => item.id === ui.selected) : {});
  if (action === 'review-practice-brief') {
    const currentJob = state.jobs.find(item => item.id === ui.selected);
    if (currentJob) reviewPracticeBrief(currentJob);
    return;
  }
  if (action === 'cancel') dialog.close();
  if (action === 'export') exportCsv();
  if (action === 'mark-applied' || action === 'mark-interview') {
    const applied = action === 'mark-applied';
    const currentJob = state.jobs.find(item => item.id === ui.selected);
    updateSelected(applied ? { stage: 'Applied', appliedDate: currentJob.appliedDate || today() } : { stage: 'Interview' }, applied ? 'Marked as applied' : 'Interview marked as scheduled');
    root.querySelector('.role-title h2')?.focus({ preventScroll: true });
  }
  if (action === 'add-proof') {
    const form = root.querySelector('#application-form');
    const input = form.querySelector('[data-new-proof]');
    const proof = form.querySelector('select[name=proof]');
    if (!(input instanceof HTMLTextAreaElement && proof instanceof HTMLSelectElement)) return;
    const text = input.value.trim();
    if (!text) { input.focus(); return toast('Enter an achievement first.'); }
    const achievement = { id: crypto.randomUUID(), text };
    state.profile.achievements.push(achievement);
    proof.add(new Option(text, achievement.id), proof.options[proof.options.length - 1]);
    proof.value = achievement.id;
    proof.dispatchEvent(new Event('input', { bubbles: true }));
    input.value = '';
    input.closest('details').open = false;
    proof.focus();
    persist('Achievement saved to your profile');
  }
  if (action === 'personal' || action === 'demo') {
    if (!enterWorkspace(action)) return;
    ui.view = 'jobs';
    render();
    root.querySelector('#main-content').focus();
  }
  if (action === 'back-to-list') {
    ui.mobileDetail = false;
    ui.trackerSection = ui.trackerBackSection;
    ui.trackerBackSection = 'jobs';
    render();
    root.querySelector(`[data-job="${CSS.escape(ui.selected ?? '')}"]`)?.focus();
  }
  if (action === 'back-to-results') { backToSearch(); return; }
  if (action === 'back-to-match') {
    ui.matchOrigin = false;
    ui.view = 'profile';
    ui.cvSection = 'match';
    render();
    root.querySelector('.cv-tabs [data-cv-section="match"]').focus();
    return;
  }
  if (action === 'open-cover-letter') {
    ui.letterJobId = ui.selected;
    ui.letterOrigin = ui.selected;
    ui.view = 'profile';
    ui.cvSection = 'letter';
    render();
    window.scrollTo(0, 0);
    root.querySelector('#letter-job')?.focus();
    return;
  }
  if (action === 'back-from-cover-letter') {
    ui.selected = ui.letterOrigin;
    ui.letterOrigin = '';
    ui.view = 'jobs';
    ui.panel = 'apply';
    render();
    root.querySelector('.tab[data-panel="apply"]')?.focus();
    return;
  }
  if (action === 'insert-letter-proof') {
    const jobForLetter = state.jobs.find(item => item.id === ui.letterJobId);
    const proof = state.profile.achievements.find(item => item.id === jobForLetter?.proof);
    const field = root.querySelector('[name="letterProof"]');
    if (proof && field && !field.value.trim()) {
      field.value = proof.text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    field?.focus();
    return;
  }
  if (action === 'draft-cover' || action === 'copy-letter') {
    const field = root.querySelector('#cover-letter-form textarea');
    const jobForLetter = state.jobs.find(item => item.id === ui.letterJobId);
    if (action === 'copy-letter') {
      if (!field.value.trim()) { field.focus(); return toast('Write a letter first.'); }
      try { await navigator.clipboard.writeText(field.value); toast('Letter copied'); }
      catch { field.select(); toast('Letter selected. Use your keyboard to copy it.'); }
      return;
    }
    if (field.value.trim()) { field.focus(); return toast('Edit the draft directly, or clear it before starting again.'); }
    if (!jobForLetter.letterWhy?.trim() || !jobForLetter.letterProof?.trim()) return toast('Add your reason for applying and an example from your experience.');
    const signOff = ['Kind regards,', state.profile.cv?.name?.trim()].filter(Boolean).join('\n');
    field.value = [
      'Dear Hiring Team,',
      `I’m applying for the ${jobForLetter.role} role at ${jobForLetter.company}. ${jobForLetter.letterWhy.trim()}`,
      jobForLetter.letterProof.trim(),
      'Thank you for considering my application.',
      signOff,
    ].join('\n\n');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
    return;
  }
  if (action === 'save-match-job' && ui.comparedPosting) {
    showJobForm({ ...ui.comparedPosting, location: state.profile.location || '' }, true);
    return;
  }
  if (action === 'open-master-cv') {
    ui.view = 'profile';
    ui.cvSection = 'master';
    ui.returnToJobCv = true;
    render();
    root.querySelector('#master-cv-form textarea')?.focus();
    return;
  }
  if (action === 'back-to-job-cv') { showJobCv(); return; }
  if (action === 'use-master-cv' || action === 'record-cv-draft') {
    const field = root.querySelector(action === 'use-master-cv' ? '#application-form textarea[name="application"]' : '#submitted-form textarea');
    const currentJob = state.jobs.find(item => item.id === ui.selected);
    const form = field?.form;
    const data = form ? new FormData(form) : null;
    const selection = form?.querySelector('[name="cvItem"]') ? { entries: new Set(data.getAll('cvItem')), lines: new Set(data.getAll('cvLine')) } : undefined;
    const content = action === 'use-master-cv' ? cvText(cvDocument(state.profile, selection)) : currentJob?.application;
    if (action === 'use-master-cv' && !content.trim()) return toast('Select at least one entry to start the draft.');
    if (field && !field.value.trim() && content?.trim()) {
      field.value = content;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.focus();
    }
    return;
  }
  if (action === 'draft') {
    const form = root.querySelector('#application-form');
    const proof = state.profile.achievements.find(item => item.id === form.elements.proof.value);
    if (!proof) return toast('Choose an achievement to insert.');
    const field = form.elements.application;
    field.value = [field.value.trim(), proof.text].filter(Boolean).join('\n\n');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  }
  if (action === 'copy') {
    const field = root.querySelector('#application-form')?.querySelector('textarea[name=application]');
    if (field && !(field instanceof HTMLTextAreaElement)) return;
    const draft = field?.value ?? state.jobs.find(item => item.id === ui.selected)?.application ?? '';
    if (!draft.trim()) { field?.focus(); return toast('Write a CV bullet first.'); }
    try { await navigator.clipboard.writeText(draft); toast('Draft copied'); }
    catch {
      if (!field) { ui.panel = 'application'; render(); }
      const editor = root.querySelector('#application-form textarea[name=application]');
      if (editor instanceof HTMLTextAreaElement) editor.select();
      toast('Draft selected. Use your keyboard to copy it.');
    }
  }
});

function enterWorkspace(workspace, data) {
  if (!switchWorkspace(workspace, data, () => window.confirm('Saving is paused. Discard unsaved edits and switch workspace?'))) return false;
  Object.assign(ui, workspaceSelection(state));
  return true;
}

document.addEventListener('submit', event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const data = new FormData(form);
  const value = name => String(data.get(name) ?? '').trim();
  switch (form.getAttribute('id')) {
    case 'search-form':
      ui.searchRole = value('role');
      ui.searchCity = value('city');
      ui.openSearchSites = true;
      render();
      root.querySelector('.source-list')?.querySelector('a')?.focus();
      break;
    case 'job-form': saveJob(form); break;
    case 'directory-form': {
      const name = value('name');
      if (!name) return toast('Enter a name.');
      const key = ui.trackerSection;
      const entries = state[key] ??= [];
      const entry = { name, company: value('company'), email: value('email'), url: value('url'), notes: value('notes') };
      if (entry.url && !sourceUrl(entry.url)) return toast('Enter an HTTP or HTTPS website.');
      const existing = entries.find(item => item.name.toLowerCase() === name.toLowerCase()
        && (key === 'companies' || (item.company === entry.company && item.email === entry.email && item.notes === entry.notes)));
      if (existing && key === 'people') return toast('This contact is already saved.');
      if (existing) Object.assign(existing, entry);
      else entries.push(entry);
      ui.directoryOpen = false;
      persist('Saved in your tracker');
      render();
      root.querySelector('.directory-panel')?.querySelector('button')?.focus();
      break;
    }
    case 'match-form':
      if (!value('role') || !value('company') || !value('posting')) return toast('Enter a job title, company, and description.');
      ui.comparedPosting = { role: value('role'), company: value('company'), posting: value('posting') };
      ui.matchingJobId = '';
      root.querySelector('#match-options').innerHTML = views().trackedMatchResults();
      updateMatchEvidence();
      break;
    case 'master-cv-form':
      state.profile.masterCv = value('masterCv');
      if (!persist('Master CV saved')) return;
      ui.masterCvInput = undefined;
      form.querySelector('#master-cv-status').textContent = 'Stored in this browser as plain text';
      if (ui.returnToJobCv) showJobCv();
      else updateCvPreview();
      break;
    case 'profile-form':
      state.profile = { ...state.profile, roles: value('roles'), location: value('location'), language: value('language'), floor: Number(value('floor')), basis: value('basis') };
      persist('Preferences saved'); render(); break;
    case 'evidence-form':
      if (!value('text')) return;
      state.profile.achievements.push({ id: crypto.randomUUID(), text: value('text') });
      persist('Achievement saved'); render(); break;
  }
});

function selectVisibleJob() {
  const jobs = visibleJobs(ui, state);
  if (!jobs.some(job => job.id === ui.selected)) { ui.selected = jobs[0]?.id; ui.panel = 'overview'; }
}

function updateList() {
  selectVisibleJob();
  root.querySelector('#job-list').innerHTML = ui.trackerView === 'table' ? views().trackerTable() : views().listItems();
  const detail = root.querySelector('#role-detail');
  if (detail) detail.innerHTML = views().detailView();
}

root.addEventListener('input', event => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
  if (field.id === 'job-search') { ui.query = field.value; return updateList(); }
  if (field.id === 'live-query') { ui.liveQuery = field.value; ui.liveDetailOpen = false; return showLiveFilterResults(); }
  const checked = field instanceof HTMLInputElement && field.checked;
  if (['cover-notes', 'cover-letter-form'].includes(field.form?.id)) {
    const jobForLetter = state.jobs.find(item => item.id === ui.letterJobId);
    if (jobForLetter) { jobForLetter[field.name] = field.value; scheduleSave(); }
    return;
  }
  if (field.dataset.cvProfile || field.dataset.cvField || field.dataset.cvStyle) {
    const value = field.type === 'checkbox' ? checked : field.value;
    const content = state.profile.cv ??= {};
    if (field.dataset.cvProfile) content[field.dataset.cvProfile] = value;
    if (field.dataset.cvField) {
      const editorSection = field.closest('[data-editor-section]').getAttribute('data-editor-section');
      const cvEntry = field.closest('[data-cv-entry]').getAttribute('data-cv-entry');
      const entry = content[editorSection].find(item => item.id === cvEntry);
      if (entry) entry[field.dataset.cvField] = value;
    }
    if (field.dataset.cvStyle) (state.profile.cvStyle ??= {})[field.dataset.cvStyle] = value;
    scheduleSave();
    updateCvPreview();
    return;
  }
  if (field.id === 'match-search') {
    ui.matchQuery = field.value;
    root.querySelector('#match-options').innerHTML = views().trackedMatchResults();
    return;
  }
  if (field.form?.id === 'match-form') {
    ui.matchInput[field.name] = field.value;
    return;
  }
  if (field.name === 'masterCv') {
    ui.masterCvInput = field.value === (state.profile.masterCv ?? '') ? undefined : field.value;
    root.querySelector('#master-cv-status').textContent = !saveFailed && ui.masterCvInput === undefined ? 'Stored in this browser as plain text' : 'Unsaved changes';
    return;
  }
  if (field.name === 'cvItem') {
    for (const line of field.closest('.cv-choice').querySelectorAll('[name="cvLine"]')) if (line instanceof HTMLInputElement) line.disabled = !checked;
    return;
  }
  if (field.name === 'cvLine') return;
  const autoSaveForms = ['application-form', 'submitted-form', 'interview-form'];
  const decisionNote = field.form?.id === 'decision-form' && field.name === 'note';
  if ((!autoSaveForms.includes(field.form?.id) && !decisionNote) || !field.name) return;
  const job = state.jobs.find(item => item.id === ui.selected);
  if (!job) return;
  job[field.name] = field.type === 'checkbox' ? checked : field.value;
  if (field.name === 'application') {
    job.claimChecked = false;
    const claim = field.form.elements.namedItem('claimChecked');
    if (claim instanceof HTMLInputElement) claim.checked = false;
    const startCv = field.form.querySelector('.start-cv');
    if (startCv instanceof HTMLElement) startCv.hidden = Boolean(field.value.trim());
  }
  if (field.name === 'submitted') {
    const useDraft = field.form.querySelector('[data-action="record-cv-draft"]');
    if (useDraft instanceof HTMLElement) useDraft.hidden = Boolean(field.value.trim());
  }
  if (field.name === 'proof') {
    root.querySelector('#proof-hint').textContent = field.value === 'gap'
      ? 'Describe related experience honestly, or leave this requirement out of your CV.'
      : 'Choose work you can explain in an interview.';
    field.form.querySelector('[data-action="draft"]').toggleAttribute('hidden', !field.value || field.value === 'gap');
  }
  if (field.name === 'round') {
    root.querySelector('#round-prompt').textContent = views().roundPrompt(field.value);
    root.querySelector('#report-matches').innerHTML = views().reportMatches(job);
  }
  if (['requirement', 'proof', 'submitted', 'interview', 'round'].includes(field.name) && job.rehearsal === 'Rehearsed') {
    job.rehearsal = 'Needs another pass';
    const rehearsal = root.querySelector('[name="rehearsal"]');
    if (rehearsal instanceof HTMLSelectElement) rehearsal.value = job.rehearsal;
  }
  scheduleSave();
});

root.addEventListener('change', event => {
  const field = event.target;
  if (!(field instanceof HTMLSelectElement || field instanceof HTMLInputElement)) return;
  if (field.id === 'letter-job') {
    ui.letterJobId = field.value;
    render();
    document.getElementById('letter-job').focus();
  }
  if (field.form?.id === 'live-filter-form') {
    ui.liveFilters = readLiveFilters(field.form);
    ui.includeUnconfirmed = field.form.querySelector('#live-unconfirmed:checked') !== null;
    ui.advancedFiltersOpen = field.form.querySelector('.advanced-filters').hasAttribute('open');
    ui.liveDetailOpen = false;
    showLiveFilterResults();
  }
  if (field.id === 'saved-search') {
    const saved = state.savedSearches?.find(search => search.id === field.value);
    if (saved) {
      ui.liveQuery = saved.query;
      ui.liveFilters = saved.filters;
      ui.includeUnconfirmed = saved.includeUnconfirmed;
      ui.liveDetailOpen = false;
      render();
      const chooser = root.querySelector('#saved-search');
      if (!(chooser instanceof HTMLSelectElement)) return;
      chooser.value = saved.id;
      chooser.focus();
    }
  }
  if (field.id === 'job-stage') {
    const job = state.jobs.find(item => item.id === ui.selected);
    const stage = field.value;
    updateSelected(stage === 'Applied' && !job.appliedDate ? { stage, appliedDate: today() } : { stage }, 'Job stage updated');
    document.getElementById('job-stage')?.focus({ preventScroll: true });
  }
});

render();
