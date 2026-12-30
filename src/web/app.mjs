import { defaultProfile, draftFromEvidence, findDuplicate, jobsCsv, payCheck, salaryBases, salaryLabel, salaryTypes, screeningChecks, searchSources, sourceUrl, stages } from '../domain/fieldbook.mjs';
import { examples } from './demo.mjs';
import { languageLabels, liveCandidates } from '../domain/listings.mjs';
import { feeds, refreshLiveFeeds } from './live.mjs';

const root = document.querySelector('#app');
const dialog = document.querySelector('#job-dialog');
const notice = document.querySelector('#notice');
const storage = 'jobsearch-fieldbook.v1';
const icons = {
  book: '▤', jobs: '▦', profile: '◉', export: '⇩', plus: '+', arrow: '↗', search: '⌕', check: '✓', close: '×', pin: '◈',
};

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(`${storage}.${key}`)) ?? fallback; }
  catch { return fallback; }
}

let mode = read('mode', 'demo') === 'personal' ? 'personal' : 'demo';
let state = loadWorkspace();
let selected = state.jobs[0]?.id;
let view = 'jobs';
let panel = 'overview';
let filter = 'All roles';
let query = '';
let searchRole = '';
let searchCity = '';
let noticeTimer;
let liveCache = read('live-feeds', {});
let liveLoading = false;
let liveQuery = '';
let includeUnconfirmed = false;
const freshnessMs = 60 * 60 * 1000;

function loadWorkspace() {
  const fallback = mode === 'demo' ? structuredClone(examples) : { profile: { ...defaultProfile, floor: 0 }, jobs: [] };
  const data = read(mode, fallback);
  return Array.isArray(data.jobs) && Array.isArray(data.profile?.achievements) ? data : fallback;
}

function toast(message) {
  notice.textContent = message;
  notice.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('visible'), 3200);
}

function persist(message) {
  try {
    localStorage.setItem(`${storage}.${mode}`, JSON.stringify(state));
    localStorage.setItem(`${storage}.mode`, JSON.stringify(mode));
    if (message) toast(message);
  } catch { toast('Browser storage is unavailable. Export your vacancies to keep a copy.'); }
}

const escape = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const icon = name => `<span class="icon" aria-hidden="true">${icons[name]}</span>`;
const option = (value, current) => `<option${value === current ? ' selected' : ''}>${escape(value)}</option>`;
const options = (values, current) => values.map(value => option(value, current)).join('');
const pill = (text, tone = 'neutral') => `<span class="pill ${tone}">${escape(text)}</span>`;
const prettify = value => escape(value || 'Not recorded');

function visibleJobs() {
  const term = query.trim().toLowerCase();
  return state.jobs.filter(job => (filter === 'All roles' || job.stage === filter)
    && (!term || `${job.role} ${job.company} ${job.location}`.toLowerCase().includes(term)));
}

function navButton(id, label) {
  return `<button class="nav-button ${view === id ? 'current' : ''}" data-view="${id}"${view === id ? ' aria-current="page"' : ''}>${label}</button>`;
}

function render() {
  root.innerHTML = `
    <div class="layout">
      <header class="masthead"><div class="masthead-inner">
        <button class="brand" data-view="jobs" aria-label="Job Search Fieldbook home"><span class="brand-mark" aria-hidden="true"></span><span>Fieldbook</span></button>
        <nav aria-label="Workspace" class="navigation">
          ${navButton('discover', 'Find jobs')}
          ${navButton('jobs', 'Vacancies')}
          ${navButton('profile', 'My profile')}
        </nav>
        <button class="nav-button export-button" data-action="export" ${state.jobs.length ? '' : 'disabled'}>${icon('export')}Export CSV</button>
      </div></header>
      <main class="main" id="main-content">
        ${mode === 'demo' ? '<div class="workspace-note"><span>Sample vacancies</span><button class="button text-button" data-action="personal">Start my fieldbook <span aria-hidden="true">→</span></button></div>' : ''}
        ${view === 'jobs' ? jobsView() : view === 'discover' ? discoveryView() : profileView()}
        ${mode === 'personal' ? '<footer class="workspace-footer">Saved in this browser</footer>' : ''}
      </main>
    </div>`;
}

