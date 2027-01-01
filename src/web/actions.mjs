import { forgetCode, rewriteDialog } from './rewrite-dialog.mjs';
import { editAchievements } from './achievement-editor.mjs';
import { rememberOriginal } from './rehearsal.mjs';
import { askDecision, confirmDecision } from './decision-dialog.mjs';
import { transferDialog } from './transfer.mjs';
import { showQuestions } from './questions.mjs';
import { validAnswer, scopedAnswers, posting } from '../domain/answers.mjs';
import { recordId, editJob, stageChange, removeAchievement, saveContact, createSession, workspaceSelection, openJob, visibleJobs, filteredLiveRows, liveRows, currentFeed, resumePanel, today, prepareJob } from './session.mjs';
import { tailorCv, achievementMatch, coverLetter, cvDocument, cvSections, cvText, findDuplicate, jobsCsv, impactQuestion, draftImpactRevision } from '../domain/matchmappe.mjs';
import { examples } from './demo.mjs';
import { leave, flushChanges, hasWorkspace, eraseLocalData, originalData, continueRecovery, waiting, fallback, mode, state, damaged, saveFailed, loadWorkspace, loadFeeds, storeFeeds, persist, scheduleSave, switchWorkspace } from './workspace.mjs';
import { refreshLiveFeeds, usesSharedListings } from './live.mjs';
import { questionFor, isPreference } from '../domain/qualifications.mjs';
import { employmentOptions } from '../domain/recommendations.mjs';
import { keywordCoverage, claimStatus, refreshEmployers, createViews } from './views.mjs';

import { importDialog } from './import-dialog.mjs';
import { pauseReview, reviewSummary, startComparison } from './comparison.mjs';

export const root = document.querySelector('#app');
const dialog = document.querySelector('dialog');
const notice = document.querySelector('#notice');
let noticeTimer;
const ui = createSession({});
const narrowScreen = matchMedia('(max-width: 700px)');
const views = () => createViews(ui, state, mode, damaged.has(mode), saveFailed, waiting, fallback, typeof originalData() === 'string');
const selectedJob = (id = ui.selected) => state.jobs.find(item => item.id === id);

function writeField(field, value) {
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.focus();
}

function textArea(selector) {
  const field = root.querySelector(selector);
  return field instanceof HTMLTextAreaElement ? field : null;
}

function focusElement(element, options = {}) {
  const target = typeof element === 'string' ? root.querySelector(element) : element;
  if (target instanceof HTMLElement) target.focus(options);
}

export function render(selector = '') {
  if (publicPage) return;
  if (ui.view!=='discover' || !ui.recommendation || ui.recommendationSetup || waiting) endComparison();
  root.innerHTML = views().render();
  checkQuestions();
  if (waiting) {
    dialog.close();
    for (const field of root.querySelectorAll('input,textarea,select,button:not([data-view],[data-job],[data-panel],[data-cv-section],[data-tracker-section],[data-action=tracker-filters],[data-layout],#mobile-sort,[data-action=demo],[data-action=personal],[data-action=back-to-list],[data-action=download-original])')) field.setAttribute('disabled', '');
  }
  if (selector) focusElement(selector);
}

function checkQuestions() {
  const panel = root.querySelector('#application-questions');
  const job = selectedJob();
  if (!panel || !job) return;
  if (waiting || damaged.has(mode)) {
    panel.textContent = 'Open an editable workspace to prepare answers.';
    return;
  }
  void showQuestions(panel,job,state.profile,rows => {
    if (waiting || damaged.has(mode) || selectedJob() !== job) return false;
    state.profile.answers = rows;
    return persist('Answer remembered');
  });
}

function showDialog(html) {
  dialog.innerHTML = html;
  dialog.showModal();
}

function toast(message, persistent = false) {
  if (saveFailed && !persistent) return;
  notice.textContent = message;
  notice.classList.add('visible');
  clearTimeout(noticeTimer);
  if (!persistent) noticeTimer = setTimeout(() => notice.classList.remove('visible'), 3200);
}

export function saved(ok, message, recovered) {
  if (!ok) {
    toast(message?.message || 'Changes could not be saved. Keep this tab open and copy your work.', true);
    if (message) {
      const reload = document.createElement('button');
      reload.textContent = 'Discard edits and reload';
      reload.onclick = () => location.reload();
      notice.append(reload);
    }
    return;
  }
  if (recovered) {
    notice.classList.remove('visible');
    const status = root.querySelector('#master-cv-status');
    if (ui.masterCvInput === state.profile.masterCv) ui.masterCvInput = undefined;
    if (status && ui.masterCvInput === undefined) status.textContent = 'Stored in this browser as plain text';
  }
  if (message) toast(message);
}

function showRefreshStatus() {
  const control = root.querySelector('[data-action="refresh-live"]');
  control.setAttribute('aria-disabled', String(ui.liveLoading));
  control.textContent = ui.liveLoading ? 'Checking employers…' : 'Refresh listings';
}

async function updateLiveFeeds() {
  if (ui.liveLoading || waiting) return;
  endComparison();
  ui.liveLoading = true;
  if (ui.recommendation) showLiveFilterResults();
  showRefreshStatus();
  root.querySelector('#live-status').innerHTML = views().liveStatus();
  const results = await refreshLiveFeeds(ui.liveCache);
  ui.liveCache = Object.fromEntries(results.map(result => [result.key, result]));
  try { if (!await storeFeeds(ui.liveCache)) ui.liveCache = await loadFeeds(); }
  catch { toast('This browser couldn’t keep a copy of the listings.'); }
  ui.liveLoading = false;
  if (ui.view === 'discover' && !waiting) {
    showRefreshStatus();
    root.querySelector('.feed-checks').innerHTML = views().feedChecks();
    showLiveFilterResults();
  }
}

let reviewClock;
function updateClocks() {
  if (!ui.comparison) return;
  for (const element of root.querySelectorAll('[data-clock]')) {
    element.textContent = reviewSummary(ui.comparison,element.getAttribute('data-clock'));
  }
}

function pauseClock() {
  clearInterval(reviewClock);
  pauseReview(ui.comparison);
  const control = root.querySelector('[data-action=timer]');
  if (control) control.textContent = 'Start timer';
  updateClocks();
}
document.addEventListener('visibilitychange',()=>{ if (document.hidden) pauseClock(); });
window.addEventListener('pagehide',pauseClock);

function endComparison() {
  if (!ui.comparison) return;
  pauseClock();
  ui.comparison.stop();
  ui.comparison = null;
  ui.shortlistGroup = 'Shortlist';
  ui.liveSelected = '';
  ui.liveDetailOpen = false;
}

function launchComparison(preferences,semantic,managed,useHistory,previous=null) {
  ui.comparison = startComparison(liveRows(ui),state.profile,preferences,(comparison,rows)=>{
    if (comparison!==ui.comparison) return;
    if (!rows) {
      endComparison();
      showLiveFilterResults();
      return toast('Comparison unavailable. Standard matching is still available.');
    }
    comparison.rows = rows;
    selectEngine(previous?.active ?? 'trial');
  },semantic,message=>{
    if(managed)return showLiveFilterResults();
    const status = root.querySelector('[data-progress]');
    if (status) status.textContent = message;
  },managed,ui.temporaryChecks,useHistory,previous);
  showLiveFilterResults();
}

