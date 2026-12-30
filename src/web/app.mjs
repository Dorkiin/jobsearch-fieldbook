import { compareCvSkills, companyReportMatches, cvContentChecks, cvDetailLines, cvDocument, cvEntryFields, cvSections, cvText, defaultProfile, findDuplicate, interviewBrief, jobsCsv, payCheck, salaryBases, salaryLabel, salaryTypes, screeningChecks, searchSources, sourceUrl, stages } from '../domain/fieldbook.mjs';
import { examples } from './demo.mjs';
import { filterLiveJobs, languageLabels, liveCandidates } from '../domain/listings.mjs';
import { feeds, refreshLiveFeeds } from './live.mjs';

const root = document.querySelector('#app');
const dialog = document.querySelector('dialog');
const practiceDialog = document.createElement('dialog');
practiceDialog.setAttribute('aria-labelledby', 'practice-title');
document.body.append(practiceDialog);
const notice = document.querySelector('#notice');
const storage = 'jobsearch-fieldbook.v1';
const icons = {
  book: '▤', jobs: '▦', profile: '◉', export: '⇩', plus: '+', arrow: '↗', search: '⌕', check: '✓', close: '×', pin: '◈',
};

const damaged = new Set();
let saveFailed = false;
let noticeTimer;
let dirty = false;
let saveTimer;

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(`${storage}.${key}`);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    damaged.add(key);
    return fallback;
  }
}

let mode = 'personal';
let state = loadWorkspace();
let selected = state.jobs[0]?.id;
let view = 'profile';
let panel = 'overview';
let filter = 'All jobs';
let query = '';
let searchRole = '';
let searchCity = '';
let liveCache = loadFeeds();
let liveLoading = false;
let liveQuery = '';
let includeUnconfirmed = false;
let liveFilters = {};
let liveSelected = '';
let liveDetailOpen = false;
let advancedFiltersOpen = false;
let mobileDetail = false;
let searchOrigin = null;
let openSearchSites = false;
let returnToJobCv = false;
let masterCvInput;
let cvSection = 'master';
let matchQuery = '';
let matchInput = {};
let matchingJobId = '';
let comparedPosting;
let matchOrigin = false;
let trackerSection = 'jobs';
let trackerView = 'table';
let trackerSort = { key: 'savedDate', ascending: false };
let directoryOpen = false;
let trackerBackSection = 'jobs';
let letterJobId = '';
let letterOrigin = '';
const narrowScreen = matchMedia('(max-width: 700px)');
const freshnessMs = 60 * 60 * 1000;
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

function validJob(job) {
  return typeof job?.role === 'string' && typeof job.company === 'string';
}

function usableRows(key, rows, valid) {
  const clean = Array.isArray(rows) ? rows.filter(valid) : [];
  if (!Array.isArray(rows) || clean.length !== rows.length) damaged.add(key);
  return clean;
}

function loadFeeds() {
  const cache = read('live-feeds', {});
  const feeds = {};
  for (const [key, entry] of Object.entries(cache ?? {})) {
    if (entry?.error) feeds[key] = entry;
    else if (Array.isArray(entry?.jobs)) {
      feeds[key] = { ...entry, jobs: usableRows('live-feeds', entry.jobs, job => validJob(job) && job.feedId) };
    } else damaged.add('live-feeds');
  }
  return feeds;
}

function loadWorkspace(workspace = mode) {
  const fallback = workspace === 'demo' ? structuredClone(examples) : { profile: { ...defaultProfile, roles: '', floor: 0 }, jobs: [] };
  damaged.delete(workspace);
  const data = read(workspace, fallback);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    damaged.add(workspace);
    return fallback;
  }
  const clean = (rows, valid) => usableRows(workspace, rows, valid);
  const optionalText = value => value == null || typeof value === 'string';
  const hasId = row => typeof row?.id === 'string' && row.id.length > 0;
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  const jobText = ['application', 'submitted', 'posting', 'mustHaves', 'companyReports', 'requirement', 'letterWhy', 'letterProof', 'coverLetter'];
  data.jobs = clean(data.jobs, job => validJob(job) && hasId(job) && jobText.every(key => optionalText(job[key])));
  if (!record(data.profile)) damaged.add(workspace);
  const profile = data.profile = { ...fallback.profile, ...(record(data.profile) ? data.profile : {}) };
  profile.achievements = clean(profile.achievements, item => hasId(item) && typeof item.text === 'string');
  for (const key of ['roles', 'location', 'language', 'basis', 'masterCv', 'cv', 'cvStyle']) {
    const value = profile[key];
    if (key === 'cv' || key === 'cvStyle' ? value == null || record(value) : typeof value === 'string' || value === undefined) continue;
    damaged.add(workspace);
    profile[key] = fallback.profile[key];
  }
  const cv = profile.cv;
  if (cv) {
    for (const { key } of cvSections) {
      if (key in cv) cv[key] = clean(cv[key], entry => hasId(entry) && cvEntryFields.every(field => optionalText(entry[field])));
    }
    for (const key of ['name', 'email', 'phone', 'location', 'link', 'target', 'summary']) {
      if (!optionalText(cv[key])) {
        damaged.add(workspace);
        delete cv[key];
      }
    }
  }
  if ('savedSearches' in data) data.savedSearches = clean(data.savedSearches, search =>
    hasId(search) && typeof search.name === 'string' && typeof search.query === 'string'
    && record(search.filters)
    && (search.filters.arrangements == null || Array.isArray(search.filters.arrangements)));
  for (const key of ['people', 'companies']) {
    if (key in data) data[key] = clean(data[key], item => typeof item?.name === 'string' && optionalText(item.company));
  }
  return data;
}

function toast(message) {
  if (saveFailed) return;
  notice.textContent = message;
  notice.classList.add('visible');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove('visible'), 3200);
}

function persist(message = '') {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    if (damaged.has(mode)) throw new Error('Incomplete workspace');
    localStorage.setItem(`${storage}.${mode}`, JSON.stringify(state));
  } catch {
    dirty = saveFailed = true;
    clearTimeout(noticeTimer);
    notice.textContent = 'Changes could not be saved. Keep this tab open and copy your work.';
    notice.classList.add('visible');
    return false;
  }
  dirty = false;
  if (saveFailed) {
    notice.classList.remove('visible');
    const status = root.querySelector('#master-cv-status');
    if (masterCvInput === state.profile.masterCv) masterCvInput = undefined;
    if (status && masterCvInput === undefined) status.textContent = 'Stored in this browser as plain text';
  }
  saveFailed = false;
  if (message) toast(message);
  return true;
}

function flushChanges() {
  return !dirty || persist();
}

function scheduleSave() {
  dirty = true;
  saveTimer ??= setTimeout(flushChanges, 200);
}

window.addEventListener('pagehide', flushChanges);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushChanges();
});

const escape = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const icon = name => `<span class="icon" aria-hidden="true">${icons[name]}</span>`;
const option = (value, current) => `<option${value === current ? ' selected' : ''}>${escape(value)}</option>`;
const options = (values, current) => values.map(value => option(value, current)).join('');
const pill = (text, tone = 'neutral') => `<span class="pill ${tone}">${escape(text)}</span>`;

function visibleJobs() {
  const term = query.trim().toLowerCase();
  return state.jobs.filter(job => (filter === 'All jobs' || job.stage === filter)
    && (!term || `${job.role} ${job.company} ${job.location}`.toLowerCase().includes(term)));
}

function navButton(id, label) {
  return `<button class="nav-button ${view === id ? 'current' : ''}" data-view="${id}"${view === id ? ' aria-current="page"' : ''}>${label}</button>`;
}

function render() {
  root.innerHTML = `
    ${damaged.has(mode) ? '<p role="alert">Some saved records could not be loaded. Saving is paused to protect the original data.</p>' : ''}
    <div class="layout">
      <a class="skip-link" href="#main-content">Skip to content</a>
      <header class="masthead"><div class="masthead-inner">
        <button class="brand" data-view="profile" aria-label="Fieldbook home"><span class="brand-mark" aria-hidden="true"></span><span>Fieldbook</span></button>
        <nav aria-label="Workspace" class="navigation">
          ${navButton('profile', 'My CV')}
          ${navButton('jobs', 'Tracker')}
          ${navButton('discover', 'Find jobs')}
        </nav>
      </div></header>
      <main class="main ${view === 'discover' ? 'find-main' : ''}${view === 'jobs' && mobileDetail ? ' tracker-detail' : ''}${view === 'jobs' && (searchOrigin || matchOrigin) ? ' search-job-main' : ''}" id="main-content" tabindex="-1">
        ${mode === 'demo' ? '<div class="workspace-note"><span>Example workspace</span><button class="button text-button" data-action="personal">Exit example</button></div>' : ''}
        ${view === 'jobs' ? jobsView() : view === 'discover' ? discoveryView() : profileView()}
        ${mode === 'personal' && view === 'jobs' ? '<footer class="workspace-footer">Browser storage only</footer>' : ''}
      </main>
    </div>`;
}