function discoveryView() {
  const role = searchRole || state.profile.roles.split(',')[0].trim() || 'Business Intelligence Engineer';
  const city = searchCity || state.profile.location || 'Berlin';
  return `<header class="page-heading"><div><h1>Find jobs</h1><p>Berlin · Full-time · English</p></div><button class="button secondary" data-action="add">${icon('plus')} Add vacancy</button></header>
    <section class="profile-panel live-panel" aria-labelledby="live-heading">
      <div class="section-line"><div><h2 id="live-heading">Live employer listings</h2><p class="muted">Greenhouse, SmartRecruiters, and Personio</p></div><button class="button primary" data-action="refresh-live" ${liveLoading ? 'disabled' : ''}>${liveLoading ? 'Checking feeds…' : 'Refresh jobs'}</button></div>
      <div class="live-filters"><label class="field">Filter live roles<input id="live-query" type="search" value="${escape(liveQuery)}" placeholder="Job title or company"></label><label class="live-option"><input id="live-unconfirmed" type="checkbox" ${includeUnconfirmed ? 'checked' : ''}> Include English ads with working language unstated</label></div>
      <div id="live-status" role="status" aria-live="polite">${liveStatus()}</div>
      <div id="live-list">${liveList()}</div>
      <details class="feed-checks"><summary>Employer feed status</summary>${feeds.map(feed => { const update = liveCache[feed.key]; return `<div><span>${escape(feed.company)} · ${escape(feed.ats)}</span><strong>${update?.error ? 'Unavailable' : update?.partial ? 'Partially checked' : update?.checkedAt ? 'Checked' : 'Not checked'}</strong></div>`; }).join('')}</details>
    </section>
    <div class="discovery-layout">
      <section class="profile-panel"><h2>Search</h2><form id="search-form" class="two">
        <label class="field">Job title<input name="role" value="${escape(role)}" required></label>
        <label class="field">City<input name="city" value="${escape(city)}" required></label>
        <button type="submit" class="button primary">Update searches</button>
      </form>
      <div class="source-list">${searchSources(role, city).map(item => `<a href="${escape(item.url)}" target="_blank" rel="noopener noreferrer"><span><strong>${escape(item.name)}</strong><small>${escape(item.detail)}</small></span>${icon('arrow')}</a>`).join('')}</div></section>
      <section class="profile-panel"><h2>Save a posting</h2><form id="capture-form">
        <label class="field">Original posting URL<input name="url" type="url" placeholder="https://…" required></label>
        <label class="field">Job description<textarea name="posting" rows="8" placeholder="Paste the description or requirements."></textarea></label>
        <button type="submit" class="button primary">Review and save</button>
      </form></section>
    </div>`;
}

function currentFeed(entry) {
  return entry?.checkedAt && !entry.error && Date.now() - Date.parse(entry.checkedAt) < freshnessMs;
}

function liveRows() {
  return Object.values(liveCache).filter(currentFeed).flatMap(entry => entry.jobs)
    .sort((a, b) => String(b.published).localeCompare(String(a.published)) || a.role.localeCompare(b.role));
}

function liveStatus() {
  const entries = Object.values(liveCache);
  const checked = entries.filter(currentFeed).length;
  const unavailable = entries.filter(entry => entry.error).length;
  const partial = entries.filter(entry => entry.partial && currentFeed(entry)).length;
  if (liveLoading) return '<p class="muted">Fetching employer listings…</p>';
  if (!entries.length) return '<p class="muted">Refresh to check the employer feeds.</p>';
  const count = liveCandidates(liveRows(), includeUnconfirmed, liveQuery).length;
  return `<p class="muted">${count} ${count === 1 ? 'role' : 'roles'} · ${checked}/${feeds.length} feeds checked in the last hour${partial ? ` · ${partial} partial` : ''}${unavailable ? ` · ${unavailable} unavailable` : ''}</p>`;
}