function refreshComparison() {
  const prior=ui.comparison;
  if (!prior) return;
  pauseClock();
  prior.stop();
  try {
    launchComparison(prior.preferences,prior.semantic,prior.managed,prior.useHistory,prior);
  } catch {
    endComparison();
    toast('Could not update the comparison. Standard matching is still available.');
  }
}

function selectEngine(engine) {
  pauseClock();
  ui.comparison.active = engine;
  const rows = filteredLiveRows(ui,state.profile);
  ui.shortlistGroup = ['Shortlist','Adjacent','Conflicts'].find(group=>
    rows.some(job=>job.recommendation.group===group)) || 'Shortlist';
  ui.liveSelected = '';
  ui.liveDetailOpen = false;
  showLiveFilterResults();
  const list = root.querySelector('.live-results-list');
  if (list) list.scrollTop = 0;
  focusElement('[data-engine][aria-pressed=true]');
}

function showLiveFilterResults(resetPage = false) {
  if (resetPage) { ui.livePage = 0; ui.liveSelected = ''; }
  const listScroll = resetPage ? 0 : root.querySelector('.live-results-list')?.scrollTop ?? 0;
  const roles = filteredLiveRows(ui, state.profile);
  root.querySelector('#live-list').innerHTML = views().liveList(roles);
  root.querySelector('#live-status').innerHTML = views().liveStatus(roles.length);
  const list = root.querySelector('.live-results-list');
  if (list) list.scrollTop = listScroll;
}

function saveLiveRole(feedId) {
  const job = liveRows(ui).find(role => role.feedId === feedId);
  if (!job) { toast('Refresh listings before saving this job.'); return; }
  const existing = findDuplicate(state.jobs, job);
  if (existing) return existing;
  const saved = { ...job, id: recordId(), stage: 'Saved', savedDate: today() };
  state.jobs = [saved, ...state.jobs];
  persist('Job saved to your tracker');
  return saved;
}

async function copyText(text, label, editor, report = toast) {
  try {
    await navigator.clipboard.writeText(text);
    report(label + ' copied');
  } catch {
    const field = editor();
    field.focus();
    field.select();
    report(label + ' selected. Use your keyboard to copy it.');
  }
}

function exportBrief(action) {
  const editor = dialog.querySelector('textarea');
  const status = dialog.querySelector('[role="status"]');
  if (!editor.value.trim()) {
    status.textContent = 'Write a brief before exporting.';
    return editor.focus();
  }
  if (action === 'copy-brief') return copyText(editor.value, 'Brief', () => editor, text => { status.textContent = text; });
  download(editor.value, 'text/markdown', 'interview-practice-brief.md');
  status.textContent = 'Markdown downloaded.';
}

async function saveJob(form) {
  const input = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value).trim()]));
  const problem = message => { form.querySelector('#form-error').textContent = message; };
  const switchWorkspace = mode === 'demo' && !input.id;
  const destination = switchWorkspace ? loadWorkspace('personal') : state;
  const { job, current, error } = prepareJob(input, destination);
  if (error) return problem(error);
  if (switchWorkspace && !await enterWorkspace('personal', destination)) return problem('Personal workspace is busy or changed. Try again.');
  if (ui.view === 'discover') ui.searchOrigin = searchPosition();
  state.jobs = current ? state.jobs.map(item => item.id === job.id ? job : item) : [job, ...state.jobs];
  if (form.dataset.returnRow) {
    dialog.close();
    persist('Job saved');
    render(`[data-job="${CSS.escape(job.id)}"]`);
    return;
  }
  openJob(ui, job.id, current ? ui.panel : form.dataset.tailor ? 'application' : 'overview');
  ui.trackerSection = 'jobs';
  if (form.dataset.tailor) Object.assign(ui, { matchOrigin: true, matchingJobId: job.id });
  dialog.close();
  persist('Job saved');
  renderJob();
}