function discoveryView() {
  const roles = filteredLiveRows();
  const role = searchRole || state.profile.roles.split(',')[0].trim();
  const city = searchCity || state.profile.location || 'Berlin';
  return `<header class="page-heading"><div><h1>Find jobs</h1><p>Full-time Berlin jobs from ${feeds.length} employers, screened for English</p></div><button class="button secondary" data-action="add">${icon('plus')} Add a posting</button></header>
    <section class="live-panel" aria-labelledby="live-heading">
      <div class="section-line"><h2 id="live-heading">Employer listings</h2><button class="button secondary" data-action="refresh-live" aria-disabled="${liveLoading}">${liveLoading ? 'Checking employers…' : 'Refresh listings'}</button></div>
      <label class="field">Job title or company<input id="live-query" type="search" value="${escape(liveQuery)}" placeholder="e.g. data analyst"></label>
      ${searchControls()}
      <div id="live-status" role="status" aria-live="polite">${liveStatus(roles.length)}</div>
      <div id="live-list">${liveList(roles)}</div>
      <details class="feed-checks"><summary>Employers checked</summary>${feedChecks()}</details>
    </section>
    <details class="other-searches"${openSearchSites ? ' open' : ''}>
      <summary>Search other job sites</summary><form id="search-form" class="two">
        <label class="field">Job title<input name="role" value="${escape(role)}" required></label>
        <label class="field">City<input name="city" value="${escape(city)}" required></label>
        <button type="submit" class="button secondary">Update search links</button>
      </form>
      ${role ? `<div class="source-list">${searchSources(role, city).map(item => `<a href="${escape(item.url)}" target="_blank" rel="noopener noreferrer"><span><strong>${escape(item.name)}</strong><small>${escape(item.detail)}</small></span>${icon('arrow')}</a>`).join('')}</div>` : ''}
    </details>`;
}