function liveList() {
  const roles = liveCandidates(liveRows(), includeUnconfirmed, liveQuery);
  const saved = mode === 'personal' ? state.jobs : (read('personal', { jobs: [] }).jobs ?? []);
  return roles.map(job => {
    const alreadySaved = findDuplicate(saved, job);
    return `<article class="live-row"><div><h3>${escape(job.role)}</h3><p>${escape(job.company)} · ${escape(job.ats)} · Berlin</p><p>${escape(languageLabels[job.languageEvidence])}${job.salaryMax ? ` · ${escape(salaryLabel(job))}` : ''}</p></div>
      <div class="live-actions"><a class="button secondary" href="${escape(job.url)}" target="_blank" rel="noopener noreferrer">Posting ${icon('arrow')}</a><button class="button ${alreadySaved ? 'secondary' : 'primary'}" data-save-live="${escape(job.feedId)}" ${alreadySaved ? 'disabled' : ''}>${alreadySaved ? 'Saved' : 'Save role'}</button></div></article>`;
  }).join('');
}

async function updateLiveFeeds() {
  if (liveLoading) return;
  liveLoading = true;
  render();
  const results = await refreshLiveFeeds();
  liveCache = Object.fromEntries(results.map(result => [result.key, result]));
  try { localStorage.setItem(`${storage}.live-feeds`, JSON.stringify(liveCache)); }
  catch { toast('Live results could not be cached in this browser.'); }
  liveLoading = false;
  if (view === 'discover') render();
}

function showLiveFilterResults() {
  root.querySelector('#live-list').innerHTML = liveList();
  root.querySelector('#live-status').innerHTML = liveStatus();
}

function saveLiveRole(feedId) {
  const job = liveRows().find(role => role.feedId === feedId);
  if (!job) return toast('Refresh to verify this posting again.');
  if (mode === 'demo') { mode = 'personal'; state = loadWorkspace(); }
  const existing = findDuplicate(state.jobs, job);
  if (existing) { toast('This role is already saved.'); return; }
  const saved = { ...job, id: crypto.randomUUID(), stage: 'Saved' };
  state.jobs = [saved, ...state.jobs];
  selected = saved.id;
  filter = 'All roles';
  query = '';
  panel = 'overview';
  persist('Role saved to your job tracker');
  render();
}

function jobsView() {
  const searchFocus = [state.profile.roles, state.profile.location].filter(Boolean).join(' · ');
  return `
    <header class="page-heading">
      <div><h1>Job tracker</h1>${searchFocus ? `<p>${escape(searchFocus)}</p>` : ''}</div>
      <button class="button primary" data-action="add">${icon('plus')} Add vacancy</button>
    </header>
    <nav class="pipeline" aria-label="Filter by application stage">${['All roles', ...stages].map(stage => `<button data-stage-filter="${stage}" class="pipeline-stage ${filter === stage ? 'selected' : ''}" aria-pressed="${filter === stage}"><span>${stage}</span><strong>${stage === 'All roles' ? state.jobs.length : state.jobs.filter(job => job.stage === stage).length}</strong></button>`).join('')}</nav>
    <div class="workbench">
      <section class="list-panel" aria-labelledby="shortlist-heading">
        <header class="list-header"><h2 id="shortlist-heading">Saved roles</h2>
          <label class="search"><input id="job-search" type="search" placeholder="Find a saved role" aria-label="Search vacancies" value="${escape(query)}"></label>
        </header>
        <div id="job-list">${listItems()}</div>
      </section>
      <section id="job-detail" class="detail-panel" aria-label="Vacancy details">${detailView()}</section>
    </div>`;
}

function listItems() {
  const jobs = visibleJobs();
  if (!jobs.length) return `<p class="empty-list">${state.jobs.length ? 'No vacancies match these filters.' : 'Add a vacancy to start your shortlist.'}</p>`;
  return jobs.map(job => {
    const pay = payCheck(job, state.profile);
    return `<button class="job-card ${job.id === selected ? 'selected' : ''}" data-job="${escape(job.id)}" aria-pressed="${job.id === selected}">
      <span class="job-card-content"><span>${escape(job.company)} · ${escape(job.location)}</span><strong>${escape(job.role)}</strong>
        <span class="card-tags">${pill(job.stage)}${pill(pay.text, pay.tone)}</span></span>
    </button>`;
  }).join('');
}