function renderJob(scroll = false) {
  render();
  if (scroll) window.scrollTo(0, 0);
  const focusDetail = ui.searchOrigin || ui.matchOrigin || ui.trackerView === 'table' || narrowScreen.matches;
  const target = focusDetail ? root.querySelector('.role-title h2') : root.querySelector(`[data-job="${CSS.escape(ui.selected ?? '')}"]`);
  focusElement(target, { preventScroll: scroll || !focusDetail });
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

function backToSearch() {
  const origin = ui.searchOrigin;
  Object.assign(ui, { view: 'discover', searchOrigin: null, mobileDetail: false });
  render();
  const row = origin.result && root.querySelector(`[data-result="${CSS.escape(origin.result)}"]`);
  const preview = row && row.querySelector('details');
  if (preview && origin.previewOpen) preview.open = true;
  const focus = row ? row.querySelector('[data-open-saved]') : root.querySelector('#live-query');
  const list = root.querySelector('.live-results-list');
  if (list) list.scrollTop = origin.listScroll;
  window.scrollTo(0, origin.scroll);
  focusElement(focus, { preventScroll: true });
}

function readLiveFilters(form) {
  const data = new FormData(form);
  return { ...Object.fromEntries(data), arrangements: data.getAll('arrangements') };
}

async function saveSearch() {
  const workspace = state;
  const filters = readLiveFilters(root.querySelector('#live-filter-form'));
  const setup = { query: ui.liveQuery, includeUnconfirmed: ui.includeUnconfirmed, filters };
  const name = (await askDecision({
    title: 'Save this search', accept: 'Save search', initial: ui.liveQuery.trim() || 'Germany jobs',
  }))?.trim();
  if (!name || workspace !== state) return;
  const saved = state.savedSearches ??= [];
  const existing = saved.find(search => search.name.toLowerCase() === name.toLowerCase());
  if (existing) Object.assign(existing, setup);
  else saved.push({ id: recordId(), name, ...setup });
  persist('Search saved');
  render('#saved-search');
}

function showJobCv() {
  ui.returnToJobCv = false;
  ui.view = 'jobs';
  render('.tab[data-panel="application"]');
}

function updateMatchEvidence(id) {
  ui.matchingJobId = id;
  root.querySelector('#match-options').innerHTML = views().trackedMatchResults();
  const results = root.querySelector('#match-evidence');
  results.innerHTML = views().matchEvidence();
  focusElement(results);
  if (narrowScreen.matches) results.scrollIntoView({ block: 'start' });
}

function updateCvPreview() {
  root.querySelector('#cv-next')?.toggleAttribute('hidden', !cvText(cvDocument(state.profile)).trim());
  const preview = root.querySelector('#cv-preview-paper');
  if (preview) preview.innerHTML = views().cvPaper();
}

function updateCvEntries(button, idToRemove) {
  const details = button.closest('[data-editor-section]');
  const key = details.dataset.editorSection;
  const section = cvSections.find(item => item.key === key);
  const content = state.profile.cv ??= {};
  const entries = content[key] ??= [];
  const nextId = idToRemove ? '' : recordId();
  content[key] = idToRemove ? entries.filter(entry => entry.id !== idToRemove) : [...entries, { id: nextId }];
  persist();
  details.outerHTML = views().cvEditorSection(section, content[key]);
  const updated = root.querySelector(`[data-editor-section="${key}"]`);
  const focus = nextId ? updated.querySelector(`[data-cv-entry="${nextId}"] input`) : updated.querySelector('[data-add-cv-entry]');
  focusElement(focus);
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

function download(text, type, filename) {
  const url = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function click(event) {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('button');
  if (!button) return;
  const { job, panel: nextPanel, view: nextView, removeEvidence, stageFilter, saveLive, openSaved, cvSection: nextCvSection, matchJob, tailorJob, addCvEntry, removeCvEntry, liveOption, trackerSection: nextTrackerSection, sortJob } = button.dataset;
  const action = button.dataset.action;
  if (nextView === 'welcome') {
    if (publicPage) return window.scrollTo(0, 0);
    if (!flushChanges()) return;
    if (ui.masterCvInput !== undefined && ui.masterCvInput.trim() !== state.profile.masterCv &&
        !await confirmDecision('Discard the pasted CV?', 'Your unsaved pasted text will be lost.', 'Discard and leave')) return;
    ui.masterCvInput = undefined;
    visit('about');
    return showPublic();
  }
  if (action === 'how') {
    focusElement('.welcome-steps');
    return root.querySelector('.welcome-steps').scrollIntoView();
  }
  const firstImport = publicPage || action === 'use-own';
  if (publicPage || action === 'use-own') {
    if (!['workspace','use-own','import-cv','add','demo','restore-copy'].includes(action)) return;
    if (publicPage) visit('app');
    if (!await startWorkspace(action === 'demo' ? 'demo' : 'personal')) return;
    if (action === 'workspace' || waiting || damaged.has(mode)) return;
    if (action === 'demo') return openExample();
    if (action === 'use-own' || action === 'import-cv') {
      ui.view = 'profile';
      ui.cvSection = 'master';
      ui.recommendationSetup = false;
      render();
    }
  }
  if (button.dataset.resume) {
    const draft = selectedJob(button.dataset.resume);
    if (!draft) return;
    openJob(ui, draft.id, resumePanel(draft));
    return renderJob(true);
  }
  if (action === 'original-example' && mode === 'demo') return openExample(true);
  if(button.dataset.goal && ui.comparison?.managed && !ui.comparison.rows) {
    ui.comparison.choose(Number(button.dataset.goal));
    showLiveFilterResults();
    return;
  }
  if (['compare','semantic','managed'].includes(action) && !ui.liveLoading && !ui.comparison && ui.recommendation && !waiting) {
    try {
      let preferences=ui.recommendation;
      if(action==='semantic') {
        const goal=root.querySelector('[data-personal-goal]');
        if(!(goal instanceof HTMLTextAreaElement)||!goal.value.trim()) return toast('Describe the work you want to do.');
        preferences={...preferences,roles:[goal.value.trim()]};
      }
      const history=root.querySelector('[data-use-history]');
      const useHistory=!(history instanceof HTMLInputElement) || history.checked;
      launchComparison(preferences,action==='semantic',action==='managed',useHistory);
    } catch { endComparison(); toast('Could not start the experimental matcher.'); }
    return;
  }
  if (action==='end-comparison') {
    endComparison();
    showLiveFilterResults();
    return focusElement('[data-action=compare]');
  }
  if (ui.comparison?.rows) {
    const c = ui.comparison;
    if (button.dataset.engine) return selectEngine(button.dataset.engine);
    if (action==='timer') {
      if (c.started!=null) return pauseClock();
      c.started = performance.now();
      reviewClock = setInterval(updateClocks,1000);
      button.textContent = 'Pause timer';
      return;
    }
    if (button.dataset.useful) {
      const useful = c[c.active].useful;
      const id = button.dataset.useful;
      if (!useful.delete(id)) {
        const stats=c[c.active];
        if(!useful.size && c.started!=null) stats.first??=stats.elapsed+performance.now()-c.started;
        useful.add(id);
      }
      button.setAttribute('aria-pressed',String(useful.has(id)));
      button.textContent = useful.has(id)?'Marked useful':'Mark useful';
      updateClocks();
      return;
    }
  }
  if (button.dataset.impactLine) {
    const field = textArea('#application-form [name=application]');
    if (!field) return;
    const lines = field.value.split('\n');
    const index = lines.findIndex(line => line.trim() === button.dataset.impactLine);
    if (index < 0 || lines.some((line, i) => i !== index && line.trim() === button.dataset.impactLine)) return toast('This line has changed. Select the revised text in your draft.');
    const start = lines.slice(0, index).reduce((offset, line) => offset + line.length + 1, 0);
    field.setSelectionRange(start, start + lines[index].length);
    return askImpact();
  }
  if (button.dataset.shortlistGroup) {
    ui.shortlistGroup = button.dataset.shortlistGroup;
    ui.liveSelected = '';
    ui.liveDetailOpen = false;
    showLiveFilterResults(true);
    return focusElement('[data-shortlist-group][aria-pressed=true]');
  }
  const forget = button.dataset.forgetCheck;
  if (forget && questionFor(forget) && !waiting) {
    const excluded=(ui.temporaryChecks[forget] ?? state.profile.qualifications?.[forget])==='No';
    delete ui.temporaryChecks[forget];
    if (state.profile.qualifications?.[forget]) {
      delete state.profile.qualifications[forget];
      persist('Shortlist answer removed');
    }
    ui.shortlistGroup = 'Shortlist';
    if(excluded) refreshComparison();
    return render('#recommendation-results');
  }
  if (action === 'tracker-filters') {
    ui.trackerFiltersOpen = !ui.trackerFiltersOpen;
    button.setAttribute('aria-expanded', String(ui.trackerFiltersOpen));
    return;
  }
  if (action === 'make-copy' || action === 'restore-copy') {
    if (mode !== 'personal' || waiting || damaged.has(mode)) return;
    if (ui.masterCvInput !== undefined && ui.masterCvInput !== state.profile.masterCv)
      return toast('Save your pasted CV before copying your workspace.', true);
    return transferDialog(action === 'make-copy');
  }
  if (action === 'erase-local') {
    if (waiting || !await confirmDecision('Delete local Matchmappe data?',
      'Permanently remove both workspaces, CVs, tracker, answers, unsaved edits, listings and recovery copies from this site in this browser. Other sites, devices, downloads and employer records are unaffected.',
      'Delete permanently')) return;
    forgetCode();
    const error = await eraseLocalData();
    if (error) return toast(error, true);
    location.reload();
    return;
  }
  if (action === 'import-cv' || action === 'use-own') {
    const profile = state.profile;
    const replacing = Boolean(ui.masterCvInput || profile.masterCv || profile.cv?.importSource || cvText(cvDocument(profile)));
    return importDialog(profile, replacing, ({ cv, masterCv },file) => {
      if (waiting || damaged.has(mode) || state.profile !== profile) return false;
      state.profile = { ...profile, cv, masterCv, qualifications: {} };
      if (profile.answers) state.profile.answers = profile.answers.map(row => ({ ...row, confirmed: false }));
      if (!persist('CV imported')) {
        state.profile = profile;
        return false;
      }
      rememberOriginal(state.profile,file);
      ui.masterCvInput = undefined;
      Object.assign(ui, { temporaryChecks: {}, recommendation: null, recommendationSetup: true });
      if (firstImport) ui.view = 'preferences';
      render(firstImport ? '#main-content' : '#recommendation-heading');
      if (firstImport) window.scrollTo(0, 0);
      return true;
    });
  }
  if (action === 'setup-recommendations' || action === 'dismiss-recommendation-setup') {
    ui.recommendationSetup = action === 'setup-recommendations';
    if (ui.recommendationSetup) ui.liveDetailOpen = false;
    render(ui.recommendationSetup ? '#recommendation-heading' : '');
    if (ui.recommendationSetup) root.querySelector('#recommendation-heading').scrollIntoView({ block: 'start' });
    return;
  }
  if (action === 'clear-recommendations') {
    Object.assign(ui, { recommendation: null, recommendationSetup: false, liveDetailOpen: false, liveSelected: '',
      liveQuery: '', livePage: 0, liveFilters: {}, includeUnconfirmed: false });
    return render('#live-query');
  }
  if (nextView) {
    if (mode === 'demo' && nextView === 'discover' && !await enterWorkspace('personal')) return;
    Object.assign(ui, { view: nextView, recommendationSetup: false, returnToJobCv: false, searchOrigin: null, matchOrigin: false, letterOrigin: '' });
    if (ui.view === 'discover') ui.liveDetailOpen = false;
    if (ui.view === 'profile') ui.cvSection = 'master';
    if (ui.view === 'jobs') ui.trackerSection = 'jobs';
    ui.mobileDetail = false;
    render();
    window.scrollTo(0, 0);
    focusElement('#main-content', { preventScroll: true });
    if (ui.view === 'discover' && (usesSharedListings() || !Object.values(ui.liveCache).some(currentFeed))) updateLiveFeeds();
    return;
  }
  if (action === 'remove-answer' && !waiting && !damaged.has(mode)) {
    const { key, url } = button.closest('.answer-row').dataset;
    state.profile.answers = state.profile.answers.filter(row => row.key !== key || row.url !== url);
    persist('Answer removed');
    return render('#add-answer input');
  }
  if (nextCvSection) {
    if (nextCvSection === 'match' && !ui.matchingJobId && !ui.comparedPosting) {
      ui.matchingJobId = ui.selected || state.jobs.find(item => item.posting || item.mustHaves)?.id || '';
    }
    if (nextCvSection === 'letter' && !ui.letterJobId) ui.letterJobId = ui.matchingJobId || ui.selected || state.jobs[0]?.id || '';
    if (ui.view !== 'profile') Object.assign(ui, { view: 'profile', returnToJobCv: false,
      letterOrigin: nextCvSection === 'answers' ? ui.selected : '' });
    ui.cvSection = nextCvSection;
    render(`.cv-tabs [data-cv-section="${nextCvSection}"]`);
    window.scrollTo(0, 0);
    return;
  }
  if (addCvEntry || removeCvEntry) { updateCvEntries(button, removeCvEntry); return; }
  if (matchJob) return updateMatchEvidence(matchJob);
  const startTailoring = button.dataset.startTailoring;
  if (tailorJob || saveLive || openSaved || startTailoring) {
    const saved = saveLive || startTailoring ? saveLiveRole(saveLive || startTailoring) : selectedJob(tailorJob || openSaved);
    if (!saved) return;
    ui.searchOrigin = tailorJob ? null : searchPosition(button);
    ui.matchOrigin = Boolean(tailorJob);
    if ((startTailoring || tailorJob) && !saved.application?.trim() && !waiting && !damaged.has(mode)) {
      const plan = tailorCv(cvDocument(state.profile), saved);
      editJob(saved, 'application', plan.draft);
      persist('Job and draft saved');
    }
    openJob(ui, saved.id, tailorJob || startTailoring ? 'application' : resumePanel(saved));
    return renderJob(true);
  }
  if (button.dataset.livePage !== undefined) {
    ui.livePage = Number(button.dataset.livePage);
    ui.liveSelected = '';
    ui.liveDetailOpen = false;
    showLiveFilterResults();
    root.querySelector('.live-results-list').scrollTop = 0;
    return focusElement('[data-live-option]');
  }
  if (liveOption || action === 'back-to-live-list') {
    if (liveOption) ui.liveSelected = liveOption;
    ui.liveDetailOpen = Boolean(liveOption);
    showLiveFilterResults();
    const active = narrowScreen.matches && ui.liveDetailOpen
      ? root.querySelector('.live-detail > h2') : root.querySelector('[data-live-option][aria-current="true"]');
    if (narrowScreen.matches && ui.liveDetailOpen) {
      window.scrollTo(0, 0);
      return focusElement(active, { preventScroll: true });
    }
    return focusElement(active);
  }
  if (action === 'clear-live-filters') {
    Object.assign(ui, { livePage: 0, liveFilters: {}, includeUnconfirmed: false, liveDetailOpen: false });
    return render('#live-query');
  }
  if (button.dataset.setStage) {
    return markStage(button.dataset.setStage, 'Job stage updated', `[data-set-stage="${button.dataset.setStage}"]`);
  }
  if (button.dataset.date) {
    const owner = selectedJob(button.dataset.owner);
    showDialog(views().showJobForm(owner));
    if (button.closest('table')) dialog.querySelector('form').dataset.returnRow = 'true';
    focusElement(dialog.querySelector(`[name="${button.dataset.date}"]`));
    return;
  }
  if (button.dataset.layout) {
    ui.trackerView = button.dataset.layout;
    ui.mobileDetail = false;
    return render(`[data-layout="${ui.trackerView}"]`);
  }
  if (nextTrackerSection || sortJob) {
    if (nextTrackerSection) { ui.trackerSection = nextTrackerSection; ui.directoryOpen = false; }
    if (sortJob) ui.trackerSort = { key: sortJob, ascending: ui.trackerSort.key === sortJob ? !ui.trackerSort.ascending : sortJob !== 'salaryMax' };
    const selector = nextTrackerSection ? `[data-tracker-section="${nextTrackerSection}"]` : `[data-sort-job="${sortJob}"]`;
    return render(selector);
  }
  if (action === 'add-directory' || action === 'cancel-directory') {
    ui.directoryOpen = action === 'add-directory';
    return render(ui.directoryOpen ? '#directory-form [name="name"]' : '[data-action="add-directory"]');
  }
  if (stageFilter) { ui.filter = stageFilter; selectVisibleJob(); render(`[data-stage-filter="${stageFilter}"]`); return; }
  if (job) {
    ui.trackerBackSection = ui.trackerSection;
    if (ui.trackerSection !== 'jobs') { ui.trackerSection = 'jobs'; ui.filter = 'All jobs'; ui.query = ''; }
    Object.assign(ui, { selected: job, panel: resumePanel(selectedJob(job)), mobileDetail: true });
    return renderJob(narrowScreen.matches);
  }
  if (nextPanel === 'apply') {
    const current = selectedJob();
    if (current.application?.trim() && current.claimChecked !== true) {
      if (ui.panel !== 'application') {
        ui.panel = 'application';
        render();
      }
      focusElement('[name=claimChecked]');
      return toast('Review your draft and confirm you can back up every claim.');
    }
    if (!current.application?.trim() && button.closest('.step-actions')) {
      focusElement('[name=application]');
      return toast('Add your CV draft before reviewing it.');
    }
  }
  if (nextPanel) { ui.panel = nextPanel; render(`.tab[data-panel="${nextPanel}"]`); return; }
  if (removeEvidence) {
    removeAchievement(state, removeEvidence);
    persist('Achievement removed');
    render();
  }
  if (action && Object.hasOwn(commands, action)) return commands[action](action);
}

function markStage(stage, message, focus = '.role-title h2') {
  const job = selectedJob();
  Object.assign(job, stageChange(job, stage));
  if (ui.filter !== stage) ui.filter = 'All jobs';
  persist(message);
  render();
  focusElement(focus, { preventScroll: true });
}

function askImpact() {
  const field = textArea('#application-form [name=application]');
  if (!field || waiting) return;
  const draft = field.value;
  const start = field.selectionStart === 0 ? 0 : draft.lastIndexOf('\n', field.selectionStart - 1) + 1;
  const nextLine = draft.indexOf('\n', start);
  const end = nextLine < 0 ? draft.length : nextLine;
  const bullet = draft.slice(start, end).trimEnd();
  if (field.selectionEnd > end || bullet.trim().split(/\s+/).length < 4) {
    field.focus();
    return toast('Place your cursor in one achievement in the CV draft.');
  }
  const question = impactQuestion(bullet);
  if (!question) return toast('This bullet already includes a measurable result.');
  const job = selectedJob();
  showDialog(views().impactDialog(question));
  const answer = dialog.querySelector('[data-impact-answer]');
  const use = dialog.querySelector('[data-impact-use]');
  const preview = dialog.querySelector('[data-impact-preview]');
  if (!(answer instanceof HTMLTextAreaElement) || !(use instanceof HTMLButtonElement)) return;
  dialog.querySelector('[data-impact-original]').textContent = bullet;
  dialog.querySelector('[data-impact-cancel]').addEventListener('click', () => dialog.close(), { once: true });
  let revision = '';
  answer.addEventListener('input', () => {
    revision = draftImpactRevision(bullet, answer.value);
    if (revision) {
      const addition = document.createElement('mark');
      const startOfAnswer = revision.indexOf(' ', bullet.length) + 1;
      addition.textContent = revision.slice(startOfAnswer);
      preview.replaceChildren(revision.slice(0, startOfAnswer), addition);
    } else {
      preview.textContent = 'Add a measured result to preview the revision.';
    }
    use.disabled = !revision;
  });
  use.addEventListener('click', () => {
    dialog.close();
    if (!revision || waiting || !field.isConnected || selectedJob() !== job || field.value !== draft) {
      return toast('The draft changed. Reopen the impact question to try again.');
    }
    writeField(field, draft.slice(0, start) + revision + draft.slice(end));
    field.setSelectionRange(start, start + revision.length);
    if (field.form.querySelector('.draft-suggestions')) render('.draft-editor h3');
  });
  answer.focus();
}

const commands = {
  'ask-impact': askImpact,
  'edit-lines'(action) {
    const draft = textArea('#application-form [name=application]');
    const job = selectedJob();
    if (!draft?.value.trim() || waiting || !job || damaged.has(mode)) return;
    const plan = tailorCv(cvDocument(state.profile), job);
    const matches = new Map(plan.evidence.map(line => [line.text, line.skills]));
    editAchievements(dialog, draft, matches, (before, after) => {
      if (waiting || damaged.has(mode) || !draft.isConnected || selectedJob() !== job || draft.value !== before) {
        return toast('This draft changed. Reopen the editor to review it.');
      }
      writeField(draft, after);
      render('.draft-editor h3');
    }, action === 'optimise', {master:cvDocument(state.profile),job});
  },
  optimise: () => commands['edit-lines']('optimise'),
  'rewrite-cv'() {
    const job=selectedJob();
    if (!job || waiting || damaged.has(mode)) return;
    const master=cvDocument(state.profile);
    const plan=tailorCv(master,job);
    const before=job.application;
    const source=before?.trim()?before:plan.draft;
    rewriteDialog(master,{...job,application:source},after=>{
      if (waiting || damaged.has(mode) || selectedJob()!==job || job.application!==before ||
          cvText(master)!==cvText(cvDocument(state.profile))) return toast('Draft changed. Open it again.');
      editJob(job,'application',after);
      persist('CV draft updated');
      render('.draft-editor h3');
    },plan.evidence);
  },
  'toggle-length'() {
    const job=selectedJob();
    if (!job || waiting || damaged.has(mode)) return;
    const plan=tailorCv(cvDocument(state.profile),job);
    if (!plan.omitted.length || ![plan.draft,plan.focused].includes(job.application)) return;
    editJob(job,'application',job.application===plan.draft ? plan.focused : plan.draft);
    persist('CV draft updated');
    render('.draft-editor h3');
  },
  'tailor-copy'() {
    const job = selectedJob();
    if (job.application?.trim() || waiting) return;
    editJob(job, 'application', tailorCv(cvDocument(state.profile), job).draft);
    persist('Tailored draft saved');
    render('.draft-editor h3');
  },
  'paste-cv'() {
    const field = textArea('#master-cv-text');
    field.closest('details').open = true;
    field.focus();
    field.scrollIntoView({ block: 'center' });
  },
  filters() {
    const button = root.querySelector('[data-action=filters]');
    ui.filtersOpen = !ui.filtersOpen;
    button.setAttribute('aria-expanded', String(ui.filtersOpen));
    if (ui.filtersOpen && narrowScreen.matches) focusElement('#live-filter-form [name=sort]');
    if (!ui.filtersOpen) {
      focusElement(button, { preventScroll: true });
      button.scrollIntoView({ block: 'nearest' });
    }
  },
  'download-original'() {
    const raw = originalData();
    if (typeof raw === 'string') download(raw, 'application/json', 'matchmappe-' + mode + '-original.json');
  },
  'continue-recovery'() {
    const error = continueRecovery();
    if (error) root.querySelector('#recovery-error').textContent = error;
    else render();
  },
  'refresh-live': updateLiveFeeds,
  'save-search': saveSearch,
  'print-cv': () => printCv(),
  'print-draft': () => printCv({ contacts: [], sections: [], pasted: selectedJob().application }),
  'copy-brief': exportBrief,
  'download-brief': exportBrief,
  add: () => showDialog(views().showJobForm()),
  edit: () => showDialog(views().showJobForm(selectedJob())),
  'review-practice-brief': () => showDialog(views().reviewPracticeBrief(selectedJob())),
  'cancel': () => dialog.close(),
  'export'() {
    download(jobsCsv(state.jobs), 'text/csv', mode === 'demo' ? 'matchmappe-demo.csv' : 'matchmappe-vacancies.csv');
    toast('CSV exported');
  },
  'mark-applied': () => markStage('Applied', 'Marked as applied'),
  'mark-interview': () => markStage('Interview', 'Interview marked as scheduled'),
  'add-proof'() {
    const form = root.querySelector('#application-form');
    const input = form.querySelector('[data-new-proof]');
    const proof = form.querySelector('select[name=proof]');
    if (!(input instanceof HTMLTextAreaElement && proof instanceof HTMLSelectElement)) return;
    const text = input.value.trim();
    if (!text) { input.focus(); return toast('Enter an achievement first.'); }
    const achievement = { id: recordId(), text };
    state.profile.achievements.push(achievement);
    proof.add(new Option(text, achievement.id), proof.options[proof.options.length - 1]);
    writeField(proof, achievement.id);
    input.value = '';
    input.closest('details').open = false;
    persist('Achievement saved to your profile');
  },
  personal: showWorkspace,
  demo: showWorkspace,
  'back-to-list'() {
    Object.assign(ui, { mobileDetail: false, trackerSection: ui.trackerBackSection, trackerBackSection: 'jobs' });
    render(`[data-job="${CSS.escape(ui.selected ?? '')}"]`);
  },
  'back-to-results': backToSearch,
  'back-to-match'() {
    Object.assign(ui, { view: 'profile', cvSection: 'match', matchOrigin: false });
    render('.cv-tabs [data-cv-section="match"]');
  },
  'save-match-job'() {
    if (!ui.comparedPosting) return;
    showDialog(views().showJobForm({ ...ui.comparedPosting, location: state.profile.location || '' }, true));
  },
  'open-master-cv'() {
    Object.assign(ui, { view: 'profile', cvSection: 'master', returnToJobCv: true });
    render('#master-cv-form textarea');
  },
  'back-to-job-cv': showJobCv,
  'use-master-cv'(action) {
    const field = textArea(action === 'use-master-cv' ? '#application-form textarea[name="application"]' : '#submitted-form textarea');
    const form = field?.form;
    const data = form ? new FormData(form) : null;
    const selection = form?.querySelector('[name="cvItem"]') ? {
      entries: new Set(data.getAll('cvItem')), lines: new Set(data.getAll('cvLine')),
      edits: new Map([...form.querySelectorAll('textarea[data-draft-line]')].flatMap(el =>
        el instanceof HTMLTextAreaElement ? [[el.dataset.draftLine, el.value.trim()]] : [])),
    } : undefined;
    const content = action === 'use-master-cv' ? cvText(cvDocument(state.profile, selection)) : selectedJob()?.application;
    if (action === 'use-master-cv' && !content.trim()) return toast('Select at least one entry to start the draft.');
    if (field && !field.value.trim() && content?.trim()) {
      writeField(field, content);
      if (action === 'use-master-cv') render('.draft-editor h3');
    }
  },
  'record-cv-draft': action => commands['use-master-cv'](action),
  'draft'() {
    const form = root.querySelector('#application-form');
    const selected = form.querySelector('select');
    const proof = state.profile.achievements.find(item => item.id === selected.value);
    if (!proof) return toast('Choose an achievement to insert.');
    const field = textArea('#application-form textarea[name=application]');
    const match = achievementMatch(field.value, proof.text);
    if (match) {
      field.focus();
      field.setSelectionRange(match.index, match.index + match[0].length);
      return toast('Already in your draft. The text is selected so you can move it.');
    }
    writeField(field, [field.value.trim(), proof.text].filter(Boolean).join('\n\n'));
  },
  'copy'() {
    const field = textArea('#application-form textarea[name=application]');
    const draft = field?.value ?? selectedJob()?.application ?? '';
    if (!draft.trim()) { field?.focus(); return toast('Write a CV bullet first.'); }
    return copyText(draft, 'Draft', () => {
      if (!field) { ui.panel = 'application'; render(); }
      return textArea('#application-form textarea[name=application]');
    });
  },
  'open-cover-letter'() {
    Object.assign(ui, { view: 'profile', cvSection: 'letter', letterJobId: ui.selected, letterOrigin: ui.selected });
    window.scrollTo(0, 0);
    render('#letter-job');
  },
  'back-from-cover-letter'() {
    Object.assign(ui, { view: 'jobs', panel: 'apply', selected: ui.letterOrigin, letterOrigin: '' });
    render('.tab[data-panel="apply"]');
  },
  async 'draft-cover'(action) {
    const field = textArea('#cover-letter-form textarea');
    if (action === 'copy-letter') {
      if (!field.value.trim()) { field.focus(); return toast('Write a letter first.'); }
      return copyText(field.value, 'Letter', () => field);
    }
    const job = selectedJob(ui.letterJobId);
    const example = textArea('[name=letterProof]')?.value;
    const reason = textArea('[name=letterWhy]')?.value;
    const letter = coverLetter({ ...job, letterWhy: reason, letterProof: example }, state.profile.cv?.name);
    if (!letter) {
      textArea('[name=letterProof]')?.focus();
      return toast('Add an example from your experience first.');
    }
    if (job.coverLetter?.trim() && field.value !== letter &&
        !await confirmDecision('Replace your saved letter?', 'This will replace your edits with a new draft based on these notes.', 'Replace letter')) return;
    if (!field.isConnected || selectedJob(ui.letterJobId) !== job) return;
    writeField(field, letter);
  },
  'copy-letter': action => commands['draft-cover'](action),
};

let cacheRead = 0;
export let publicPage = false;
let initialized = false;
const standalone = !document.querySelector('script[src="/app.mjs"]');

function visit(route) {
  history.pushState({ route }, '', standalone ? '#' + route : '/' + route);
}

function showPublic() {
  if (initialized && !publicPage) leave();
  publicPage = true;
  endComparison();
  forgetCode();
  root.innerHTML = createViews({ view: 'welcome' }, undefined, 'personal', false, false).render();
  window.scrollTo(0, 0);
}

async function startWorkspace(target) {
  const reset = !initialized || mode !== target;
  if (!reset && !publicPage) return true;
  if (!await switchWorkspace(target, refreshWorkspace)) return false;
  publicPage = false;
  initialized = true;
  if (reset) {
    Object.assign(ui, workspaceSelection(state));
    ui.exampleFromHome = target === 'demo';
    ui.view = damaged.has(mode) ? 'profile' : state.jobs.length ? 'jobs' :
      state.profile.masterCv || state.profile.cv?.importSource ? 'discover' : 'profile';
    ui.recommendationSetup = ui.view === 'discover';
  }
  await refreshWorkspace();
  window.scrollTo(0, 0);
  return true;
}

export function routePage() {
  if (location.hash === '#main-content' && (initialized || publicPage)) return;
  if (initialized && !publicPage && document.querySelector('dialog[open]')) return visit('app');
  const route = standalone ? location.hash.slice(1) : location.pathname.split('/')[1];
  if (route === 'about' || (!route && !document.querySelector('#synthetic-source') &&
      (initialized && history.state?.route === 'welcome' || !hasWorkspace()))) {
    if (!route) history.replaceState({ route: 'welcome' }, '');
    if (!publicPage && initialized && !flushChanges()) return visit('app');
    return showPublic();
  }
  return startWorkspace('personal');
}

function openExample(original = false) {
  const sample = examples.jobs.find(job => job.id === 'linden');
  let saved = state.jobs.find(job => job.id === sample.id);
  if (!saved || original && saved.application !== sample.application) {
    saved = state.jobs.find(job => job.id.startsWith('linden-') && job.application === sample.application);
    if (!saved) {
      saved = { ...sample, id: 'linden-' + recordId() };
      state.jobs.unshift(saved);
      if (!persist()) return render();
    }
  }
  openJob(ui, saved.id, 'application');
  return renderJob(true);
}

export async function refreshWorkspace(feedsOnly = false) {
  if (feedsOnly && ui.liveLoading) return;
  if (ui.comparison) {
    endComparison();
    if (ui.view==='discover') render();
  }
  if (!ui.liveLoading) {
    const ticket = ++cacheRead;
    const entries = await loadFeeds();
    if (ticket !== cacheRead || ui.liveLoading) return;
    ui.liveCache = entries;
  }
  if (feedsOnly && (!waiting || ui.view !== 'discover')) return;
  selectVisibleJob();
  render();
}

async function showWorkspace(action) {
  if (action === 'personal' && ui.exampleFromHome) {
    if (!flushChanges()) return;
    visit('about');
    return showPublic();
  }
  if (!await enterWorkspace(action)) return;
  ui.view = 'jobs';
  render('#main-content');
  window.scrollTo(0, 0);
}

async function enterWorkspace(workspace, expected = undefined) {
  if (ui.masterCvInput !== undefined && ui.masterCvInput.trim() !== state.profile.masterCv &&
    !await confirmDecision('Discard the pasted CV?', 'Your unsaved pasted text will be lost when you switch workspaces.', 'Discard and switch')) return false;
  forgetCode();
  if (!await switchWorkspace(workspace, refreshWorkspace,
    () => confirmDecision('Discard unsaved edits?', 'Saving is paused. Switching workspaces will discard your unsaved edits.', 'Discard and switch'), expected)) return false;
  endComparison();
  Object.assign(ui, workspaceSelection(state));
  return true;
}

export function submit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  if (waiting) return;
  const data = new FormData(form);
  const value = name => String(data.get(name) ?? '').trim();
  switch (form.getAttribute('id')) {
    case 'qualification-form': {
      const key = value('key');
      const answer = event.submitter?.value;
      if (!questionFor(key) || !['Yes','No','Skip'].includes(answer)) return;
      if (answer !== 'Skip' && data.has('remember') && !damaged.has(mode)) {
        delete ui.temporaryChecks[key];
        state.profile.qualifications = { ...state.profile.qualifications, [key]: answer };
        persist('Shortlist answer remembered');
      } else {
        ui.temporaryChecks[key] = answer;
      }
      if (answer === 'No') {
        ui.liveDetailOpen = false;
        refreshComparison();
        toast(isPreference(key)?'Moved matching jobs to Set aside':'Moved matching jobs to Conflicts');
      }
      showLiveFilterResults();
      focusElement('[data-shortlist-group][aria-pressed=true]');
      return;
    }
    case 'recommendation-form': {
      endComparison();
      const employment = value('employment');
      const roles = [...new Set(value('roles').split(',').map(role => role.trim()).filter(Boolean))];
      if (roles.length > 6) return toast('Choose up to six target roles.');
      if (!roles.length || !employmentOptions.includes(employment)) return toast('Enter a target role and choose an employment type.');
      Object.assign(ui, { shortlistGroup: 'Shortlist', recommendation: { roles, location: value('location'), employment },
        recommendationSetup: false, view: 'discover', liveDetailOpen: false, liveSelected: '', searchOrigin: null });
      render('#recommendation-results');
      window.scrollTo(0, 0);
      if (usesSharedListings() || !Object.values(ui.liveCache).some(currentFeed)) void updateLiveFeeds();
      return;
    }
    case 'add-answer': {
      if (damaged.has(mode)) return;
      const key = value('key'), url = posting(value('url'))?.url ?? '';
      const row = { key, url, value: '', confirmed: false };
      const spec = scopedAnswers.find(s => s.key === key);
      if (!spec || !validAnswer(row)) return toast('Use the matching employer’s Greenhouse job link.');
      const rows = state.profile.answers ??= [];
      if (rows.some(r => r.key === key && (posting(r.url)?.url === url ||
        (spec.scope === 'employer' && posting(r.url).employer === posting(url).employer)))) return toast('This question is already in your library.');
      rows.unshift(row);
      persist();
      return render('.answer-row[data-key="' + key + '"] [data-answer]');
    }
    case 'search-form':
      Object.assign(ui, { searchRole: value('role'), searchCity: value('city'), openSearchSites: true });
      render('.source-list a');
      break;
    case 'job-form': saveJob(form); break;
    case 'directory-form': {
      const name = value('name');
      if (!name) return toast('Enter a name.');
      const key = ui.trackerSection;
      const error = saveContact(state, key, { name, company: value('company'), email: value('email'), url: value('url'), notes: value('notes') });
      if (error) return toast(error);
      ui.directoryOpen = false;
      persist('Saved in your tracker');
      render('.directory-panel button');
      break;
    }
    case 'match-form':
      if (!value('role') || !value('company') || !value('posting')) return toast('Enter a job title, company, and description.');
      ui.comparedPosting = { role: value('role'), company: value('company'), posting: value('posting') };
      updateMatchEvidence('');
      break;
    case 'master-cv-form':
      if (state.profile.masterCv !== value('masterCv')) {
        ui.temporaryChecks = {};
        delete state.profile.qualifications;
      }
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
      state.profile.achievements.push({ id: recordId(), text: value('text') });
      persist('Achievement saved');
      render();
      root.querySelector('.cv-achievements').setAttribute('open', '');
      focusElement('#evidence-form textarea');
      break;
  }
}

function selectVisibleJob() {
  const jobs = visibleJobs(ui, state);
  if (!jobs.some(job => job.id === ui.selected)) { ui.selected = jobs[0]?.id; ui.panel = 'overview'; }
}

function updateList() {
  selectVisibleJob();
  root.querySelector('#job-list').innerHTML = ui.trackerView === 'table' ? views().trackerTable() : views().listItems();
  const detail = root.querySelector('#role-detail');
  if (detail) detail.innerHTML = views().detailView();
  checkQuestions();
}

export function input(event) {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
  const entry = field.closest('.answer-row');
  if (entry instanceof HTMLElement) {
    if (waiting || damaged.has(mode)) return;
    const control = entry.querySelector('[data-answer]');
    const confirm = entry.querySelector('[data-confirm-answer]');
    if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement) || !(confirm instanceof HTMLInputElement)) return;
    const { key, url } = entry.dataset;
    const value = control.value.trim();
    if (field !== confirm) entry.querySelector('[data-prefill]')?.remove();
    confirm.disabled = !value || !control.validity.valid;
    if (field !== confirm || confirm.disabled) confirm.checked = false;
    const rows = state.profile.answers ??= [];
    const index = rows.findIndex(r => r.key === key && r.url === url);
    const row = {key, url, value, confirmed: confirm.checked};
    if (index >= 0) rows[index] = row;
    else rows.push(row);
    scheduleSave();
    return;
  }
  if (field.id === 'job-search') { ui.query = field.value; return updateList(); }
  if (field.id === 'live-query') { ui.liveQuery = field.value; ui.liveDetailOpen = false; return showLiveFilterResults(true); }
  const checked = field instanceof HTMLInputElement && field.checked;
  if (field.dataset.cvProfile || field.dataset.cvField || field.dataset.cvStyle) {
    const value = field.type === 'checkbox' ? checked : field.value;
    const content = state.profile.cv ??= {};
    if (field.dataset.cvProfile) content[field.dataset.cvProfile] = value;
    if (field.dataset.cvField) {
      const editorSection = field.closest('[data-editor-section]').getAttribute('data-editor-section');
      const cvEntry = field.closest('[data-cv-entry]').getAttribute('data-cv-entry');
      const entry = content[editorSection].find(item => item.id === cvEntry);
      if (entry) entry[field.dataset.cvField] = value;
      if (field.dataset.cvField === 'organisation') refreshEmployers(field.closest('[data-editor-section]'));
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
    for (const line of field.closest('.cv-choice').querySelectorAll('[name="cvLine"]')) {
      if (!(line instanceof HTMLInputElement)) continue;
      line.disabled = !checked;
      line.closest('.cv-choice-line').querySelector('textarea').disabled = !checked || !line.checked;
    }
    return;
  }
  if (field.name === 'cvLine') {
    field.closest('.cv-choice-line').querySelector('textarea').disabled = !checked;
    return;
  }
  const letter = ['cover-notes', 'cover-letter-form'].includes(field.form?.id);
  if (field.name === 'letterWhy') field.form.querySelector('[data-source-note]')?.remove();
  if (field.name === 'letterProof') field.form.querySelector('[data-prefill]')?.remove();
  const autoSaveForms = ['application-form', 'submitted-form', 'interview-form'];
  const decisionNote = field.form?.id === 'decision-form' && field.name === 'note';
  if ((!autoSaveForms.includes(field.form?.id) && !decisionNote && !letter) || !field.name) return;
  const job = selectedJob(letter ? ui.letterJobId : ui.selected);
  if (!job) return;
  if (letter) {
    const draft = textArea('#cover-letter-form textarea');
    const status = root.querySelector('[data-letter-status]');
    const button = root.querySelector('[data-action=draft-cover]');
    if (field.name === 'coverLetter') {
      status.textContent = 'Your edits save in this browser.';
      button.textContent = field.value.trim() ? 'Redraft from notes' : 'Draft from notes';
    } else if (draft && job.coverLetter === undefined) {
      draft.value = coverLetter({ ...job, letterWhy: textArea('[name=letterWhy]').value,
        letterProof: textArea('[name=letterProof]').value }, state.profile.cv?.name);
      status.textContent = draft.value ? 'Suggested draft · Review before saving or copying.' : 'Add an example to start a draft.';
    } else {
      status.textContent = 'Notes changed. Redraft to include them or keep editing your letter.';
    }
  }
  const resetPractice = editJob(job, field.name, field.type === 'checkbox' ? checked : field.value);
  if (field.name === 'application' || field.name === 'claimChecked') {
    root.querySelector('#claim-status').textContent = claimStatus(job);
  }
  if (field.name === 'application') {
    field.form.querySelector('.draft-change')?.remove();
    field.form.querySelector('[data-shorten]')?.remove();
    const draft = field.value.trim();
    field.form.querySelector('.draft-tools')?.toggleAttribute('hidden', !draft);
    root.querySelector('#draft-coverage').innerHTML = keywordCoverage(job, draft || cvText(cvDocument(state.profile)), Boolean(draft));
    const suggestions = field.form.querySelector('.draft-suggestions');
    if (suggestions instanceof HTMLElement) {
      const lines = new Set(field.value.split('\n').map(line => line.trim()));
      for (const option of suggestions.querySelectorAll('button')) {
        option.hidden = !lines.has(option.dataset.impactLine);
      }
      suggestions.hidden = !suggestions.querySelector('button:not([hidden])');
    }
    const claim = field.form.elements.namedItem('claimChecked');
    if (claim instanceof HTMLInputElement) claim.checked = false;
    field.form.querySelector('.start-cv')?.toggleAttribute('hidden', Boolean(field.value.trim()));
  }
  if (field.name === 'submitted') field.form.querySelector('[data-action="record-cv-draft"]')?.toggleAttribute('hidden', Boolean(field.value.trim()));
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
  if (resetPractice) {
    const rehearsal = root.querySelector('[name="rehearsal"]');
    if (rehearsal instanceof HTMLSelectElement) rehearsal.value = job.rehearsal;
  }
  scheduleSave();
}

export function change(event) {
  const field = event.target;
  if (!(field instanceof HTMLSelectElement || field instanceof HTMLInputElement)) return;
  if (field.id === 'mobile-sort') {
    const [key, order] = field.value.split(':');
    ui.trackerSort = { key, ascending: order === 'true' };
    updateList();
    return focusElement('#mobile-sort', { preventScroll: true });
  }
  if (field.id === 'letter-job') {
    ui.letterJobId = field.value;
    render('#letter-job');
  }
  if (field.form?.id === 'live-filter-form' && field.id !== 'live-query') {
    ui.liveFilters = readLiveFilters(field.form);
    ui.includeUnconfirmed = field.form.querySelector('#live-unconfirmed:checked') !== null;
    ui.liveDetailOpen = false;
    showLiveFilterResults(true);
  }
  if (field.id === 'saved-search') {
    const saved = state.savedSearches?.find(search => search.id === field.value);
    if (!saved) return;
    Object.assign(ui, { livePage: 0, liveQuery: saved.query, liveFilters: saved.filters, includeUnconfirmed: saved.includeUnconfirmed, liveDetailOpen: false });
    render('#saved-search');
    if (document.activeElement instanceof HTMLSelectElement) document.activeElement.value = saved.id;
  }
  if (field.id === 'job-stage') markStage(field.value, 'Job stage updated', '#job-stage');
}