function searchControls() {
  const field = (name, label, values) => `<label class="field">${label}<select name="${name}">${values.map(([value, text]) => `<option value="${value}"${liveFilters[name] === value ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`;
  const saved = state.savedSearches ?? [];
  return `<form id="live-filter-form">
    <div class="search-controls">
      ${field('sort', 'Sort', [['newest', 'Newest first'], ['highest', 'Highest salary first'], ['lowest', 'Lowest salary first']])}
      ${field('days', 'Date posted', [['', 'Any time'], ['1', 'Past day'], ['7', 'Past week'], ['14', 'Past two weeks'], ['30', 'Past month']])}
      <label class="field">Salary range reaches (€ / year)<input name="salary" type="number" min="0" step="1000" value="${escape(liveFilters.salary)}" placeholder="Any amount"></label>
      <label class="live-option"><input name="disclosed" type="checkbox"${liveFilters.disclosed ? ' checked' : ''}> Salary listed</label>
    </div>
    <details class="advanced-filters"${advancedFiltersOpen ? ' open' : ''}><summary>More filters</summary>
      <fieldset class="search-arrangements"><legend>Workplace</legend>${['On-site', 'Hybrid', 'Remote from Germany'].map(value => `<label class="live-option"><input type="checkbox" name="arrangements" value="${value}"${liveFilters.arrangements?.includes(value) ? ' checked' : ''}> ${value}</label>`).join('')}</fieldset>
      <div class="search-controls">
        <label class="field">Company<input name="company" value="${escape(liveFilters.company)}"></label>
        ${field('ats', 'Application platform', [['', 'Any'], ['Greenhouse', 'Greenhouse'], ['SmartRecruiters', 'SmartRecruiters'], ['Personio', 'Personio']])}
        <label class="field">Include terms<input name="include" placeholder="Comma-separated" value="${escape(liveFilters.include)}"></label>
        <label class="field">Exclude terms<input name="exclude" placeholder="Comma-separated" value="${escape(liveFilters.exclude)}"></label>
      </div>
      <label class="live-option"><input id="live-unconfirmed" type="checkbox" ${includeUnconfirmed ? 'checked' : ''}> Include English postings with unclear working language</label>
    </details>
  </form>
  <div class="search-tools">
    <button class="button text-button" data-action="clear-live-filters">Clear filters</button>
    <button class="button text-button" data-action="save-search">Save this search</button>
    ${saved.length ? `<label class="field select-saved">Saved searches<select id="saved-search"><option value="">Choose a search</option>${saved.map(item => `<option value="${escape(item.id)}">${escape(item.name)}</option>`).join('')}</select></label>` : ''}
  </div>`;
}

function currentFeed(entry) {
  return entry?.checkedAt && !entry.error && Date.now() - Date.parse(entry.checkedAt) < freshnessMs;
}

function liveRows() {
  return Object.values(liveCache).filter(currentFeed).flatMap(entry => entry.jobs);
}

function filteredLiveRows() {
  return filterLiveJobs(liveCandidates(liveRows(), includeUnconfirmed, liveQuery), liveFilters);
}

function liveStatus(count = 0) {
  const entries = Object.values(liveCache);
  const checked = entries.filter(currentFeed).length;
  const unavailable = entries.filter(entry => entry.error).length;
  const partial = entries.filter(entry => entry.partial && currentFeed(entry)).length;
  if (liveLoading || !entries.length) return `<p class="muted">Checking ${feeds.length} employers…</p>`;
  if (!checked) return `<p class="muted">${unavailable === feeds.length ? 'Couldn’t reach any employers. Try refreshing.' : 'Listings are out of date. Refresh to check them again.'}</p>`;
  return `<p class="muted">${count} ${count === 1 ? 'job' : 'jobs'} · ${checked} of ${feeds.length} employers checked in the last hour${partial ? ` · ${partial} partially checked` : ''}${unavailable ? ` · ${unavailable} unavailable` : ''}</p>`;
}

const postedDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Europe/Berlin' });

function formatPosted(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || !value ? '' : postedDate.format(date);
}

function liveList(roles) {
  if (!roles.length) {
    if (liveLoading || !Object.keys(liveCache).length) return '';
    if (!Object.values(liveCache).some(currentFeed)) return '';
    if (!Object.values(liveCache).some(entry => currentFeed(entry) && entry.jobs.length)) return '<p class="list-message">No matching jobs from the employers checked.</p>';
    return `<p class="list-message">${liveQuery.trim() ? 'No jobs match your search. Try a broader title or clear the search.' : 'No jobs match these filters. Try including postings with unclear working language.'}</p>`;
  }
  const active = roles.find(job => job.feedId === liveSelected) ?? roles[0];
  return `<div class="live-workbench${liveDetailOpen ? ' show-live-detail' : ''}">
    <div class="live-results-list" aria-label="Job results">${roles.map(job => {
    const posted = formatPosted(job.published);
    return `<button class="live-result-button" data-live-option="${escape(job.feedId)}" aria-pressed="${job === active}"><strong>${escape(job.role)}</strong><span>${escape(job.company)} · ${escape(job.arrangement === 'Unspecified' ? 'Berlin' : job.arrangement)}</span><small>${posted ? `Posted ${escape(posted)}` : 'Posting date unavailable'}</small></button>`;
  }).join('')}</div>
    ${livePreview(active)}
  </div>`;
}

function livePreview(job) {
  const alreadySaved = findDuplicate(state.jobs, job);
  return `<article class="live-detail" data-result="${escape(job.feedId)}">
    <button class="button text-button live-back" data-action="back-to-live-list">← Back to results</button>
    <h3 tabindex="-1">${escape(job.role)}</h3>
    <p class="result-company">${escape(job.company)} · Berlin · ${escape(job.employment)}${job.arrangement && job.arrangement !== 'Unspecified' ? ` · ${escape(job.arrangement)}` : ''}</p>
    <p class="muted">${escape(languageLabels[job.languageEvidence])} · ${escape(job.salaryMax ? salaryLabel(job) : 'Salary not listed')}</p>
    <div class="form-actions"><a class="button text-button" href="${escape(job.url)}" target="_blank" rel="noopener noreferrer">Employer posting ${icon('arrow')}</a>${alreadySaved ? `<button class="button secondary" data-open-saved="${escape(alreadySaved.id)}">Open saved job</button>` : `<button class="button primary" data-save-live="${escape(job.feedId)}">Save and review</button>`}</div>
    ${job.mustHaves ? `<section class="subsection"><h3>Requirements from the posting</h3><p class="paragraph">${escape(job.mustHaves)}</p></section>` : ''}
    ${job.posting ? `<details class="posting-preview subsection"${job.mustHaves ? '' : ' open'}><summary>Job description</summary><p class="paragraph">${escape(job.posting)}</p></details>` : ''}
  </article>`;
}

function feedChecks() {
  return feeds.map(feed => { const update = liveCache[feed.key]; return `<div><span>${escape(feed.company)}</span><strong>${update?.error ? 'Unavailable' : !currentFeed(update) ? 'Not checked recently' : update.partial ? 'Partially checked' : 'Checked'}</strong></div>`; }).join('');
}

async function updateLiveFeeds() {
  if (liveLoading) return;
  liveLoading = true;
  const refresh = root.querySelector('[data-action="refresh-live"]');
  refresh?.setAttribute('aria-disabled', 'true');
  if (refresh) refresh.textContent = 'Checking employers…';
  root.querySelector('#live-status').innerHTML = liveStatus();
  const results = await refreshLiveFeeds();
  liveCache = Object.fromEntries(results.map(result => [result.key, result]));
  try { localStorage.setItem(`${storage}.live-feeds`, JSON.stringify(liveCache)); }
  catch { toast('This browser couldn’t keep a copy of the listings.'); }
  liveLoading = false;
  if (view === 'discover') {
    const control = root.querySelector('[data-action="refresh-live"]');
    control.setAttribute('aria-disabled', 'false');
    control.textContent = 'Refresh listings';
    root.querySelector('.feed-checks').innerHTML = '<summary>Employers checked</summary>' + feedChecks();
    showLiveFilterResults();
  }
}

function showLiveFilterResults() {
  const listScroll = root.querySelector('.live-results-list')?.scrollTop ?? 0;
  const roles = filteredLiveRows();
  root.querySelector('#live-list').innerHTML = liveList(roles);
  root.querySelector('#live-status').innerHTML = liveStatus(roles.length);
  const list = root.querySelector('.live-results-list');
  if (list) list.scrollTop = listScroll;
}

function saveLiveRole(feedId) {
  const job = liveRows().find(role => role.feedId === feedId);
  if (!job) { toast('Refresh listings before saving this job.'); return; }
  if (mode === 'demo' && !enterWorkspace('personal')) return;
  const existing = findDuplicate(state.jobs, job);
  if (existing) return existing;
  const saved = { ...job, id: crypto.randomUUID(), stage: 'Saved', savedDate: today() };
  state.jobs = [saved, ...state.jobs];
  persist('Job saved to your tracker');
  return saved;
}

function jobsView() {
  if (searchOrigin || matchOrigin) {
    return `<div class="job-return">${matchOrigin ? '<button class="button text-button" data-action="back-to-match">← Back to job match</button>' : '<button class="button text-button" data-action="back-to-results">← Back to search results</button>'}<button class="button text-button" data-view="jobs">Open tracker</button></div>
      <section id="job-detail" class="detail-panel" aria-label="Job details"><div id="role-detail">${detailView()}</div></section>`;
  }
  if (trackerSection === 'jobs' && trackerView === 'table' && mobileDetail) {
    return `<div class="job-return"><button class="button text-button" data-action="back-to-list">← Back to tracker</button></div><section id="job-detail" class="detail-panel" aria-label="Job details"><div id="role-detail">${detailView()}</div></section>`;
  }
  const tabs = `<nav class="tabs cv-tabs" aria-label="Tracker workspace">${[['jobs', 'Jobs'], ['people', 'People'], ['companies', 'Companies']].map(([id, label]) => `<button class="tab${trackerSection === id ? ' active' : ''}" data-tracker-section="${id}"${trackerSection === id ? ' aria-current="page"' : ''}>${label}</button>`).join('')}</nav>`;
  if (trackerSection !== 'jobs') return `<header class="page-heading"><h1>Tracker</h1></header>${tabs}${trackerDirectory()}`;
  const searchFocus = [state.profile.roles, state.profile.location].filter(Boolean).join(' · ');
  return `
    <header class="page-heading">
      <div><h1>Job tracker</h1>${searchFocus ? `<p>${escape(searchFocus)}</p>` : ''}</div>
      <div class="form-actions">${state.jobs.length ? '<button class="button text-button" data-action="export">Export CSV</button>' : ''}<button class="button primary" data-action="add">${icon('plus')} Add a posting</button></div>
    </header>
    ${tabs}
    <nav class="pipeline" aria-label="Filter by application stage">${['All jobs', ...stages].map(stage => `<button data-stage-filter="${stage}" class="pipeline-stage ${filter === stage ? 'selected' : ''}" aria-pressed="${filter === stage}"><span>${stage}</span><strong>${stage === 'All jobs' ? state.jobs.length : state.jobs.filter(job => job.stage === stage).length}</strong></button>`).join('')}</nav>
    <div class="tracker-tools"><label class="field">Search saved jobs<input id="job-search" type="search" value="${escape(query)}" placeholder="Job title or company"></label><div class="form-actions" aria-label="Tracker view">${[['table', 'Table'], ['split', 'Split view']].map(([id, label]) => `<button class="button secondary" data-tracker-view="${id}" aria-pressed="${trackerView === id}">${label}</button>`).join('')}</div></div>
    ${trackerView === 'table' ? `<div id="job-list">${trackerTable()}</div>` : `<div class="workbench${state.jobs.length ? ' has-jobs' : ''}${mobileDetail ? ' showing-detail' : ''}">
      <section class="list-panel" aria-labelledby="shortlist-heading">
        <header class="list-header"><h2 id="shortlist-heading">Saved jobs</h2></header>
        <div id="job-list">${listItems()}</div>
      </section>
      <section id="job-detail" class="detail-panel" aria-label="Job details"><button class="button text-button back-to-list" data-action="back-to-list">← Back to tracker</button><div id="role-detail">${detailView()}</div></section>
    </div>`}`;
}

function trackerTable() {
  const rows = visibleJobs();
  if (!rows.length) return detailView();
  const columns = [['role', 'Job'], ['company', 'Company'], ['stage', 'Stage'], ['salaryMax', 'Salary'], ['savedDate', 'Saved'], ['appliedDate', 'Applied'], ['followUp', 'Follow-up']];
  const direction = trackerSort.ascending ? 1 : -1;
  const value = job => job[trackerSort.key] ?? '';
  rows.sort((a, b) => direction * (trackerSort.key === 'salaryMax'
    ? Number(value(a)) - Number(value(b)) : String(value(a)).localeCompare(String(value(b)))) || a.role.localeCompare(b.role));
  return `<div class="table-wrap" tabindex="0" aria-label="Scrollable jobs table"><table class="tracker-table"><thead><tr>${columns.map(([key, label]) => `<th scope="col"${trackerSort.key === key ? ` aria-sort="${trackerSort.ascending ? 'ascending' : 'descending'}"` : ''}><button data-sort-job="${key}">${label}${trackerSort.key === key ? trackerSort.ascending ? ' ↑' : ' ↓' : ''}</button></th>`).join('')}</tr></thead>
    <tbody>${rows.map(job => `<tr><th scope="row"><button class="table-job" data-job="${escape(job.id)}">${escape(job.role)}</button>${job.submitted?.trim() || job.application?.trim() ? `<small>${job.submitted?.trim() ? 'CV version recorded' : 'CV draft'}</small>` : ''}</th><td>${escape(job.company)}</td><td>${escape(job.stage)}</td><td>${escape(salaryLabel(job))}</td><td>${escape(formatPosted(job.savedDate) || 'Unknown')}</td><td>${escape(formatPosted(job.appliedDate) || '')}</td><td>${escape(formatPosted(job.followUp) || '')}</td></tr>`).join('')}</tbody></table></div>`;
}

function trackerDirectory() {
  const people = trackerSection === 'people';
  const key = people ? 'people' : 'companies';
  const saved = state[key] ?? [];
  const byCompany = new Map();
  for (const job of state.jobs) {
    const key = job.company.toLowerCase();
    if (!byCompany.has(key)) byCompany.set(key, []);
    byCompany.get(key).push(job);
  }
  const entries = [...saved];
  if (!people) {
    const known = new Set(saved.map(item => item.name.toLowerCase()));
    for (const [key, jobs] of byCompany) {
      if (!known.has(key)) entries.push({ name: jobs[0].company });
    }
  }
  const label = people ? 'person' : 'company';
  return `<section class="profile-panel directory-panel">
    <div class="section-line"><h2>${people ? 'People' : 'Companies'}</h2><button class="button primary" data-action="add-directory">Add a ${label}</button></div>
    ${directoryOpen ? `<form id="directory-form" class="subsection"><div class="two"><label class="field">Name<input name="name" required maxlength="120"></label>
      ${people ? '<label class="field">Company<input name="company" maxlength="120"></label><label class="field">Email<input name="email" type="email" maxlength="240"></label>' : '<label class="field">Website<input name="url" type="url" maxlength="300"></label>'}</div>
      <label class="field">Notes<textarea name="notes" rows="3" maxlength="2000"></textarea></label><div class="form-actions"><button type="submit" class="button primary">Save ${label}</button><button type="button" class="button text-button" data-action="cancel-directory">Cancel</button></div></form>` : ''}
    ${entries.length ? `<ul class="directory-list">${entries.map(item => {
      const company = people ? item.company : item.name;
      const jobs = byCompany.get(company?.toLowerCase()) ?? [];
      return `<li><strong>${escape(item.name)}</strong>${people && item.company ? `<p class="muted">${escape(item.company)}</p>` : ''}
        ${item.email ? `<p class="muted">${escape(item.email)}</p>` : ''}${sourceUrl(item.url) ? `<a href="${escape(sourceUrl(item.url))}" target="_blank" rel="noopener noreferrer">Website ${icon('arrow')}</a>` : ''}
        ${item.notes ? `<p class="paragraph">${escape(item.notes)}</p>` : ''}
        ${jobs.length ? `<div class="form-actions">${jobs.map(job => `<button class="button text-button" data-job="${escape(job.id)}">${escape(job.role)}</button>`).join('')}</div>` : ''}</li>`;
    }).join('')}</ul>` : `<p class="list-message">${people ? 'Add recruiters or contacts from your job search.' : 'Saved employers appear here when you add a job.'}</p>`}
    </section>`;
}

function listItems() {
  const jobs = visibleJobs();
  if (!jobs.length) return `<p class="empty-list">${state.jobs.length ? 'No saved jobs match these filters.' : 'Jobs you save will appear here.'}</p>`;
  return jobs.map(job => {
    const pay = payCheck(job, state.profile);
    const cvStatus = job.submitted?.trim() ? 'CV version recorded' : job.application?.trim() ? 'CV draft' : '';
    return `<button class="job-card ${job.id === selected ? 'selected' : ''}" data-job="${escape(job.id)}" aria-pressed="${job.id === selected}">
      <span class="job-card-content"><span>${escape(job.company)} · ${escape(job.location)}</span><strong>${escape(job.role)}</strong>
        <span class="card-tags">${pill(job.stage)}${pill(pay.text, pay.tone)}${cvStatus ? pill(cvStatus) : ''}</span></span>
    </button>`;
  }).join('');
}

function detailView() {
  const job = state.jobs.find(item => item.id === selected && visibleJobs().includes(item));
  if (!job) return `<div class="detail-empty"><h2>${state.jobs.length ? 'No jobs to review' : 'Start with a job you’d consider'}</h2>${state.jobs.length ? '' : '<div class="form-actions"><button class="button primary" data-view="discover">Find jobs</button><button class="button text-button" data-action="demo">Explore an example</button></div>'}</div>`;
  const tabs = [['overview', 'Review job'], ['application', 'Tailor CV'], ['apply', 'Apply'], ['interview', 'Interview prep']];
  const sections = { overview, application, apply: applicationHandoff, interview };
  const source = sourceUrl(job.url);
  return `
    <header class="role-header"><div class="role-top"><span class="company-name">${escape(job.company)}</span><div class="role-actions">${source ? `<a class="button text-button" href="${escape(source)}" target="_blank" rel="noopener noreferrer">Original posting ${icon('arrow')}</a>` : ''}<button class="button text-button" data-action="edit">Edit job</button></div></div>
      <div class="role-title"><h2 tabindex="-1">${escape(job.role)}</h2><select id="job-stage" aria-label="Job stage">${options(stages, job.stage)}</select></div>
      <p class="role-meta">${escape(job.location)}${job.arrangement && job.arrangement !== 'Unspecified' ? ` <span>·</span> ${escape(job.arrangement)}` : ''}</p>
    </header>
    <nav class="tabs job-steps" aria-label="Application workflow">${tabs.map(([id, label]) => `<button class="tab ${panel === id ? 'active' : ''}" data-panel="${id}"${panel === id ? ' aria-current="step"' : ''}>${label}</button>`).join('')}</nav>
    ${sections[panel](job)}`;
}

function resumePanel(job) {
  if (job.stage === 'Interview' || job.stage === 'Applied') return 'interview';
  return job.stage !== 'Passed' && job.application?.trim() ? 'application' : 'overview';
}

function overview(job) {
  const pay = payCheck(job, state.profile);
  const checks = screeningChecks(job, state.profile).slice(1);
  const next = {
    Saved: ['application', 'Tailor CV for this job'],
    Shortlisted: ['application', 'Continue tailoring'],
    Applied: ['interview', 'Prepare for an interview'],
    Interview: ['interview', 'Practise interview answers'],
  }[job.stage];
  return `<div class="detail-body">
    <section class="screening" aria-labelledby="screening-title"><div class="section-line"><h3 id="screening-title">Before you apply</h3>${pill(pay.text, pay.tone)}</div>
      <div class="fact-grid">
        <div><span>Compensation</span><strong>${escape(salaryLabel(job))}</strong><small>${escape(job.salaryType)}${job.salaryType !== 'Unknown' && job.salaryBasis !== 'Unspecified' ? ` · ${escape(job.salaryBasis)}` : ''}</small>${sourceUrl(job.salaryUrl) ? `<a class="source-link" href="${escape(sourceUrl(job.salaryUrl))}" target="_blank" rel="noopener noreferrer">Pay source ${icon('arrow')}</a>` : ''}</div>
        <div><span>${job.languageEvidence ? 'Language evidence' : 'Working language'}</span><strong>${escape(languageLabels[job.languageEvidence] || job.language || 'Unclear')}</strong><small>${escape(job.employment)}</small></div>
        <div><span>Posting status</span><strong>${escape(job.feedId && ['Verified open', 'Listed by employer'].includes(job.open) ? 'Seen in employer feed' : job.open)}</strong><small>${job.checked ? `Checked ${escape(job.checked)}` : 'No date recorded'}</small></div>
      </div>
      ${checks.length ? `<div class="screening-flags">${checks.map(check => pill(check.text, check.tone)).join('')}</div>` : ''}
    </section>
    ${next && job.open !== 'Closed' ? `<div class="next-action"><div><strong>Next step</strong><p>${next[0] === 'interview' ? 'Rehearse an example from the CV you used.' : pay.tone === 'red' ? 'The listed salary is below your minimum.' : checks.length ? 'Check the flagged details before spending time on your CV.' : pay.text === 'Ask for pay range' ? 'If salary is a deal-breaker, ask for the range before tailoring your CV.' : 'Match your experience to the role.'}</p></div><button class="button ${pay.tone === 'red' && next[0] === 'application' ? 'secondary' : 'primary'}" data-panel="${next[0]}">${next[1]}</button></div>` : ''}
    <section class="subsection"><h3>Requirements from the posting</h3><p class="paragraph">${escape(job.mustHaves || 'No requirements section available. Read the posting to check what the employer asks for.')}</p></section>
    ${job.posting ? `<details class="subsection"><summary>Saved job description</summary><p class="paragraph">${escape(job.posting)}</p></details>` : ''}
    <form id="decision-form" class="subsection">
      <label class="field">Decision notes<textarea name="note" rows="3" placeholder="Why pursue, clarify, or pass?">${escape(job.note)}</textarea></label>
    </form>
  </div>`;
}

function application(job) {
  const evidence = state.profile.achievements;
  const master = cvDocument(state.profile);
  const masterCv = cvText(master);
  const choices = master.sections.flatMap(section => section.entries.map(entry => ({
    id: entry.id,
    label: entry.title || entry.organisation || section.label,
    lines: cvDetailLines(entry, section.key),
  })));
  if (master.sections.length && master.pasted) choices.push({ id: 'pasted', label: 'Pasted CV text' });
  return `<div class="detail-body">
    <form id="application-form" class="application-grid">
      <div class="application-reference"><h3>Match one requirement</h3>
        ${job.mustHaves || job.posting ? `<details><summary>Read the requirements</summary><p class="paragraph">${escape(job.mustHaves || job.posting)}</p></details>` : '<p class="muted">Check the employer posting for the requirements.</p>'}
        <label class="field">Requirement from the posting<input name="requirement" maxlength="240" value="${escape(job.requirement)}" placeholder="e.g. Build reliable SQL models"></label>
        <label class="field">Your relevant achievement<select name="proof"><option value="">Choose one achievement</option>${evidence.map(item => `<option value="${escape(item.id)}"${job.proof === item.id ? ' selected' : ''}>${escape(item.text)}</option>`).join('')}<option value="gap"${job.proof === 'gap' ? ' selected' : ''}>I have no direct evidence</option></select></label>
        <p id="proof-hint" class="muted">${job.proof === 'gap' ? 'Describe related experience honestly, or leave this requirement out of your CV.' : 'Choose work you can explain in an interview.'}</p>
        <button type="button" class="button text-button" data-action="draft" ${job.proof && job.proof !== 'gap' ? '' : 'hidden'}>Insert achievement</button>
        <details${evidence.length ? '' : ' open'}><summary>Add a reusable achievement</summary><label class="field">New achievement<textarea data-new-proof rows="2" maxlength="1000"></textarea></label><button type="button" class="button secondary" data-action="add-proof">Save and select achievement</button></details>
      </div>
      <div class="draft-editor"><h3>Tailor a copy of your CV</h3><p class="muted">Edits here apply to this job’s draft. Put the most relevant experience first.</p>
        <div class="start-cv"${job.application?.trim() ? ' hidden' : ''}>
          ${choices.length ? `<details class="cv-selection"><summary>Choose what to include</summary>${choices.map(entry => `<div class="cv-choice"><label class="practice-check"><input type="checkbox" name="cvItem" value="${escape(entry.id)}" checked> ${escape(entry.label)}</label>
            ${entry.lines?.map((line, index) => `<label class="practice-check cv-choice-line"><input type="checkbox" name="cvLine" value="${escape(entry.id)}:${index}" checked> ${escape(line)}</label>`).join('') || ''}</div>`).join('')}</details>` : ''}
          ${masterCv ? '<button type="button" class="button secondary" data-action="use-master-cv">Start with my CV</button>' : '<button type="button" class="button text-button" data-action="open-master-cv">Add a master CV</button>'}
        </div>
        <label class="field">CV draft<textarea name="application" rows="10" placeholder="Paste or write a CV for this job.">${escape(job.application)}</textarea></label>
        <details><summary>See a worked example</summary><p class="paragraph"><strong>Requirement</strong> Build reliable SQL models.<br><strong>Experience</strong> Used SQL models and data checks to automate weekly sales reporting. Reconciliation went from two hours to 30 minutes.<br><strong>CV bullet</strong> Built SQL models and data checks for weekly sales reports, cutting reconciliation from two hours to 30 minutes.</p></details>
        <label class="practice-check"><input type="checkbox" name="claimChecked"${job.claimChecked ? ' checked' : ''}> I can back up every claim.</label>
        <div class="form-actions"><button type="button" class="button secondary" data-action="copy">Copy draft</button></div>
      </div>
    </form>
    ${job.open !== 'Closed' ? '<div class="step-actions"><button class="button primary" data-panel="apply">Continue to application →</button></div>' : ''}
  </div>`;
}

function applicationHandoff(job) {
  const posting = sourceUrl(job.url);
  const applied = ['Applied', 'Interview'].includes(job.stage);
  return `<div class="detail-body">
    <div class="application-grid">
      <section class="application-reference"><h3>Tailored CV draft</h3>
        ${job.application?.trim() ? `<details><summary>Preview draft</summary><p class="paragraph">${escape(job.application)}</p></details><button class="button secondary" data-action="copy">Copy draft</button><button class="button text-button" data-action="print-draft">Print or save PDF</button>` : '<p class="muted">You can tailor your CV using the requirements and your saved achievements.</p>'}
        <button class="button text-button" data-panel="application">${job.application?.trim() ? 'Edit CV draft' : 'Tailor CV'}</button>
        <button class="button text-button" data-action="open-cover-letter">${job.coverLetter?.trim() ? 'Open cover letter' : 'Write cover letter'}</button>
      </section>
      <form id="submitted-form">
        <h3>${applied ? 'Application recorded' : 'Submit to the employer'}</h3>
        ${job.open === 'Closed' ? '<p class="muted">This posting is marked closed.</p>' : ''}
        ${!applied && job.open !== 'Closed' ? posting ? `<p class="muted">Submit on the employer’s site, then mark the job as applied here.</p><a class="button primary" href="${escape(posting)}" target="_blank" rel="noopener noreferrer">Open employer posting ${icon('arrow')}</a>` : '<p class="muted">Add the employer’s posting link in Edit job.</p>' : ''}
        <label class="field">CV version sent<textarea name="submitted" rows="4" placeholder="Add the filename or paste the CV text you sent.">${escape(job.submitted)}</textarea></label>
        ${job.application?.trim() ? `<button type="button" class="button text-button" data-action="record-cv-draft"${job.submitted?.trim() ? ' hidden' : ''}>Use draft as version sent</button>` : ''}
        <div class="form-actions">${applied ? '<button type="button" class="button primary" data-panel="interview">Start interview prep →</button>' : ['Saved', 'Shortlisted'].includes(job.stage) ? '<button type="button" class="button secondary" data-action="mark-applied">Mark as applied</button>' : ''}</div>
      </form>
    </div>
  </div>`;
}

function reportMatches(job) {
  const reports = companyReportMatches(job);
  return reports.length ? `<details class="subsection"><summary>${reports.length} reports matched from the saved index</summary>
        <p class="muted">Fieldbook includes these public anecdotes in your brief. The pilot index covers think-cell.</p>
        <ul>${reports.map(report => `<li>${escape(report.background)} · ${escape(report.date)} · <a href="${escape(report.source)}" target="_blank" rel="noopener noreferrer">Read the source</a></li>`).join('')}</ul></details>`
        : '<p class="muted">No matching reports in the pilot index.</p>';
}

function interview(job) {
  const proof = state.profile.achievements.find(item => item.id === job.proof);
  return `<div class="detail-body"><div class="application-grid"><div class="application-reference"><h3>Rehearse one example</h3>
    ${job.requirement ? `<p class="paragraph"><strong>Requirement</strong><br>${escape(job.requirement)}</p>` : '<button class="button text-button" data-panel="application">Choose a requirement from the posting</button>'}
    ${proof ? `<p class="paragraph"><strong>Your evidence</strong><br>${escape(proof.text)}</p>` : ''}
    ${job.proof === 'gap' ? '<p class="muted">Practise how you’ll explain your related experience and what you still need to learn.</p>' : ''}
    <ol class="rehearsal-prompts"><li>When did you handle something similar?</li><li>What did you do yourself, and how did you know it worked?</li><li>What would you do differently in this role?</li></ol>
    <details><summary>Structure a 90-second answer</summary><p class="paragraph">Set the scene briefly, explain what you did, then describe the result and how you measured it.</p></details>
    ${job.submitted ? `<details><summary>CV version sent</summary><p class="paragraph">${escape(job.submitted)}</p></details>` : ''}
    </div>
    <form id="interview-form"><h3>Interview plan</h3><div class="two"><div class="field"><label for="interview-round">Round</label><select id="interview-round" name="round">${options(['Unspecified', 'Recruiter screen', 'Hiring manager', 'Technical', 'Final'], job.round)}</select></div><label class="field">Date<input type="date" name="interviewDate" value="${escape(job.interviewDate)}"></label></div>
      <p class="muted" id="round-prompt">${escape(roundPrompt(job.round))}</p>
      <label class="field">Your practice answer<textarea name="interview" rows="4" placeholder="Write the points you want to say aloud.">${escape(job.interview)}</textarea></label>
      <p class="muted" id="rehearsal-check">Say it aloud. Did you explain what you did yourself, give a result you can support, and connect it to the requirement?</p>
      <label class="field">Practice status<select name="rehearsal" aria-describedby="rehearsal-check">${options(['To practise', 'Needs another pass', 'Rehearsed'], job.rehearsal)}</select></label>
      <label class="field">Questions for the interviewer<textarea name="interviewQuestions" rows="3" placeholder="What do you still need to learn about the role?">${escape(job.interviewQuestions)}</textarea></label>
      <label class="field">Public employee and candidate reports (optional)<textarea name="companyReports" rows="3" maxlength="5000" aria-describedby="company-reports-help" placeholder="Summarise the relevant points and add the source link, role and date.">${escape(job.companyReports)}</textarea></label>
      <p class="muted" id="company-reports-help">These notes are saved with this job and included in the editable practice brief.</p>
      <div class="form-actions">${['Saved', 'Shortlisted', 'Applied'].includes(job.stage) ? '<button type="button" class="button secondary" data-action="mark-interview">Mark interview scheduled</button>' : ''}</div>
    </form></div>
    <section class="subsection"><h3>Mock interview</h3>
      <p class="muted">Prepare a brief for your AI tool. Use voice if your tool supports it.</p>
      <div id="report-matches">${reportMatches(job)}</div>
      <button class="button secondary" data-action="review-practice-brief">Review practice brief</button>
    </section>
  </div>`;
}

function reviewPracticeBrief(job) {
  const { markdown, cvSource } = interviewBrief(job);
  practiceDialog.innerHTML = `<div class="dialog-header"><h2 id="practice-title">Review practice brief</h2>
    <button type="button" class="button icon-button" data-brief-action="close" aria-label="Close">${icon('close')}</button></div>
    <div class="dialog-body">
      <p class="muted">${escape(cvSource)} Remove details you want to keep private, and add any work samples you want to discuss. Edits here apply to this export.</p>
      <label class="field">Practice brief (Markdown)<textarea rows="14" autofocus>${escape(markdown)}</textarea></label>
      <p class="muted">Paste the brief into your AI tool or give it the Markdown file. Start a voice session there if available.</p>
      <p class="muted" role="status"></p>
    </div><div class="dialog-footer">
      <button type="button" class="button secondary" data-brief-action="download">Download Markdown</button>
      <button type="button" class="button primary" data-brief-action="copy">Copy brief</button>
    </div>`;
  practiceDialog.showModal();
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

function roundPrompt(round) {
  return {
    'Recruiter screen': 'Practise why this role interests you. Prepare to discuss your availability and salary range.',
    'Hiring manager': 'Explain a decision you owned and how it helped your team.',
    Technical: 'Explain a trade-off you made and how you checked the result.',
    Final: 'Explain why you want this role and what you would prioritise first.',
  }[round] ?? '';
}

function profileView() {
  const tabs = [['master', 'Content'], ['preview', 'Preview'], ['checks', 'Checks'], ['match', 'Job match'], ['letter', 'Cover letter']];
  const sections = { master: cvEditor, preview: cvPreview, checks: cvChecks, match: jobMatchView, letter: coverLetterView };
  return `${returnToJobCv ? '<button class="button text-button" data-action="back-to-job-cv">← Back to job CV</button>' : ''}
  ${letterOrigin && cvSection === 'letter' ? '<button class="button text-button" data-action="back-from-cover-letter">← Back to application</button>' : ''}
  <header class="page-heading cv-page-heading"><div><h1>My CV</h1></div></header>
  <nav class="tabs cv-tabs" aria-label="CV workspace">${tabs.map(([id, label]) => `<button class="tab${cvSection === id ? ' active' : ''}" data-cv-section="${id}"${cvSection === id ? ' aria-current="page"' : ''}>${label}</button>`).join('')}</nav>
  ${sections[cvSection]()}`;
}

function coverLetterView() {
  const job = state.jobs.find(item => item.id === letterJobId);
  const proof = job && state.profile.achievements.find(item => item.id === job.proof);
  return `<div class="cv-builder cover-workspace">
    <section class="profile-panel"><h2>Cover letter</h2>
      ${state.jobs.length ? `<div class="field"><label for="letter-job">Tracked job</label><select id="letter-job"><option value="">Choose a job</option>${state.jobs.map(item => `<option value="${escape(item.id)}"${job === item ? ' selected' : ''}>${escape(item.role)} · ${escape(item.company)}</option>`).join('')}</select></div>` : '<p class="muted">Save a job to write a letter for it.</p><button class="button secondary" data-view="discover">Find jobs</button>'}
      ${job ? `<form id="cover-notes">
        ${job.requirement ? `<p class="muted"><strong>Requirement</strong> ${escape(job.requirement)}</p>` : ''}
        <label class="field">Why this role?<textarea name="letterWhy" rows="3" maxlength="1600" placeholder="Explain what drew you to this work.">${escape(job.letterWhy)}</textarea></label>
        <label class="field">Relevant experience<textarea name="letterProof" rows="4" maxlength="3000" placeholder="Describe one example and its result.">${escape(job.letterProof)}</textarea></label>
        <div class="form-actions">${proof ? '<button type="button" class="button text-button" data-action="insert-letter-proof">Use selected CV achievement</button>' : ''}<button type="button" class="button secondary" data-action="draft-cover">Draft from my notes</button></div>
      </form>` : ''}
    </section>
    ${job ? `<section class="profile-panel"><h2>${escape(job.role)}</h2><p class="muted">${escape(job.company)}</p>
      <form id="cover-letter-form"><label class="field">Letter draft<textarea name="coverLetter" rows="14" maxlength="12000" placeholder="Write your letter here.">${escape(job.coverLetter)}</textarea></label></form>
      <div class="form-actions"><button type="button" class="button primary" data-action="copy-letter">Copy letter</button></div>
    </section>` : '<section class="match-evidence"><h2>Your letter</h2><p class="muted">Choose a job to add its cover letter.</p></section>'}
  </div>`;
}

function cvEditor() {
  const profile = state.profile;
  const content = profile.cv ?? {};
  const fields = [['name', 'Full name'], ['email', 'Email'], ['phone', 'Phone'], ['location', 'Location'], ['link', 'Portfolio or profile URL'], ['target', 'Target title']];
  return `<div class="cv-builder">
    <div class="profile-panel master-cv">
      <details class="cv-edit-section" open><summary>Contact and profile</summary>
        <div class="two">${fields.map(([id, label]) => `<label class="field">${label}<input data-cv-profile="${id}" maxlength="240" value="${escape(content[id])}"></label>`).join('')}</div>
        <label class="field">Professional summary<textarea data-cv-profile="summary" rows="3" maxlength="3000">${escape(content.summary)}</textarea></label>
      </details>
      ${cvSections.map(section => cvEditorSection(section, content[section.key] ?? [])).join('')}
      <details class="cv-edit-section" ${profile.masterCv || masterCvInput ? 'open' : ''}><summary>Paste an existing CV</summary><form id="master-cv-form">
        <div class="field"><label for="master-cv-text">CV text</label><textarea id="master-cv-text" name="masterCv" rows="7" maxlength="40000" placeholder="Paste your experience, education, and skills.">${escape(masterCvInput ?? profile.masterCv)}</textarea></div>
        <label class="practice-check"><input type="checkbox" data-cv-profile="includePasted"${content.includePasted === false ? '' : ' checked'}> Include pasted text in the CV</label>
      <div class="form-actions"><button class="button primary" type="submit">${returnToJobCv ? 'Save CV and return to job' : 'Save master CV'}</button><span class="saved-local" id="master-cv-status">${!saveFailed && masterCvInput === undefined ? 'Stored in this browser as plain text' : 'Unsaved changes'}</span></div></form>
      </details>
    </div>
    <section class="cv-preview-pane" aria-label="Live CV preview"><div id="cv-preview-paper">${cvPaper()}</div></section>
  </div>
  <div class="cv-extras">
    <details class="profile-panel cv-achievements"><summary>Reusable achievements</summary><p class="muted">Save examples you can use when tailoring or preparing for an interview.</p>
      <ul class="achievement-list">${profile.achievements.map(item => `<li>${escape(item.text)}<button class="button icon-button" aria-label="Remove achievement" data-remove-evidence="${escape(item.id)}">${icon('close')}</button></li>`).join('')}</ul>
      <form id="evidence-form"><label class="field">New achievement<textarea name="text" rows="4" required maxlength="1000"></textarea></label><button class="button secondary" type="submit">Add achievement</button></form>
    </details>
  <details class="profile-panel cv-preferences"><summary>Job preferences</summary><form id="profile-form">
    <label class="field">Target roles<input name="roles" value="${escape(profile.roles)}"></label>
    <label class="field">Location<input name="location" value="${escape(profile.location)}"></label>
    <label class="field">Working language<input name="language" value="${escape(profile.language)}"></label>
    <div class="two"><label class="field">Minimum annual pay (€)<input type="number" min="0" step="1" name="floor" value="${profile.floor || ''}"></label><label class="field">Pay basis<select name="basis">${options(salaryBases.slice(1), profile.basis)}</select></label></div>
    <button class="button secondary" type="submit">Save preferences</button></form></details></div>`;
}

function cvEditorSection(section, entries) {
  return `<details class="cv-edit-section" data-editor-section="${section.key}"${entries.length ? ' open' : ''}>
    <summary>${section.label}</summary>
    ${entries.map((entry, index) => `<fieldset class="cv-entry" data-cv-entry="${escape(entry.id)}"><legend>${section.label} entry ${index + 1}</legend>
      <div class="two">${section.fields.slice(0, 3).map((label, field) => label ? `<label class="field">${label}<input data-cv-field="${cvEntryFields[field]}" maxlength="240" value="${escape(entry[cvEntryFields[field]])}"></label>` : '').join('')}</div>
      <label class="field">${section.fields[3]}<textarea data-cv-field="details" rows="3" maxlength="5000"${['roles', 'projects'].includes(section.key) ? ' placeholder="One achievement per line"' : ''}>${escape(entry.details)}</textarea></label>
      <button class="button text-button" type="button" data-remove-cv-entry="${escape(entry.id)}">Remove entry</button>
    </fieldset>`).join('')}
    <button class="button secondary" type="button" data-add-cv-entry="${section.key}">+ ${section.add}</button>
  </details>`;
}

function cvPaper(doc = cvDocument(state.profile)) {
  const style = state.profile.cvStyle ?? {};
  return `<article class="cv-paper" data-type="${escape(style.type || 'Sans serif')}" data-density="${escape(style.density || 'Standard')}" data-heading="${escape(style.heading || 'Left')}">
    ${doc.name || doc.contacts.length || doc.target ? `<header>${doc.name ? `<h2>${escape(doc.name)}</h2>` : ''}${doc.contacts.length ? `<p class="cv-contact">${escape(doc.contacts.join(' · '))}</p>` : ''}${doc.target ? `<p class="cv-target">${escape(doc.target)}</p>` : ''}</header>` : ''}
    ${doc.summary ? `<p class="cv-body-text">${escape(doc.summary)}</p>` : ''}
    ${doc.sections.map(section => `<section class="cv-paper-section"><h3>${section.label}</h3>
      ${section.entries.map(entry => `<div class="cv-paper-entry"><div class="cv-entry-head"><strong>${escape([entry.title, entry.organisation].filter(value => value?.trim()).join(' · '))}</strong>${entry.dates?.trim() ? `<span>${escape(entry.dates)}</span>` : ''}</div>${entry.details?.trim() ? `<p class="cv-body-text">${escape(entry.details)}</p>` : ''}</div>`).join('')}
      </section>`).join('')}
    ${doc.pasted ? `<p class="cv-body-text cv-pasted">${escape(doc.pasted)}</p>` : ''}
    ${!cvText(doc) ? '<p class="muted">Your CV preview will appear here as you add content.</p>' : ''}
  </article>`;
}

function cvPreview() {
  const style = state.profile.cvStyle ?? {};
  return `<div class="cv-builder cv-preview-view"><section class="profile-panel"><h2>Presentation</h2>
    <label class="field">Typeface<select data-cv-style="type">${options(['Sans serif', 'Serif'], style.type)}</select></label>
    <label class="field">Spacing<select data-cv-style="density">${options(['Standard', 'Compact'], style.density)}</select></label>
    <label class="field">Header alignment<select data-cv-style="heading">${options(['Left', 'Centred'], style.heading)}</select></label>
    <button class="button primary" data-action="print-cv"${cvText(cvDocument(state.profile)) ? '' : ' disabled'}>Print or save PDF</button>
    </section><section class="cv-preview-pane" aria-label="CV print preview" id="cv-preview-paper">${cvPaper()}</section></div>`;
}

function cvChecks() {
  const doc = cvDocument(state.profile);
  const checks = cvContentChecks(doc);
  return `<div class="cv-builder"><section class="profile-panel"><h2>CV checks</h2>
    ${doc.pasted ? '<p class="muted">These checks read the structured sections. Review the pasted text in the preview.</p>' : ''}
    ${checks.length ? `<ul class="cv-checks">${checks.map(check => `<li>${escape(check)}</li>`).join('')}</ul>` : '<p class="muted">The structured CV passes these basic content checks.</p>'}
    <button class="button secondary" data-cv-section="master">Edit CV content</button>
    </section><section class="cv-preview-pane" aria-label="CV preview">${cvPaper()}</section></div>`;
}

function trackedMatchResults() {
  const query = matchQuery.trim().toLowerCase();
  const jobs = state.jobs.filter(job => `${job.role} ${job.company}`.toLowerCase().includes(query));
  if (!state.jobs.length) return '<p class="muted">No tracked jobs yet.</p>';
  if (!jobs.length) return '<p class="muted">No tracked jobs match this search.</p>';
  return jobs.slice(0, 5).map(job => `<button class="match-option" type="button" data-match-job="${escape(job.id)}" aria-pressed="${job.id === matchingJobId}"><strong>${escape(job.role)}</strong><span>${escape(job.company)}</span></button>`).join('')
    + (jobs.length > 5 ? '<p class="muted">Showing the first five. Search by title or company to narrow the list.</p>' : '');
}

function jobMatchView() {
  return `<div class="match-workspace">
    <section class="profile-panel match-inputs" aria-labelledby="job-match-title">
      <h2 id="job-match-title">Choose a job to compare</h2>
      <label class="field">Search tracked jobs<input id="match-search" type="search" value="${escape(matchQuery)}" placeholder="Job title or company"></label>
      <div class="match-options" id="match-options">${trackedMatchResults()}</div>
      <form id="match-form" class="subsection"><h3>Paste a job posting</h3>
        <div class="two"><label class="field">Job title<input name="role" required maxlength="120" value="${escape(matchInput.role)}"></label><label class="field">Company<input name="company" required maxlength="100" value="${escape(matchInput.company)}"></label></div>
        <label class="field">Job description<textarea name="posting" required rows="10" maxlength="40000">${escape(matchInput.posting)}</textarea></label>
        <button class="button primary" type="submit">Compare with my CV</button>
      </form>
    </section>
    <section class="match-evidence" aria-label="Match results" tabindex="-1" id="match-evidence">${matchEvidence()}</section>
  </div>`;
}

function matchEvidence() {
  const job = matchingJobId ? state.jobs.find(item => item.id === matchingJobId) : comparedPosting;
  if (!job) return '<h2>CV evidence</h2><p class="muted">Choose a tracked job or paste a posting to see which skills it shares with your CV.</p>';
  const posting = job.posting?.trim() || job.mustHaves?.trim();
  const draft = job.application?.trim();
  const cv = draft || cvText(cvDocument(state.profile));
  const title = `<h2>${escape(job.role)}</h2><p class="muted">${escape(job.company)}</p>`;
  const tailor = job.id
    ? `<button class="button primary" data-tailor-job="${escape(job.id)}">${draft ? 'Continue tailoring' : 'Tailor CV for this job'}</button>`
    : '<button class="button primary" data-action="save-match-job">Save job and tailor CV</button>';
  if (!cv) return `${title}<p class="muted match-note">Add your master CV to compare it with this posting.</p><button class="button primary" data-cv-section="master">Open master CV</button>`;
  if (!posting) return `${title}<p class="muted match-note">This job has no saved description. Add one in the tracker to compare skills.</p>${tailor}`;
  const matches = compareCvSkills(posting, cv);
  const count = matches.filter(skill => skill.cv).length;
  const basis = draft ? 'Using your draft for this job' : 'Using your master CV';
  return `${title}
    <div class="match-summary"><strong>${matches.length ? `${count} of ${matches.length} detected skills mentioned` : 'No skills detected in the posting'}</strong><p class="muted">${basis}. This comparison covers a set of common skills and tools.</p></div>
    <div class="form-actions">${tailor}</div>
    ${matches.length ? `<ul class="match-skills">${matches.map(skill => `<li><div class="section-line"><strong>${escape(skill.label)}</strong>${pill(skill.cv ? 'In CV text' : 'No CV mention found', skill.cv ? 'green' : 'amber')}</div>
      <dl><dt>Posting</dt><dd>${escape(skill.listing)}</dd>${skill.cv ? `<dt>CV</dt><dd>${escape(skill.cv)}</dd>` : ''}</dl></li>`).join('')}</ul>` : ''}`;
}

function showJobForm(job = {}, tailor = false) {
  const input = (name, label, type = 'text', attrs = '') => `<label class="field">${label}<input name="${name}" type="${type}" value="${escape(job[name])}" ${attrs}></label>`;
  dialog.innerHTML = `<form id="job-form"${tailor ? ' data-tailor="true"' : ''}><div class="dialog-header"><h2 id="dialog-title">${job.id ? 'Edit job' : 'Add a posting'}</h2><button class="button icon-button" type="button" data-action="cancel" aria-label="Close">${icon('close')}</button></div>
    <input type="hidden" name="id" value="${escape(job.id)}">
    <div class="dialog-body">
      <div class="two">${input('role', 'Job title', 'text', 'required maxlength="120"')}${input('company', 'Company', 'text', 'required maxlength="100"')}</div>
      ${input('url', 'Original posting URL', 'url')}
      <div class="two">${input('location', 'Location', 'text', 'required')}${input('language', 'Working language')}</div>
      <div class="two"><label class="field">Work arrangement<select name="arrangement">${options(['Unspecified', 'Hybrid', 'On-site', 'Remote from Germany'], job.arrangement)}</select></label><label class="field">Employment type<select name="employment">${options(['Full-time', 'Part-time', 'Contract', 'Unspecified'], job.employment)}</select></label></div>
      <div class="two"><label class="field">Posting status<select name="open">${options(['Unchecked', 'Listed by employer', 'Verified open', 'Closed'], job.open === 'Verified open' && job.feedId ? 'Listed by employer' : job.open)}</select></label>${input('checked', 'Date checked', 'date')}</div>
      <div class="two">${input('appliedDate', 'Date applied', 'date')}${input('followUp', 'Follow-up date', 'date')}</div>
      <div class="two"><label class="field">Pay evidence<select name="salaryType">${options(salaryTypes, job.salaryType)}</select></label><label class="field">Pay basis<select name="salaryBasis">${options(salaryBases, job.salaryBasis)}</select></label></div>
      <div class="two">${input('salaryMin', 'Annual pay from (€)', 'number', 'min="1" step="1"')}${input('salaryMax', 'Annual pay to (€)', 'number', 'min="1" step="1"')}</div>
      ${input('salaryUrl', 'Pay evidence URL', 'url')}
      <label class="field">Must-haves<textarea name="mustHaves" rows="3">${escape(job.mustHaves)}</textarea></label>
      <label class="field">Job description<textarea name="posting" rows="4" maxlength="40000">${escape(job.posting)}</textarea></label>
      <p id="form-error" class="form-error" role="alert"></p>
    </div><div class="dialog-footer"><button class="button secondary" type="button" data-action="cancel">Cancel</button><button class="button primary" type="submit">Save job</button></div></form>`;
  dialog.showModal();
}

function updateSelected(changes, message) {
  state.jobs = state.jobs.map(job => job.id === selected ? { ...job, ...changes } : job);
  if (filter !== 'All jobs' && changes.stage && changes.stage !== filter) filter = 'All jobs';
  persist(message);
  const formId = document.activeElement?.closest('form')?.id;
  render();
  if (formId) root.querySelector(`#${formId} button[type="submit"]`)?.focus({ preventScroll: true });
}

function saveJob(form) {
  const input = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value).trim()]));
  const problem = message => { form.querySelector('#form-error').textContent = message; };
  if (!input.role || !input.company || !input.location) return problem('Enter a title, company, and location.');
  if ([input.url, input.salaryUrl].some(url => url && !sourceUrl(url))) return problem('Use an HTTP or HTTPS link.');
  const min = Number(input.salaryMin || input.salaryMax) || null;
  const max = Number(input.salaryMax || input.salaryMin) || null;
  if (input.salaryType !== 'Unknown' && (!min || !max || min > max)) return problem('Enter a valid pay amount or range.');
  const switchWorkspace = mode === 'demo' && !input.id;
  const destination = switchWorkspace ? loadWorkspace('personal') : state;
  const current = destination.jobs.find(job => job.id === input.id);
  const job = { ...current, ...input, id: current?.id ?? crypto.randomUUID(), stage: current?.stage ?? 'Saved', salaryMin: input.salaryType === 'Unknown' ? null : min, salaryMax: input.salaryType === 'Unknown' ? null : max };
  if (!current) job.savedDate = today();
  const duplicate = findDuplicate(destination.jobs, job);
  if (duplicate) return problem(`You already saved ${duplicate.role} at ${duplicate.company}.`);
  if (switchWorkspace && !enterWorkspace('personal', destination)) return;
  if (view === 'discover') searchOrigin = searchPosition();
  state.jobs = current ? state.jobs.map(item => item.id === job.id ? job : item) : [job, ...state.jobs];
  selected = job.id;
  view = 'jobs';
  trackerSection = 'jobs';
  mobileDetail = true;
  if (!current) panel = form.dataset.tailor ? 'application' : 'overview';
  filter = 'All jobs';
  query = '';
  if (form.dataset.tailor) {
    matchOrigin = true;
    matchingJobId = job.id;
  }
  dialog.close();
  persist('Job saved');
  render();
  focusSelectedJob();
}