function detailView() {
  const job = state.jobs.find(item => item.id === selected && visibleJobs().includes(item));
  if (!job) return `<div class="detail-empty"><span class="empty-mark">${icon('book')}</span><h2>${state.jobs.length ? 'Choose a vacancy' : 'Your first vacancy'}</h2><p>${state.jobs.length ? 'Select a role to review pay, fit, and next steps.' : 'Save a role you’re considering. Keep the posting, pay details, and application together.'}</p>${state.jobs.length ? '' : '<button class="button primary" data-action="add">Add a vacancy</button>'}</div>`;
  const tabs = [['overview', 'Overview'], ['application', 'Application'], ['interview', 'Interview prep']];
  const source = sourceUrl(job.url);
  return `
    <header class="role-header"><div class="role-top"><span class="company-name">${escape(job.company)}</span><div class="role-actions">${source ? `<a class="button secondary" href="${escape(source)}" target="_blank" rel="noopener noreferrer">Original posting ${icon('arrow')}</a>` : ''}<button class="button secondary" data-action="edit">Edit vacancy</button></div></div>
      <div class="role-title"><h2>${escape(job.role)}</h2>${pill(job.stage, job.stage === 'Interview' ? 'lilac' : 'green')}</div>
      <p class="role-meta">${escape(job.location)}${job.arrangement && job.arrangement !== 'Unspecified' ? ` <span>·</span> ${escape(job.arrangement)}` : ''}</p>
    </header>
    <nav class="tabs" aria-label="Vacancy sections">${tabs.map(([id, label]) => `<button class="tab ${panel === id ? 'active' : ''}" data-panel="${id}"${panel === id ? ' aria-current="true"' : ''}>${label}</button>`).join('')}</nav>
    ${panel === 'overview' ? overview(job) : panel === 'application' ? application(job) : interview(job)}`;
}

function overview(job) {
  const pay = payCheck(job, state.profile);
  return `<div class="detail-body">
    <section class="screening" aria-labelledby="screening-title"><div class="section-line"><h3 id="screening-title">Before you apply</h3>${pill(pay.text, pay.tone)}</div>
      <div class="fact-grid">
        <div><span>Compensation</span><strong>${escape(salaryLabel(job))}</strong><small>${escape(job.salaryType)}${job.salaryType !== 'Unknown' && job.salaryBasis !== 'Unspecified' ? ` · ${escape(job.salaryBasis)}` : ''}</small>${sourceUrl(job.salaryUrl) ? `<a class="source-link" href="${escape(sourceUrl(job.salaryUrl))}" target="_blank" rel="noopener noreferrer">Pay source ${icon('arrow')}</a>` : ''}</div>
        <div><span>Working language</span><strong>${prettify(job.language)}</strong><small>${escape(job.employment)}</small></div>
        <div><span>Posting status</span><strong>${escape(job.open)}</strong><small>${job.checked ? `Checked ${escape(job.checked)}` : 'No date recorded'}</small></div>
      </div>
    </section>
    <section class="subsection"><h3>Must-haves</h3><p class="paragraph">${prettify(job.mustHaves)}</p></section>
    ${job.posting ? `<details class="subsection"><summary>Saved job description</summary><p class="paragraph">${escape(job.posting)}</p></details>` : ''}
    <form id="decision-form" class="subsection">
      <div class="section-line"><h3>Your decision</h3><label class="inline-label">Stage<select name="stage">${options(stages, job.stage)}</select></label></div>
      ${screeningChecks(job, state.profile).slice(1).map(check => pill(check.text, check.tone)).join(' ')}
      <label class="field">Decision note<textarea name="note" rows="3" placeholder="Why pursue, clarify, or pass?">${escape(job.note)}</textarea></label>
      <button type="submit" class="button secondary">Save decision</button>
    </form>
  </div>`;
}