function focusSelectedJob() {
  const focusDetail = searchOrigin || matchOrigin || trackerView === 'table' || narrowScreen.matches;
  const target = focusDetail ? root.querySelector('.role-title h2') : root.querySelector(`[data-job="${CSS.escape(selected ?? '')}"]`);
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
  searchOrigin = searchPosition(button);
  matchOrigin = false;
  view = 'jobs';
  selected = job.id;
  filter = 'All jobs';
  query = '';
  panel = resumePanel(job);
  mobileDetail = true;
  render();
  window.scrollTo(0, 0);
  focusSelectedJob();
}

function backToSearch() {
  const origin = searchOrigin;
  searchOrigin = null;
  mobileDetail = false;
  view = 'discover';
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
  const setup = { query: liveQuery, includeUnconfirmed, filters };
  const name = window.prompt('Name this search', liveQuery.trim() || 'Berlin jobs')?.trim().slice(0, 80);
  if (!name) return;
  const existing = saved.find(search => search.name.toLowerCase() === name.toLowerCase());
  if (existing) Object.assign(existing, setup);
  else saved.push({ id: crypto.randomUUID(), name, ...setup });
  persist('Search saved');
  render();
  root.querySelector('#saved-search').focus();
}

function showJobCv() {
  returnToJobCv = false;
  view = 'jobs';
  render();
  root.querySelector('.tab[data-panel="application"]')?.focus();
}

function updateMatchEvidence() {
  const results = root.querySelector('#match-evidence');
  results.innerHTML = matchEvidence();
  results.focus();
}

function updateCvPreview() {
  const preview = root.querySelector('#cv-preview-paper');
  if (preview) preview.innerHTML = cvPaper();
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
  details.outerHTML = cvEditorSection(section, content[key]);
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
  sheet.innerHTML = cvPaper(doc);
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
    view = nextView;
    returnToJobCv = false;
    searchOrigin = null;
    matchOrigin = false;
    letterOrigin = '';
    if (view === 'profile') cvSection = 'master';
    if (view === 'jobs') trackerSection = 'jobs';
    mobileDetail = false;
    render();
    window.scrollTo(0, 0);
    root.querySelector('#main-content').focus({ preventScroll: true });
    if (view === 'discover' && !Object.values(liveCache).some(currentFeed)) updateLiveFeeds();
    return;
  }
  if (nextCvSection) {
    cvSection = nextCvSection;
    render();
    root.querySelector(`.cv-tabs [data-cv-section="${nextCvSection}"]`)?.focus();
    return;
  }
  if (addCvEntry || removeCvEntry) { updateCvEntries(button, removeCvEntry); return; }
  if (action === 'print-cv') { printCv(); return; }
  if (action === 'print-draft') {
    const job = state.jobs.find(item => item.id === selected);
    if (job?.application?.trim()) printCv({ contacts: [], sections: [], pasted: job.application });
    return;
  }
  if (matchJob) {
    matchingJobId = matchJob;
    root.querySelector('#match-options').innerHTML = trackedMatchResults();
    updateMatchEvidence();
    return;
  }
  if (tailorJob) {
    selected = tailorJob;
    view = 'jobs';
    panel = 'application';
    filter = 'All jobs';
    query = '';
    searchOrigin = null;
    matchOrigin = true;
    mobileDetail = true;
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
    if (liveOption) liveSelected = liveOption;
    liveDetailOpen = Boolean(liveOption);
    showLiveFilterResults();
    const active = narrowScreen.matches && liveDetailOpen
      ? root.querySelector('.live-detail > h3') : root.querySelector('[data-live-option][aria-pressed="true"]');
    active?.focus();
    return;
  }
  if (action === 'clear-live-filters') {
    liveFilters = {};
    includeUnconfirmed = false;
    liveDetailOpen = false;
    render();
    root.querySelector('#live-query').focus();
    return;
  }
  if (action === 'save-search') { saveSearch(); return; }
  if (nextTrackerSection || nextTrackerView || sortJob) {
    if (nextTrackerSection) { trackerSection = nextTrackerSection; directoryOpen = false; }
    if (nextTrackerView) trackerView = nextTrackerView;
    if (sortJob) trackerSort = { key: sortJob, ascending: trackerSort.key === sortJob ? !trackerSort.ascending : sortJob !== 'salaryMax' };
    render();
    const selector = nextTrackerSection ? `[data-tracker-section="${nextTrackerSection}"]` : nextTrackerView ? `[data-tracker-view="${nextTrackerView}"]` : `[data-sort-job="${sortJob}"]`;
    root.querySelector(selector)?.focus();
    return;
  }
  if (action === 'add-directory' || action === 'cancel-directory') {
    directoryOpen = action === 'add-directory';
    render();
    root.querySelector(directoryOpen ? '#directory-form [name="name"]' : '[data-action="add-directory"]')?.focus();
    return;
  }
  if (stageFilter) { filter = stageFilter; selectVisibleJob(); render(); root.querySelector(`[data-stage-filter="${stageFilter}"]`)?.focus(); return; }
  if (job) {
    trackerBackSection = trackerSection;
    if (trackerSection !== 'jobs') { trackerSection = 'jobs'; filter = 'All jobs'; query = ''; }
    selected = job;
    panel = resumePanel(state.jobs.find(item => item.id === selected));
    mobileDetail = true;
    render();
    focusSelectedJob();
    return;
  }
  if (nextPanel) { panel = nextPanel; render(); root.querySelector(`.tab[data-panel="${nextPanel}"]`)?.focus(); return; }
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
  if (action === 'add' || action === 'edit') showJobForm(action === 'edit' ? state.jobs.find(item => item.id === selected) : {});
  if (action === 'review-practice-brief') {
    const currentJob = state.jobs.find(item => item.id === selected);
    if (currentJob) reviewPracticeBrief(currentJob);
    return;
  }
  if (action === 'cancel') dialog.close();
  if (action === 'export') exportCsv();
  if (action === 'mark-applied' || action === 'mark-interview') {
    const applied = action === 'mark-applied';
    const currentJob = state.jobs.find(item => item.id === selected);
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
    view = 'jobs';
    render();
    root.querySelector('#main-content').focus();
  }
  if (action === 'back-to-list') {
    mobileDetail = false;
    trackerSection = trackerBackSection;
    trackerBackSection = 'jobs';
    render();
    root.querySelector(`[data-job="${CSS.escape(selected ?? '')}"]`)?.focus();
  }
  if (action === 'back-to-results') { backToSearch(); return; }
  if (action === 'back-to-match') {
    matchOrigin = false;
    view = 'profile';
    cvSection = 'match';
    render();
    root.querySelector('.cv-tabs [data-cv-section="match"]').focus();
    return;
  }
  if (action === 'open-cover-letter') {
    letterJobId = selected;
    letterOrigin = selected;
    view = 'profile';
    cvSection = 'letter';
    render();
    window.scrollTo(0, 0);
    root.querySelector('#letter-job')?.focus();
    return;
  }
  if (action === 'back-from-cover-letter') {
    selected = letterOrigin;
    letterOrigin = '';
    view = 'jobs';
    panel = 'apply';
    render();
    root.querySelector('.tab[data-panel="apply"]')?.focus();
    return;
  }
  if (action === 'insert-letter-proof') {
    const jobForLetter = state.jobs.find(item => item.id === letterJobId);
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
    const jobForLetter = state.jobs.find(item => item.id === letterJobId);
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
  if (action === 'save-match-job' && comparedPosting) {
    showJobForm({ ...comparedPosting, location: state.profile.location || '' }, true);
    return;
  }
  if (action === 'open-master-cv') {
    view = 'profile';
    cvSection = 'master';
    returnToJobCv = true;
    render();
    root.querySelector('#master-cv-form textarea')?.focus();
    return;
  }
  if (action === 'back-to-job-cv') { showJobCv(); return; }
  if (action === 'use-master-cv' || action === 'record-cv-draft') {
    const field = root.querySelector(action === 'use-master-cv' ? '#application-form textarea[name="application"]' : '#submitted-form textarea');
    const currentJob = state.jobs.find(item => item.id === selected);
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
    const draft = field?.value ?? state.jobs.find(item => item.id === selected)?.application ?? '';
    if (!draft.trim()) { field?.focus(); return toast('Write a CV bullet first.'); }
    try { await navigator.clipboard.writeText(draft); toast('Draft copied'); }
    catch {
      if (!field) { panel = 'application'; render(); }
      const editor = root.querySelector('#application-form textarea[name=application]');
      if (editor instanceof HTMLTextAreaElement) editor.select();
      toast('Draft selected. Use your keyboard to copy it.');
    }
  }
});