function application(job) {
  const evidence = state.profile.achievements;
  return `<div class="detail-body">
    <form id="application-form" class="application-grid">
      <div class="application-reference"><h3>What the job asks for</h3><p class="paragraph">${prettify(job.mustHaves)}</p>
        ${job.posting ? `<details><summary>Read the saved description</summary><p class="paragraph">${escape(job.posting)}</p></details>` : ''}
        ${evidence.length ? `<fieldset class="evidence"><legend>CV evidence</legend>${evidence.map(item => `<label><input type="checkbox" name="evidence" value="${escape(item.id)}" ${(job.evidence ?? []).includes(item.id) ? 'checked' : ''}><span>${escape(item.text)}</span></label>`).join('')}</fieldset><button type="button" class="button secondary" data-action="draft">Use selected evidence</button>` : '<button type="button" class="button secondary" data-view="profile">Add evidence to your profile</button>'}
      </div>
      <div><label class="field draft-field">Application draft<textarea name="application" rows="12" placeholder="Write your tailored bullets and notes here.">${escape(job.application)}</textarea></label>
        <div class="form-actions"><button type="submit" class="button primary">Save draft</button><button type="button" class="button secondary" data-action="copy">Copy draft</button></div>
      </div>
    </form>
    <form id="submitted-form" class="subsection"><h3>Version sent</h3><label class="field">Paste the CV text or notes on the version you submitted<textarea name="submitted" rows="4">${escape(job.submitted)}</textarea></label><div class="form-actions"><button type="submit" class="button secondary">Save version sent</button>${job.application ? '<button type="button" class="button secondary" data-action="use-draft">Use saved draft</button>' : ''}</div></form>
  </div>`;
}

function interview(job) {
  return `<div class="detail-body"><div class="application-grid"><div class="application-reference"><h3>What to prepare</h3><p class="paragraph">${prettify(job.mustHaves)}</p>
    ${job.submitted ? `<details open><summary>CV version sent</summary><p class="paragraph">${escape(job.submitted)}</p></details>` : '<p class="muted">Save the version you sent in Application to see it here.</p>'}
    </div>
    <form id="interview-form"><h3>Interview plan</h3><div class="two"><label class="field">Round<select name="round">${options(['Unspecified', 'Recruiter screen', 'Hiring manager', 'Technical', 'Final'], job.round)}</select></label><label class="field">Date<input type="date" name="interviewDate" value="${escape(job.interviewDate)}"></label></div>
      <label class="field">Stage and prep notes<textarea name="interview" rows="5" placeholder="Recruiter instructions, examples to rehearse, or exercise links.">${escape(job.interview)}</textarea></label>
      <label class="field">Questions to ask<textarea name="interviewQuestions" rows="3" placeholder="What do you still need to learn about this role?">${escape(job.interviewQuestions)}</textarea></label>
      <button type="submit" class="button primary">Save prep notes</button>
    </form></div>
  </div>`;
}

function profileView() {
  const profile = state.profile;
  return `<header class="page-heading"><div><h1>My profile</h1><p>Your search preferences and reusable CV evidence.</p></div></header>
  <div class="profile-grid"><section class="profile-panel"><h2>Search preferences</h2><form id="profile-form">
    <label class="field">Target roles<input name="roles" value="${escape(profile.roles)}"></label>
    <label class="field">Location<input name="location" value="${escape(profile.location)}"></label>
    <label class="field">Working language<input name="language" value="${escape(profile.language)}"></label>
    <div class="two"><label class="field">Minimum annual pay (€)<input type="number" min="0" step="1" name="floor" value="${profile.floor || ''}"></label><label class="field">Pay basis<select name="basis">${options(salaryBases.slice(1), profile.basis)}</select></label></div>
    <button class="button primary" type="submit">Save preferences</button></form></section>
    <section class="profile-panel"><h2>CV evidence</h2><p class="muted">Save achievements you can stand behind and reuse in applications.</p>
      <ul class="achievement-list">${profile.achievements.map(item => `<li>${escape(item.text)}<button class="button icon-button" aria-label="Remove achievement" data-remove-evidence="${escape(item.id)}">${icon('close')}</button></li>`).join('')}</ul>
      <form id="evidence-form"><label class="field">New achievement<textarea name="text" rows="4" required maxlength="1000"></textarea></label><button class="button secondary" type="submit">Add achievement</button></form>
    </section></div>`;
}