function enterWorkspace(workspace, data = loadWorkspace(workspace)) {
  if (dirty && damaged.has(mode)) {
    if (!window.confirm('Saving is paused. Discard unsaved edits and switch workspace?')) return false;
    clearTimeout(saveTimer);
    saveTimer = undefined;
    dirty = saveFailed = false;
    notice.classList.remove('visible');
  } else if (!flushChanges()) return false;
  mode = workspace;
  state = data;
  selected = state.jobs[0]?.id;
  filter = 'All jobs';
  query = '';
  panel = 'overview';
  searchOrigin = null;
  returnToJobCv = false;
  matchOrigin = false;
  matchQuery = '';
  matchInput = {};
  matchingJobId = '';
  comparedPosting = undefined;
  letterJobId = '';
  letterOrigin = '';
  trackerSection = 'jobs';
  masterCvInput = undefined;
  mobileDetail = false;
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
      searchRole = value('role');
      searchCity = value('city');
      openSearchSites = true;
      render();
      root.querySelector('.source-list')?.querySelector('a')?.focus();
      break;
    case 'job-form': saveJob(form); break;
    case 'directory-form': {
      const name = value('name');
      if (!name) return toast('Enter a name.');
      const key = trackerSection;
      const entries = state[key] ??= [];
      const entry = { name, company: value('company'), email: value('email'), url: value('url'), notes: value('notes') };
      if (entry.url && !sourceUrl(entry.url)) return toast('Enter an HTTP or HTTPS website.');
      const existing = entries.find(item => item.name.toLowerCase() === name.toLowerCase()
        && (key === 'companies' || (item.company === entry.company && item.email === entry.email && item.notes === entry.notes)));
      if (existing && key === 'people') return toast('This contact is already saved.');
      if (existing) Object.assign(existing, entry);
      else entries.push(entry);
      directoryOpen = false;
      persist('Saved in your tracker');
      render();
      root.querySelector('.directory-panel')?.querySelector('button')?.focus();
      break;
    }
    case 'match-form':
      if (!value('role') || !value('company') || !value('posting')) return toast('Enter a job title, company, and description.');
      comparedPosting = { role: value('role'), company: value('company'), posting: value('posting') };
      matchingJobId = '';
      root.querySelector('#match-options').innerHTML = trackedMatchResults();
      updateMatchEvidence();
      break;
    case 'master-cv-form':
      state.profile.masterCv = value('masterCv');
      if (!persist('Master CV saved')) return;
      masterCvInput = undefined;
      form.querySelector('#master-cv-status').textContent = 'Stored in this browser as plain text';
      if (returnToJobCv) showJobCv();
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
  if (!visibleJobs().some(job => job.id === selected)) { selected = visibleJobs()[0]?.id; panel = 'overview'; }
}

function updateList() {
  selectVisibleJob();
  root.querySelector('#job-list').innerHTML = trackerView === 'table' ? trackerTable() : listItems();
  const detail = root.querySelector('#role-detail');
  if (detail) detail.innerHTML = detailView();
}

root.addEventListener('input', event => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
  if (field.id === 'job-search') { query = field.value; return updateList(); }
  if (field.id === 'live-query') { liveQuery = field.value; liveDetailOpen = false; return showLiveFilterResults(); }
  const checked = field instanceof HTMLInputElement && field.checked;
  if (['cover-notes', 'cover-letter-form'].includes(field.form?.id)) {
    const jobForLetter = state.jobs.find(item => item.id === letterJobId);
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
    matchQuery = field.value;
    root.querySelector('#match-options').innerHTML = trackedMatchResults();
    return;
  }
  if (field.form?.id === 'match-form') {
    matchInput[field.name] = field.value;
    return;
  }
  if (field.name === 'masterCv') {
    masterCvInput = field.value === (state.profile.masterCv ?? '') ? undefined : field.value;
    root.querySelector('#master-cv-status').textContent = !saveFailed && masterCvInput === undefined ? 'Stored in this browser as plain text' : 'Unsaved changes';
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
  const job = state.jobs.find(item => item.id === selected);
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
    root.querySelector('#round-prompt').textContent = roundPrompt(field.value);
    root.querySelector('#report-matches').innerHTML = reportMatches(job);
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
    letterJobId = field.value;
    render();
    document.getElementById('letter-job').focus();
  }
  if (field.form?.id === 'live-filter-form') {
    liveFilters = readLiveFilters(field.form);
    includeUnconfirmed = field.form.querySelector('#live-unconfirmed:checked') !== null;
    advancedFiltersOpen = field.form.querySelector('.advanced-filters').hasAttribute('open');
    liveDetailOpen = false;
    showLiveFilterResults();
  }
  if (field.id === 'saved-search') {
    const saved = state.savedSearches?.find(search => search.id === field.value);
    if (saved) {
      liveQuery = saved.query;
      liveFilters = saved.filters;
      includeUnconfirmed = saved.includeUnconfirmed;
      liveDetailOpen = false;
      render();
      const chooser = root.querySelector('#saved-search');
      if (!(chooser instanceof HTMLSelectElement)) return;
      chooser.value = saved.id;
      chooser.focus();
    }
  }
  if (field.id === 'job-stage') {
    const job = state.jobs.find(item => item.id === selected);
    const stage = field.value;
    updateSelected(stage === 'Applied' && !job.appliedDate ? { stage, appliedDate: today() } : { stage }, 'Job stage updated');
    document.getElementById('job-stage')?.focus({ preventScroll: true });
  }
});

render();