function showJobForm(job = {}) {
  const input = (name, label, type = 'text', attrs = '') => `<label class="field">${label}<input name="${name}" type="${type}" value="${escape(job[name])}" ${attrs}></label>`;
  dialog.innerHTML = `<form id="job-form"><div class="dialog-header"><h2 id="dialog-title">${job.id ? 'Edit vacancy' : 'Add vacancy'}</h2><button class="button icon-button" type="button" data-action="cancel" aria-label="Close">${icon('close')}</button></div>
    <input type="hidden" name="id" value="${escape(job.id)}">
    <div class="dialog-body">
      <div class="two">${input('role', 'Job title', 'text', 'required maxlength="120"')}${input('company', 'Company', 'text', 'required maxlength="100"')}</div>
      ${input('url', 'Original posting URL', 'url')}
      <div class="two">${input('location', 'Location', 'text', 'required')}${input('language', 'Working language')}</div>
      <div class="two"><label class="field">Work arrangement<select name="arrangement">${options(['Unspecified', 'Hybrid', 'On-site', 'Remote from Germany'], job.arrangement)}</select></label><label class="field">Employment type<select name="employment">${options(['Full-time', 'Part-time', 'Contract', 'Unspecified'], job.employment)}</select></label></div>
      <div class="two"><label class="field">Posting status<select name="open">${options(['Unchecked', 'Verified open', 'Closed'], job.open)}</select></label>${input('checked', 'Date checked', 'date')}</div>
      <div class="two"><label class="field">Pay evidence<select name="salaryType">${options(salaryTypes, job.salaryType)}</select></label><label class="field">Pay basis<select name="salaryBasis">${options(salaryBases, job.salaryBasis)}</select></label></div>
      <div class="two">${input('salaryMin', 'Annual pay from (€)', 'number', 'min="1" step="1"')}${input('salaryMax', 'Annual pay to (€)', 'number', 'min="1" step="1"')}</div>
      ${input('salaryUrl', 'Pay evidence URL', 'url')}
      <label class="field">Must-haves<textarea name="mustHaves" rows="3">${escape(job.mustHaves)}</textarea></label>
      <label class="field">Job description<textarea name="posting" rows="4" maxlength="40000">${escape(job.posting)}</textarea></label>
      <p id="form-error" class="form-error" role="alert"></p>
    </div><div class="dialog-footer"><button class="button secondary" type="button" data-action="cancel">Cancel</button><button class="button primary" type="submit">Save vacancy</button></div></form>`;
  dialog.showModal();
}

function updateSelected(changes, message) {
  state.jobs = state.jobs.map(job => job.id === selected ? { ...job, ...changes } : job);
  if (filter !== 'All roles' && changes.stage && changes.stage !== filter) filter = 'All roles';
  persist(message);
  render();
}

function saveJob(form) {
  const input = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value).trim()]));
  const problem = message => { form.querySelector('#form-error').textContent = message; };
  if (!input.role || !input.company || !input.location) return problem('Enter a title, company, and location.');
  if ([input.url, input.salaryUrl].some(url => url && !sourceUrl(url))) return problem('Use an HTTP or HTTPS link.');
  const min = Number(input.salaryMin || input.salaryMax) || null;
  const max = Number(input.salaryMax || input.salaryMin) || null;
  if (input.salaryType !== 'Unknown' && (!min || !max || min > max)) return problem('Enter a valid pay amount or range.');
  const current = state.jobs.find(job => job.id === input.id);
  const job = { ...current, ...input, id: current?.id ?? crypto.randomUUID(), stage: current?.stage ?? 'Saved', salaryMin: input.salaryType === 'Unknown' ? null : min, salaryMax: input.salaryType === 'Unknown' ? null : max };
  const duplicate = findDuplicate(state.jobs, job);
  if (duplicate) return problem(`You already saved ${duplicate.role} at ${duplicate.company}.`);
  state.jobs = current ? state.jobs.map(item => item.id === job.id ? job : item) : [job, ...state.jobs];
  selected = job.id;
  view = 'jobs';
  panel = 'overview';
  filter = 'All roles';
  query = '';
  dialog.close();
  persist('Vacancy saved');
  render();
  root.querySelector(`[data-job="${CSS.escape(job.id)}"]`)?.focus();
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
  const button = event.target.closest('button');
  if (!button) return;
  const { action, job, panel: nextPanel, view: nextView, removeEvidence, stageFilter, saveLive } = button.dataset;
  if (nextView) { view = nextView; render(); return; }
  if (saveLive) { saveLiveRole(saveLive); return; }
  if (action === 'refresh-live') { await updateLiveFeeds(); return; }
  if (stageFilter) { filter = stageFilter; selectVisibleJob(); render(); root.querySelector(`[data-stage-filter="${stageFilter}"]`)?.focus(); return; }
  if (job) { selected = job; panel = 'overview'; render(); root.querySelector(`[data-job="${CSS.escape(job)}"]`)?.focus(); return; }
  if (nextPanel) { panel = nextPanel; render(); root.querySelector(`[data-panel="${nextPanel}"]`)?.focus(); return; }
  if (removeEvidence) {
    state.profile.achievements = state.profile.achievements.filter(item => item.id !== removeEvidence);
    persist('Achievement removed');
    render();
  }
  if (action === 'add' || action === 'edit') showJobForm(action === 'edit' ? state.jobs.find(item => item.id === selected) : {});
  if (action === 'cancel') dialog.close();
  if (action === 'export') exportCsv();
  if (action === 'use-draft') {
    const field = root.querySelector('#submitted-form textarea');
    if (field.value.trim()) return toast('Clear the existing text before inserting the draft.');
    field.value = state.jobs.find(item => item.id === selected).application;
    field.focus();
  }
  if (action === 'personal') {
    mode = 'personal'; state = loadWorkspace(); selected = state.jobs[0]?.id; filter = 'All roles'; query = ''; panel = 'overview'; view = 'jobs'; persist(); render();
  }
  if (action === 'draft') {
    const form = root.querySelector('#application-form');
    const ids = new FormData(form).getAll('evidence');
    if (!ids.length) return toast('Select at least one achievement.');
    const draft = draftFromEvidence(state.jobs.find(item => item.id === selected), state.profile, ids);
    const field = form.elements.application;
    field.value = field.value.trim() ? `${field.value.trim()}\n\n${draft}` : draft;
    field.focus();
  }
  if (action === 'copy') {
    const field = root.querySelector('#application-form textarea');
    try { await navigator.clipboard.writeText(field.value); toast('Draft copied'); }
    catch { field.select(); toast('Draft selected. Use your keyboard to copy it.'); }
  }
});

document.addEventListener('submit', event => {
  const form = event.target;
  event.preventDefault();
  const data = new FormData(form);
  const value = name => String(data.get(name) ?? '').trim();
  switch (form.getAttribute('id')) {
    case 'search-form': searchRole = value('role'); searchCity = value('city'); render(); break;
    case 'capture-form':
      if (!sourceUrl(value('url'))) return toast('Use an HTTP or HTTPS posting link.');
      showJobForm({ url: value('url'), posting: value('posting'), location: searchCity || state.profile.location || 'Berlin' }); break;
    case 'job-form': saveJob(form); break;
    case 'decision-form': updateSelected({ stage: value('stage'), note: value('note') }, 'Decision saved'); break;
    case 'application-form': updateSelected({ application: value('application'), evidence: data.getAll('evidence') }, 'Draft saved'); break;
    case 'submitted-form': updateSelected({ submitted: value('submitted') }, 'Version sent saved'); break;
    case 'interview-form': updateSelected({ interview: value('interview'), round: value('round'), interviewDate: value('interviewDate'), interviewQuestions: value('interviewQuestions') }, 'Interview notes saved'); break;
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
  if (!visibleJobs().some(job => job.id === selected)) { selected = visibleJobs()[0]?.id; panel = 'overview'; }
}

function updateList() {
  selectVisibleJob();
  root.querySelector('#job-list').innerHTML = listItems();
  root.querySelector('#job-detail').innerHTML = detailView();
}

root.addEventListener('input', event => {
  if (event.target.id === 'job-search') { query = event.target.value; updateList(); }
  if (event.target.id === 'live-query') { liveQuery = event.target.value; showLiveFilterResults(); }
});

root.addEventListener('change', event => {
  if (event.target.id === 'live-unconfirmed') { includeUnconfirmed = event.target.checked; showLiveFilterResults(); }
});

render();
