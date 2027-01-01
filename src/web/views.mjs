import { hostedTailoring, tailoringNotice } from '../domain/rewrite.mjs';
import { contactDefaults } from './rehearsal.mjs';
import { transferButton } from './transfer.mjs';
import { isAutoScout } from '../domain/matchmappe.mjs';
import { basicAnswers, scopedAnswers, posting, answerFor } from '../domain/answers.mjs';
import { visibleJobs, filteredLiveRows, currentFeed } from './session.mjs';
import { coverLetter, letterNotes, tailorCv, impactQuestion, compareCvSkills, companyReportMatches, cvContentChecks, cvDetailLines, cvDocument, cvEntryFields, cvSections, cvText, findDuplicate, interviewBrief, money, payCheck, salaryBases, salaryLabel, salaryTypes, screeningChecks, searchSources, sourceUrl, stages } from '../domain/matchmappe.mjs';
import { engineeringQuery, languageLabels } from '../domain/listings.mjs';
import { questionFor, isPreference, nextQuestion } from '../domain/qualifications.mjs';
import { employmentOptions, suggestedRoles } from '../domain/recommendations.mjs';
import { feeds } from './live.mjs';
import { reviewSummary } from './comparison.mjs';

export function refreshEmployers(section) {
  let previous = '';
  for (const field of section.querySelectorAll('[data-cv-field="organisation"]')) {
    const heading = field.closest('fieldset').previousElementSibling;
    if (!heading?.classList.contains('cv-employer')) return;
    heading.hidden = !field.value || field.value === previous;
    heading.textContent = previous = field.value;
  }
}

export function claimStatus(job) {
  if (!job.application?.trim()) return 'Add a draft to review your claims.';
  return job.claimChecked === true ? 'Claims reviewed' : 'Draft needs review';
}

// Keep straight strokes on the pixel grid at the native 18px size.
const icons = {
  'welcome': '<path d="M2 8l7-6 7 6M4 7v9h4v-5h2v5h4V7"/>',
  'profile': '<path d="M4 2h7l4 4v10H4zM10 2v5h5M7 10h5m-5 3h3"/>',
  'jobs': '<rect x="2" y="3" width="14" height="12" rx="2"/><path d="M7 3v12m4-12v12"/>',
  'plus': '<path d="M9 3v12M3 9h12"/>',
  'external-link': '<path d="M11 2h5v5m0-5-8 8M7 4H4a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3"/>',
  'close': '<path d="M4 4l10 10M14 4 4 14"/>',
  'arrow-left': '<path d="M16 9H2m5-5L2 9l5 5"/>',
  'arrow-right': '<path d="M2 9h14m-5-5 5 5-5 5"/>',
  'sort-up': '<path d="M9 15V3m-5 5 5-5 5 5"/>',
  'sort-down': '<path d="M9 3v12m-5-5 5 5 5-5"/>',
  'search': '<circle cx="8" cy="8" r="5"/><path d="m12 12 4 4"/>',
  'filters': '<path d="M2 5h2m4 0h8M2 13h8m4 0h2"/><circle cx="6" cy="5" r="2"/><circle cx="12" cy="13" r="2"/>',
};

const escape = (value = '') => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const icon = name => `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const option = (value, current) => `<option${value === current ? ' selected' : ''}>${escape(value)}</option>`;
const options = (values, current) => values.map(value => option(value, current)).join('');
const pill = (text, tone = 'neutral') => `<span class="pill ${tone}">${escape(text)}</span>`;

const stageOrder = ['Interview', 'Applied', 'Shortlisted', 'Saved', 'Passed'];
const columns = [
  ['stage', 'Stage', 'By stage', 'Reverse stage order'],
  ['role', 'Job', 'Job, A to Z', 'Job, Z to A'],
  ['company', 'Company', 'Company, A to Z', 'Company, Z to A'],
  ['salaryMax', 'Salary', 'Lowest pay first', 'Highest pay first'],
  ['savedDate', 'Saved', 'Oldest first', 'Newest first'],
  ['appliedDate', 'Applied', 'First applied', 'Last applied'],
  ['followUp', 'Follow-up', 'Earliest follow-up', 'Latest follow-up'],
];

const postedDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Europe/Berlin' });

// Keep the candidate's text and the posting excerpts together wherever a role is reviewed.
export function keywordCoverage(job, cv, draft = false) {
  const posting = [job.mustHaves, job.posting].filter(Boolean).join('\n').trim();
  if (!cv.trim()) return '';
  if (!posting) return job.id ? '<p class="muted">Add a job description in Edit job to check keyword coverage.</p>' : '';
  const terms = compareCvSkills(posting, cv);
  if (!terms.length) return '<p class="muted">No recognised skill keywords in this posting.</p>';
  const found = terms.filter(skill => skill.cv);
  const missing = terms.filter(skill => !skill.cv);
  return `<details class="keyword-coverage"><summary>CV keyword match · ${found.length} of ${terms.length}</summary>
    <p class="muted">${draft ? 'Job draft' : 'Master CV'} compared with the posting. A mention alone doesn’t establish proficiency.</p>
    ${[...missing, ...found].map(skill => `<details><summary>${escape(skill.label)} · ${skill.cv ? 'In CV' : 'Check'}</summary>
      <p>Posting · ${escape(skill.listing)}</p>${skill.cv ? `<p>CV · ${escape(skill.cv)}</p>` : ''}</details>`).join('')}
  </details>`;
}

export function createViews(ui, state, mode, damaged, saveFailed, waiting = false, fallback = false, readable = true) {
  function navButton(id, label) {
    return `<button class="nav-button ${ui.view === id ? 'current' : ''}" data-view="${id}"${ui.view === id ? ' aria-current="page"' : ''}>${icon(id === 'discover' ? 'search' : id)}${label}</button>`;
  }

  function welcome() {
    return `<header class="welcome-header">
      <button class="wordmark" data-view="welcome">Matchmappe</button>
      <nav aria-label="Workspace">
        ${ui.view === 'preferences' ? '<button data-view="profile">My CV</button><button data-view="discover">Find jobs</button>' :
          '<button class="how-link" data-action="how">How it works</button><button class="workspace-link" data-action="workspace">Open workspace <span aria-hidden="true">→</span></button>'}
      </nav>
    </header>
    <main id="main-content" tabindex="-1" class="welcome">
      ${ui.view==='preferences' ? `<section class="welcome-preferences">
        <p class="welcome-label">CV saved in this browser</p>
        <h1>What work are you looking for?</h1>
        ${recommendationForm(true)}
      </section>` : `<section class="welcome-hero">
        <div class="welcome-copy">
          <h1>Find relevant jobs.<br>Get tailored applications.</h1>
          <p>Use one CV to search jobs in Germany. Review each tailored draft and choose what to keep.</p>
          <div class="form-actions">
            <button class="button primary" data-action="import-cv">Start with my CV ${icon('arrow-right')}</button>
            <button class="button text-button" data-action="demo">Try the example</button>
          </div>
          <small>No account needed. CV import starts on this device.</small>
          ${transferButton(globalThis.location?.origin, true)}
        </div>
        <aside class="welcome-example" aria-label="Example of CV tailoring">
          <div class="welcome-paper">
            <div class="welcome-label">Fictional example</div>
            <h2>Analytics Engineer</h2>
            <dl>
              <dt>Original CV</dt>
              <dd>Built SQL data models and dashboards.</dd>
              <dt>Tailored CV · Candidate confirmed the addition</dt>
              <dd>Built SQL data models and dashboards <mark>used by four operations teams to review weekly performance.</mark></dd>
            </dl>
            <details><summary>Where did the extra detail come from?</summary>
              <p>Linden Market asks for SQL modelling and experience with business teams.</p>
              <p>The candidate added “Four operations teams used them to review weekly performance.”</p>
            </details>
          </div>
        </aside>
      </section>
      <section class="welcome-steps" tabindex="-1" aria-label="How Matchmappe works">
        <div><h2>${icon('search')} Find</h2><p>Search jobs in Germany across employer sites, or <button class="posting-link" data-action="add">add a posting</button> you already have.</p></div>
        <div><h2>${icon('profile')} Prepare</h2><p>Reuse your experience to tailor a CV and cover letter for each role.</p></div>
        <div><h2>${icon('jobs')} Apply</h2><p>Check your draft, finish on the employer’s site and track what happens next.</p></div>
      </section>`}
    </main>`;
  }

  function render() {
    const onboarding=ui.view==='welcome' || ui.view==='preferences';
    return `
      ${waiting ? '<p role="status">Read-only. Another tab is editing this workspace. Editing resumes here when it closes.</p>' : fallback ? '<p role="status">Tab locking is unavailable. Use one tab to avoid simultaneous saves.</p>' : ''}
      ${damaged ? `<div role="alert">
        ${readable ? `Some records could not be loaded. Saving is paused to protect the original data.
          <button data-action="download-original">Download the original data</button>
          <button data-action="continue-recovery">Continue with the recovered records</button>
          <span id="recovery-error"></span>`
          : 'Saving is paused because Matchmappe could not read the original data from browser storage. Check storage access and reload.'}
      </div>` : ''}
      <div class="${onboarding?'welcome-layout':'layout'}">
        <a class="skip-link" href="#main-content">Skip to content</a>
        ${onboarding ? welcome() : `<header class="masthead"><div class="masthead-inner">
          <button class="brand" data-view="welcome">Matchmappe</button>
          <button class="about-link" data-view="welcome">About<span> Matchmappe</span></button>
          <nav aria-label="Workspace" class="navigation">
            ${navButton('discover', 'Find jobs')}
            ${navButton('jobs', 'Tracker')}
            ${navButton('profile', 'My CV')}
          </nav>
        </div></header>
        <main class="main ${ui.view === 'discover' ? 'find-main' : ''}${ui.view === 'jobs' && ui.mobileDetail ? ' tracker-detail' : ''}${ui.view === 'jobs' && (ui.searchOrigin || ui.matchOrigin) ? ' search-job-main' : ''}" id="main-content" tabindex="-1">
          ${mode === 'demo' ? `<div class="workspace-note">
            <button type="button" class="button secondary" data-action="personal">${icon('arrow-left')} ${ui.exampleFromHome ? 'Back to home' : 'Back to my tracker'}</button>
            <span>Fictional example</span>
            <button type="button" class="button text-button" data-action="use-own">Use my CV</button>
          </div>` : ''}
          ${ui.view === 'jobs' ? jobsView() : ui.view === 'discover' ? discoveryView() : profileView()}
          ${mode === 'personal' && ui.view === 'jobs' ? '<footer class="workspace-footer">Browser storage only</footer>' : ''}
        </main>`}
      </div>`;
  }

  function discoveryView() {
    const roles = filteredLiveRows(ui, state.profile);
    const role = ui.searchRole || state.profile.roles.split(',')[0].trim();
    const city = ui.searchCity || state.profile.location || 'Berlin';
    return `<header class="page-heading"><h1>${ui.recommendationSetup ? 'Match my CV' : 'Find jobs'}</h1>
      <button class="button secondary" data-action="add">${icon('plus')} Add a posting</button></header>
      <section class="live-panel" aria-label="Germany jobs from ${feeds.length} employers">
        ${ui.recommendationSetup ? recommendationForm() : ''}
        <div class="job-search-content"${ui.recommendationSetup ? ' hidden' : ''}>
        ${ui.recommendation ? recommendationControls(roles.length) :
          `<div class="cv-search-start">${cvSearchAction()}</div>${searchControls(roles.length)}`}
        <div id="live-list">${liveList(roles)}</div>
        <details class="feed-checks">${feedChecks()}</details>
        </div>
      </section>
      <details class="other-searches"${ui.openSearchSites ? ' open' : ''}>
        <summary>Search other job sites</summary><form id="search-form" class="two">
          <label class="field">Job title<input name="role" value="${escape(role)}" required></label>
          <label class="field">City<input name="city" value="${escape(city)}" required></label>
          <button type="submit" class="button secondary">Update search links</button>
        </form>
        ${role ? `<div class="source-list">${searchSources(role, city).map(item => `<a href="${escape(item.url)}" target="_blank" rel="noopener noreferrer"><span><strong>${escape(item.name)}</strong><small>${escape(item.detail)}</small></span>${icon('external-link')}</a>`).join('')}</div>` : ''}
      </details>`;
  }

  function cvSearchAction(inEditor = false) {
    const ready = Boolean(cvText(cvDocument(state.profile)).trim());
    const match = '<button class="button primary" data-action="setup-recommendations">Find jobs from your CV</button>';
    if (inEditor) return `<div id="cv-next"${ready ? '' : ' hidden'}>${match}</div>`;
    return ready ? match : '<button class="button secondary" data-view="profile">Add a CV to match jobs</button>';
  }

  function recommendationForm(firstSearch = false) {
    const selected = ui.recommendation;
    const roles = selected?.roles ?? suggestedRoles(state.profile);
    return `<form id="recommendation-form" class="profile-panel">
      ${firstSearch ? '' : '<h2 id="recommendation-heading" tabindex="-1">Search preferences</h2>'}
      <p class="muted">${firstSearch ? 'Check your target roles. Leave the other options open to search across Germany.' : 'Confirm your target roles to see matches. Your CV stays on this device.'}</p>
      <label class="field">Target roles (separate with commas)
        <textarea name="roles" required rows="2" maxlength="300" placeholder="e.g. Embedded systems, Test engineering">${escape(roles.join(', ').slice(0, 300))}</textarea>
      </label>
      <div class="two">
        <label class="field">Location in Germany
          <input name="location" maxlength="100" value="${escape(selected?.location)}" placeholder="All Germany">
        </label>
        <label class="field">Employment type
          <select name="employment" required>${employmentOptions.map(option =>
            `<option value="${option}"${option === (selected?.employment ?? 'Any employment type') ? ' selected' : ''}>${['Full-time', 'Part-time'].includes(option) ? option + ' job' : option}</option>`).join('')}</select>
        </label>
      </div>
      <div class="form-actions"><button type="submit" class="button primary">Find matching jobs</button>
        ${firstSearch ? '<button type="button" class="button text-button" data-view="profile">Edit my CV instead</button>' : '<button type="button" class="button text-button" data-action="dismiss-recommendation-setup">Close</button>'}</div>
    </form>`;
  }

  function recommendationControls(count) {
    const { roles, location, employment } = ui.recommendation;
    return `<h2 id="recommendation-results" tabindex="-1">CV matches</h2>
      <p class="muted">${escape([...roles, location || 'Across Germany', employment].join(' · '))}</p>
      <div class="search-tools">
        <div id="live-status" role="status" aria-live="polite">${liveStatus(count)}</div>
        <button class="button text-button" data-action="setup-recommendations">Edit preferences</button>
        <button class="button text-button" data-action="clear-recommendations">Browse all jobs</button>
        <button class="button text-button" data-action="refresh-live" aria-disabled="${ui.liveLoading}">${ui.liveLoading ? 'Checking employers…' : 'Refresh listings'}</button>
      </div>`;
  }

  function searchControls(count) {
    const field = (name, label, values) => `<label class="field"><span>${label}</span><select name="${name}">${values.map(([value, text]) => `<option value="${value}"${ui.liveFilters[name] === value ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`;
    const saved = state.savedSearches ?? [];
    return `<form id="live-filter-form">
      <div class="search-strip">
        <label class="live-search-box">${icon('search')}<span class="sr-only">Job title, company, location or skill</span><input id="live-query" type="search" value="${escape(ui.liveQuery)}" placeholder="Job title, company, location or skill"></label>
      <div class="quick-filters">
        ${field('segment','Sector',[['','All sectors'],['retail','All store roles'], ...[...new Set(feeds.filter(f=>'segment' in f).map(f=>f.segment))].map(s=>[s,s])])}
        ${field('employment','Working time',[['','Any hours'],['Full-time','Full-time'],['Part-time','Part-time'],['Unspecified','Not specified']])}
        ${field('language','Language evidence',[['','Any language'],['confirmed','English indicated'],['german-required','German indicated'],['unknown','Unclear']])}
        ${field('sort', 'Sort', [['newest', 'Newest first'], ['students', 'Students first'], ['highest', 'Highest salary first'], ['lowest', 'Lowest salary first']])}
        ${field('days', 'Date posted', [['', 'Any date'], ['1', 'Past day'], ['7', 'Past week'], ['14', 'Past two weeks'], ['30', 'Past month']])}
        <label class="field"><span>Salary range reaches (€ / year)</span><input name="salary" type="number" min="0" step="1000" value="${escape(ui.liveFilters.salary)}" placeholder="e.g. 85000"></label>
      </div>
        <button type="button" data-action="filters" aria-expanded="${ui.filtersOpen}" aria-controls="extra-filters">
          ${icon('filters')}<span class="desktop-label">All filters</span><span class="phone-only">Filter</span>
        </button>
      </div>
      <div class="advanced-filters" id="extra-filters">
        <label class="live-option"><input name="withDescription" type="checkbox"${ui.liveFilters.withDescription ? ' checked' : ''}> With job description</label>
        <label class="live-option"><input name="disclosed" type="checkbox"${ui.liveFilters.disclosed ? ' checked' : ''}> Salary listed</label>
        <fieldset class="search-arrangements"><legend>Workplace</legend>${['On-site', 'Hybrid', 'Remote from Germany'].map(value => `<label class="live-option"><input type="checkbox" name="arrangements" value="${value}"${ui.liveFilters.arrangements?.includes(value) ? ' checked' : ''}> ${value}</label>`).join('')}</fieldset>
        <div class="joined"><div class="two">
          <label class="field">Company<input name="company" value="${escape(ui.liveFilters.company)}"></label>
          ${field('ats', 'Application platform', [['', 'Any'], ...[...new Set(feeds.map(feed => feed.ats))].map(ats => [ats, ats])])}
          ${field('student', 'Student opportunities', [['', 'All jobs'], ['Internship', 'Internship'], ['Working student', 'Working student']])}
          <label class="field">Contract contains<input name="contract" value="${escape(ui.liveFilters.contract)}" placeholder="e.g. CDI"></label>
          <label class="field">Include terms<input name="include" placeholder="Comma-separated" value="${escape(ui.liveFilters.include)}"></label>
          <label class="field">Exclude terms<input name="exclude" placeholder="Comma-separated" value="${escape(ui.liveFilters.exclude)}"></label>
        </div></div>
        <label class="live-option"><input id="live-unconfirmed" type="checkbox" ${ui.includeUnconfirmed ? 'checked' : ''}> Include English postings with unclear working language</label>
        <button type="button" class="button primary phone-only mobile-results" data-action="filters">Show results</button>
      </div>
    </form>
    <div class="search-tools">
      <div id="live-status" role="status" aria-live="polite">${liveStatus(count)}</div>
      <button class="button text-button" data-action="refresh-live" aria-disabled="${ui.liveLoading}">${ui.liveLoading ? 'Checking employers…' : 'Refresh listings'}</button>
      <button class="button text-button" data-action="clear-live-filters">Clear filters</button>
      <button class="button text-button" data-action="save-search">Save search</button>
      ${saved.length ? `<label class="field select-saved"><span class="sr-only">Saved searches</span><select id="saved-search"><option value="">Choose a search</option>${saved.map(item => `<option value="${escape(item.id)}">${escape(item.name)}</option>`).join('')}</select></label>` : ''}
    </div>`;
  }

  function liveStatus(count = 0) {
    const entries = Object.values(ui.liveCache);
    const boardCount = entries.length || feeds.length;
    const checked = entries.filter(currentFeed).length;
    const unavailable = entries.filter(entry => entry.error).length;
    const stale = entries.filter(entry => !currentFeed(entry) && entry.jobs?.length).length;
    if (ui.liveLoading || !entries.length) return `<p class="muted">Checking ${feeds.length} employers…</p>`;
    if (!checked && !stale) return `<p class="muted">${unavailable === boardCount ? 'Couldn’t reach any employers. Try refreshing.' : 'Listings are out of date. Refresh to check them again.'}</p>`;
    const hint = !ui.recommendation && engineeringQuery.test(ui.liveQuery) ? ' Includes related terms such as embedded systems, firmware and semiconductors in job descriptions.' : '';
    const total = ui.recommendation ? '' : count.toLocaleString('en') + (count === 1 ? ' job, ' : ' jobs, ');
    return `<p class="muted">${total}${checked} of ${boardCount} boards checked in the last hour${stale ? `, ${stale} showing older listings` : ''}${unavailable ? `, ${unavailable} unavailable` : ''}.${hint}</p>`;
  }

  function formatPosted(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) || !value ? '' : postedDate.format(date);
  }

  function checkLibrary() {
    const answers = { ...state.profile.qualifications, ...ui.temporaryChecks };
    const rows = Object.entries(answers).map(([key, answer]) => `<li>${escape(questionFor(key) + (key.includes(' ') ? " " + key : ""))}
      <strong>${escape(answer === 'Skip' ? 'Skipped' : answer)}</strong>
      · ${key in ui.temporaryChecks ? 'This session' : saveFailed ? 'Save pending' : 'Saved on this device'}
      <button type="button" class="button text-button" data-forget-check="${escape(key)}">Forget</button></li>`);
    return rows.length ? `<details class="profile-panel"><summary>Shortlist answers (${rows.length})</summary>
      <p>Forget an answer to be asked again. These answers stay separate from applications.</p>
      <ul>${rows.join('')}</ul></details>` : '';
  }

  function compareControls() {
    if (typeof Worker==='undefined' || location.hash !== '#matcher-lab' || !['localhost','127.0.0.1','[::1]'].includes(location.hostname)) return '';
    const c = ui.comparison;
    if (!c) return `<button class="button secondary" data-action="compare" ${ui.liveLoading?'disabled':''}>Compare with experimental v2</button>
      ${document.querySelector('meta[name="managed-index"]') ? `<button class="button secondary" data-action="managed" ${ui.liveLoading?'disabled':''}>Explore 8 goals · Limited pilot</button>` : ''}
      ${document.querySelector('meta[name="semantic-discovery"]') ? `<details class="matcher-test"><summary>Try a personal goal · Experimental</summary>
      <label>What work would you like to do?
        <textarea data-personal-goal maxlength="500" rows="3" placeholder="Describe the work in your own words">${escape(ui.recommendation.roles.join(', '))}</textarea>
      </label>
      <label><input type="checkbox" data-use-history checked> Include my CV in the ranking</label>
      <p>Your goal selects jobs. CV experience can refine their order. Location and employment filters still apply. The model runs on this device and downloads about 153 MB the first time.</p>
      <button class="button secondary" data-action="semantic" ${ui.liveLoading?'disabled':''}>Compare with Standard</button></details>` : ''}`;
    if(c.goals?.length) return `<section class="matcher-test"><h3>Choose a work goal</h3>
      <p>Limited pilot · 8 preset goals across selected full-time jobs in Berlin. Your chosen goal determines the ranking. This pilot does not provide personalized CV matching.</p>
      <div class="form-actions">${c.goals.map((goal,i)=>`<button class="button secondary" data-goal="${i}">${escape(goal)}</button>`).join('')}
      <button class="button text-button" data-action="end-comparison">Cancel</button></div></section>`;
    if (!c.rows) return `<p role="status"><span data-progress>${escape(c.progress)}</span> <button class="button text-button" data-action="end-comparison">Cancel</button></p>`;
    return `<section class="matcher-test" aria-label="Compare matchers">
      <div class="form-actions">${['standard','trial'].map(engine=>
        `<button class="button secondary" data-engine="${engine}" aria-pressed="${engine===c.active}">
          ${engine==='standard'?'Standard':c.managed?'Experimental · Mistral Embed':c.semantic?'Experimental · E5 + duties':'Experimental v2'} <small data-clock="${engine}">${reviewSummary(c,engine)}</small></button>`).join('')}
        <button class="button text-button" data-action="timer">${c.started==null?'Start timer':'Pause timer'}</button>
        <button class="button text-button" data-action="end-comparison">End comparison</button></div>
      ${c.semantic && c.active==='trial'?'<p>Ranked by similarity. Check the requirements and who performs the work. These suggestions do not establish eligibility.</p>':''}
      ${c.managed && c.active==='trial'?`<p>Limited pilot · ${c.count} jobs compared using your selected goal. Your CV does not affect the ranking. Check the duties and qualifications.</p>`:''}
      <p class="muted">Time each review and mark jobs worth pursuing. Timing pauses when you switch matchers or hide this tab. Refreshing or leaving clears the comparison. Nothing is uploaded.</p>
    </section>`;
  }

  function liveList(roles) {
    if (!ui.recommendation) return resultList(roles);
    const subset = group => roles.filter(job => job.recommendation.group === group);
    const groups = ['Shortlist', 'Adjacent', 'Conflicts', 'Set aside'].filter(group =>
      group === 'Shortlist' || subset(group).length);
    const active = groups.includes(ui.shortlistGroup) ? ui.shortlistGroup : 'Shortlist';
    return `${compareControls()}<div class="form-actions match-groups">${groups.map(group =>
      `<button class="button"
        aria-pressed="${group === active}" data-shortlist-group="${group}">${group} (${subset(group).length})</button>`).join('')}</div>
      ${checkLibrary()}
      ${active==='Shortlist' && !ui.liveLoading ? qualificationPrompt(nextQuestion(roles)) : ''}
      ${active==='Adjacent' ? '<p class="muted">Related work outside your target roles.</p>' : ''}
      ${resultList(subset(active))}`;
  }

  function resultList(roles) {
    if (!roles.length) {
      if (ui.liveLoading || !Object.keys(ui.liveCache).length) return '';
      if (!Object.values(ui.liveCache).some(currentFeed)) return '';
      if (ui.recommendation) return '<p class="list-message">No close matches for your current preferences and answers.</p>';
      if (!Object.values(ui.liveCache).some(entry => currentFeed(entry) && entry.jobs.length)) return '<p class="list-message">No matching jobs from the employers checked.</p>';
      return `<p class="list-message">${ui.liveQuery.trim() ? 'No jobs match your search. Try a broader title or clear the search.' : 'No jobs match these filters. Try including postings with unclear working language.'}</p>`;
    }
    const size = 100;
    const selected = ui.liveSelected ? roles.findIndex(job => job.feedId === ui.liveSelected) : -1;
    const page = selected >= 0 ? Math.floor(selected / size) : Math.min(ui.livePage ?? 0, Math.ceil(roles.length / size) - 1);
    const start = page * size;
    const visible = roles.slice(start, start + size);
    const active = roles[selected] ?? visible[0];
    const pager = roles.length > size ? `<div class="job-pages">
      <button class="button secondary" data-live-page="${page - 1}" ${page ? '' : 'disabled'}>Previous</button>
      <span>${start + 1} to ${start + visible.length} of ${roles.length}</span>
      <button class="button secondary" data-live-page="${page + 1}" ${start + size < roles.length ? '' : 'disabled'}>Next</button>
    </div>` : '';
    return `<div class="live-workbench${ui.liveDetailOpen ? ' show-live-detail' : ''}">
      <div class="live-results-list" role="region" aria-label="Job results">${pager}<ul role="list">${visible.map(job => {
      const posted = formatPosted(job.published);
      const reason = exclusionReason(job);
      const location = [listingLocation(job), job.nationwide && job.contract, job.hours || ((job.segment || job.nationwide) && job.employment !== 'Unspecified' && job.employment), job.arrangement !== 'Unspecified' && job.arrangement].filter(Boolean).join(' · ');
      return `<li><button class="live-result-button" data-live-option="${escape(job.feedId)}" ${job === active ? 'data-preview' : ''}${job.feedId === ui.liveSelected ? ' aria-current="true"' : ''}><strong>${escape(job.role)}</strong><span>${escape(job.company)}</span><small>${escape([job.stale && 'Stale', location, posted && 'Posted ' + posted].filter(Boolean).join(' · '))}</small>
        ${job.recommendation ? `<small>${escape(reason || job.recommendation.sharedReason || job.recommendation.reasons[0])}</small>
          ${!reason && (job.recommendation.pending.some(item=>!isPreference(item.key)) || job.recommendation.checks.some(check => check.startsWith('Unverified ·'))) ? '<small>Qualification check needed</small>' : ''}
        ${job.applicationRoute === 'Unverified' ? '<small>Application link unverified</small>' : ''}` : ''}
        ${job.summaryOnly ? '<small>Summary only · Check employer page</small>' : ''}</button></li>`;
    }).join('')}</ul></div>
      ${livePreview(active)}
    </div>`;
  }

  function exclusionReason(job) {
    const rec = job.recommendation;
    return ['Conflicts', 'Set aside'].includes(rec?.group) ? rec.checks[0] : '';
  }

  function listingLocation(job) {
    if (!job.segment) return job.location;
    const [label,address] = job.location.split(' · ');
    const place = address?.includes(', Berlin,') ? address : label;
    return place.replace(/, de$/, ', DE').replace(/\s*\(m\/w\/d\)$/i,'').replace(/^Berlin, (?:Store )?Berlin,? /,'Berlin, ');
  }

  function qualificationPrompt(item) {
    if (!item || (ui.comparison && !ui.comparison.rows)) return '';
    const affected=[...item.affected.values()];
    const destination=isPreference(item.key)?'Set aside':'Conflicts';
    return `<form id="qualification-form" class="profile-panel">
      <input type="hidden" name="key" value="${escape(item.key)}">
      <h3>${escape(questionFor(item.key))}</h3>
      ${isPreference(item.key)?'':`<p>“${escape(affected[0].quote)}”</p>`}
      <details><summary>Affects ${affected.length} of your top results</summary>
      <ul>${affected.map(({job,quote})=>`<li>${escape(job.company)} · ${escape(job.role)}${quote===job.role?'':' · '+escape(quote)}</li>`).join('')}</ul></details>
      <p class="muted">No moves matching jobs to ${destination}. Skip keeps them visible.
        Answers stay here until reload unless you save them.</p>
      <label><input type="checkbox" name="remember" ${damaged ? 'disabled' : ''}> Remember Yes or No on this device</label>
      <div class="form-actions">${['Yes','No','Skip'].map(choice =>
        `<button type="submit" class="button secondary" value="${choice}">${choice}</button>`).join('')}</div>
    </form>`;
  }

  function livePreview(job) {
    // Match whole feed sections only. Keep the full posting for CV matching.
    const text = job.posting || '';
    const requirements = job.mustHaves || '';
    const description = requirements
      ? ('\n\n' + text + '\n\n').replace('\n\n' + requirements + '\n\n', '\n\n').trim()
      : text;
    const reason = exclusionReason(job);
    const alreadySaved = findDuplicate(state.jobs, job);
    const canTailor = (text || requirements || alreadySaved?.application?.trim()) &&
      (!alreadySaved || ['Saved', 'Shortlisted'].includes(alreadySaved.stage)) &&
      (alreadySaved?.application?.trim() || cvText(cvDocument(state.profile)).trim());
    return `<article class="live-detail" data-result="${escape(job.feedId)}">
      <button class="button text-button live-back" data-action="back-to-live-list">${icon('arrow-left')} Back to results</button>
      <h2 tabindex="-1">${escape(job.role)}</h2>
      ${job.summaryOnly ? '<p>Summary only. Read the employer posting for duties and requirements.</p>' : ''}
      ${job.stale ? `<p>Last seen ${escape(job.checked)}. Check the employer posting before applying.</p>` : ''}
      <p class="result-company">${escape([job.company, job.parent !== job.company && job.parent, listingLocation(job)].filter(Boolean).join(' · '))}</p>
      ${ui.comparison?.rows ? `<button class="button secondary" data-useful="${escape(job.feedId)}" aria-pressed="${ui.comparison[ui.comparison.active].useful.has(job.feedId)}">${ui.comparison[ui.comparison.active].useful.has(job.feedId)?'Marked useful':'Mark useful'}</button>` : ''}
      ${keywordCoverage(job, alreadySaved?.application?.trim() || cvText(cvDocument(state.profile)), Boolean(alreadySaved?.application?.trim()))}
      <div class="form-actions">
        ${canTailor ? `<button class="button primary" data-start-tailoring="${escape(job.feedId)}">${alreadySaved?.application?.trim() ? 'Continue CV draft' : alreadySaved ? 'Tailor my CV' : 'Save and tailor my CV'}</button>` : ''}
        ${alreadySaved ? `<button class="button secondary" data-open-saved="${escape(alreadySaved.id)}">Open saved job</button>` : `<button class="button ${canTailor ? 'text-button' : 'primary'}" data-save-live="${escape(job.feedId)}">Save and review</button>`}
        <a class="button text-button" href="${escape(job.url)}" target="_blank" rel="noopener noreferrer">Employer posting ${icon('external-link')}</a></div>
      ${job.recommendation ? `<section class="profile-panel"><h3>${reason ? 'Why it’s outside your shortlist' : 'Why it matches'}</h3>
        ${reason ? '<p><strong>' + escape(reason) + '</strong></p>' : ''}
        <ul>${job.recommendation.reasons.map(reason => `<li>${escape(reason)}</li>`).join('')}</ul>
        ${job.recommendation.review ? `<p>Experimental match. Verify eligibility in the posting.</p>
          ${job.recommendation.review.length ? `<details><summary>Review source passages (${job.recommendation.review.length})</summary><ul>${job.recommendation.review.map(text=>`<li>${escape(text)}</li>`).join('')}</ul></details>` : ''}` : ''}
        <p class="muted">${escape(job.recommendation.checks.slice(reason ? 1 : 0).join(' · '))}</p></section>` : ''}
      ${job.applicationRoute === 'Unverified' ? `<p>${job.requisition ? escape(job.requisition)+' · ' : ''}Verify the application link on the employer site.</p>` : ''}
      ${job.segment ? `<p>${escape(job.segment)} · ${escape(job.ats)} · ${posting(job.url) ? 'Preview in Matchmappe. Submit on the employer site.' : 'Manual application on the employer site.'}</p>` : ''}
      <div class="listing-body">
      <dl>${[
        ['Pay', job.salaryMax && salaryLabel(job)], ['Working language', languageLabels[job.languageEvidence] || job.language],
        ['Workplace', job.arrangement], ['Hours', [job.hours, job.employment !== 'Unspecified' && job.employment].filter(Boolean).join(' · ')], ['Posted', formatPosted(job.published)],
        ...(job.segment || job.contract ? [['Contract',job.contract]] : []),
      ].map(([label, fact]) => `<div><dt>${label}</dt><dd>${fact && fact !== 'Unspecified' ? escape(fact) : 'Not listed'}</dd></div>`).join('')}</dl>
      <div>
        ${job.languageNotes ? `<section><h3>Language details</h3><p class="paragraph">${escape(job.languageNotes)}</p></section>` : ''}
        ${job.mustHaves ? `<section><h3>Requirements</h3><p class="paragraph">${escape(job.mustHaves)}</p></section>` : ''}
        ${description ? `<details open><summary>Job description</summary><p class="paragraph">${escape(description)}</p></details>` : ''}
      </div></div>
    </article>`;
  }

  function feedChecks() {
    return '<summary>Employers checked</summary>' + feeds.map(feed => { const update = ui.liveCache[feed.key]; return `<div><span>${escape(feed.company)}</span><strong>${update?.jobs?.length && !currentFeed(update) ? 'Stale' : update?.error ? 'Unavailable' : !currentFeed(update) ? 'Not checked recently' : update.partial ? 'Partially checked' : 'Checked'}</strong></div>`; }).join('');
  }

  function draftAction(job) {
    if (job.submitted?.trim()) return '<small>CV version recorded</small>';
    if (!job.application?.trim() || ['Passed','Applied','Interview'].includes(job.stage) || job.open === 'Closed') return '';
    return `<button class="resume-draft" data-resume="${escape(job.id)}" aria-label="Resume draft for ${escape(job.role)} at ${escape(job.company)}">Resume draft →</button>`;
  }

  function jobsView() {
    if (ui.searchOrigin || ui.matchOrigin) {
      return `<div class="job-return">${ui.matchOrigin ? `<button class="button text-button" data-action="back-to-match">${icon('arrow-left')} Back to job match</button>` : `<button class="button text-button" data-action="back-to-results">${icon('arrow-left')} Back to search results</button>`}<button class="button text-button" data-view="jobs">Open tracker</button></div>
        <section id="job-detail" class="detail-panel" aria-label="Job details"><div id="role-detail">${detailView()}</div></section>`;
    }
    if (ui.trackerSection === 'jobs' && ui.trackerView === 'table' && ui.mobileDetail) {
      return `<div class="job-return"><button class="button text-button" data-action="back-to-list">${icon('arrow-left')} ${mode === 'demo' ? 'View example jobs' : 'Back to tracker'}</button></div><section id="job-detail" class="detail-panel" aria-label="Job details"><div id="role-detail">${detailView()}</div></section>`;
    }
    const tabs = `<nav class="tabs cv-tabs" aria-label="Tracker workspace">${[['jobs', 'Jobs'], ['people', 'People'], ['companies', 'Companies']].map(([id, label]) => `<button class="tab${ui.trackerSection === id ? ' active' : ''}" data-tracker-section="${id}"${ui.trackerSection === id ? ' aria-current="page"' : ''}>${label}</button>`).join('')}</nav>`;
    if (ui.trackerSection !== 'jobs') return `<header class="page-heading"><h1>Tracker</h1></header>${tabs}${trackerDirectory()}`;
    const csv = state.jobs.length ? '<button class="button text-button" data-action="export">Export CSV</button>' : '';
    return `
      <header class="page-heading tracker-heading">
        <h1>Job tracker</h1>
        <div class="form-actions"><button class="button primary" data-action="add">${icon('plus')} Add a posting</button></div>
      </header>
      ${tabs}
      <div class="tracker-controls">
        <div class="tracker-tools">
          <label class="live-search-box">${icon('search')}<span class="sr-only">Search saved jobs</span><input id="job-search" type="search" value="${escape(ui.query)}" placeholder="Job title or company"></label>
          <div class="tracker-layout" role="group" aria-label="Tracker view">
            <button data-layout="table" aria-pressed="${ui.trackerView === 'table'}">Table</button>
            <button data-layout="split" aria-pressed="${ui.trackerView === 'split'}">Split view</button>
          </div>
          <button class="button tracker-filter-button" data-action="tracker-filters" aria-expanded="${ui.trackerFiltersOpen}" aria-controls="tracker-filters">${icon('filters')} Filter${ui.filter === 'All jobs' ? '' : ' (1)'}</button>
        </div>
        <div id="tracker-filters">
          <nav class="pipeline" aria-label="Filter by application stage">${['All jobs', ...stages].map(stage => {
            const count = stage === 'All jobs' ? state.jobs.length : state.jobs.filter(job => job.stage === stage).length;
            return `<button data-stage-filter="${stage}" aria-pressed="${ui.filter === stage}">
              <strong class="${count ? '' : 'zero'}">${count}</strong>${stage === 'All jobs' ? 'All<span class="desktop-label"> jobs</span>' : stage}</button>`;
          }).join('')}</nav>
          <label class="field tracker-mobile-sort"><span>Sort by</span><select aria-label="Sort by" id="mobile-sort">${columns.map(([key, , forward, reverse]) =>
            [true, false].map(ascending => `<option value="${key}:${ascending}"${key === ui.trackerSort.key && ascending === ui.trackerSort.ascending ? ' selected' : ''}>${ascending ? forward : reverse}</option>`).join('')).join('')}</select></label>
        </div>
      </div>
      ${ui.trackerView === 'table' ? `<div id="job-list">${trackerTable()}</div>` : `<div class="workbench${state.jobs.length ? ' has-jobs' : ''}${ui.mobileDetail ? ' showing-detail' : ''}">
        <section class="list-panel" aria-labelledby="shortlist-heading">
          <header class="list-header"><h2 id="shortlist-heading">Saved jobs</h2></header>
          <div id="job-list">${listItems()}</div>
        </section>
        <section id="job-detail" class="detail-panel" aria-label="Job details"><button class="button text-button back-to-list" data-action="back-to-list">${icon('arrow-left')} ${mode === 'demo' ? 'View example jobs' : 'Back to tracker'}</button><div id="role-detail">${detailView()}</div></section>
      </div>`}
      <div class="tracker-export">${csv}</div>`;
  }

  function sortedJobs() {
    const rows = visibleJobs(ui, state);
    const { key, ascending } = ui.trackerSort;
    const direction = ascending ? 1 : -1;
    const value = job => job[key] ?? '';
    rows.sort((a, b) => {
      if (key === 'stage') return direction * (stageOrder.indexOf(a.stage) - stageOrder.indexOf(b.stage))
        || String(b.savedDate ?? '').localeCompare(a.savedDate ?? '');
      const order = key === 'salaryMax' ? Number(value(a)) - Number(value(b)) : String(value(a)).localeCompare(value(b));
      return direction * order || a.role.localeCompare(b.role);
    });
    return rows;
  }

  function trackerTable() {
    const rows = sortedJobs();
    if (!rows.length) return detailView();
    const { key, ascending } = ui.trackerSort;
    const showPay = rows.some(job => job.salaryType !== 'Unknown' && job.salaryMax);
    const visibleColumns = columns.filter(([id]) => id !== 'salaryMax' || showPay);
    return `<div class="table-wrap"><table class="tracker-table"><thead><tr>${visibleColumns.map(([column, label]) =>
      `<th scope="col"${key === column ? ` aria-sort="${ascending ? 'ascending' : 'descending'}"` : ''}><button data-sort-job="${column}">${label} ${key === column ? icon(ascending ? 'sort-up' : 'sort-down') : ''}</button></th>`
    ).join('')}</tr></thead>
      <tbody>${rows.map((job, i) => {
        const repeated = key === 'stage' && rows[i - 1]?.stage === job.stage;
        const followUp = formatPosted(job.followUp);
        return `<tr><td class="stage-name"><span class="stage-label${repeated ? ' repeated' : ''}">${escape(job.stage)}</span></td>
          <th scope="row"><button class="table-job" data-job="${escape(job.id)}">${escape(job.role)}</button>${draftAction(job)}</th>
          <td class="tracker-company">${escape(job.company)}</td>
          ${showPay ? `<td class="${job.salaryType !== 'Unknown' && job.salaryMax ? 'tracker-pay' : ''}">${job.salaryType === 'Third-party estimate' && job.salaryMax ? 'Est. ' : ''}${escape(salaryLabel(job))}</td>` : ''}
          <td>${formatPosted(job.savedDate) || 'Unknown'}</td><td>${formatPosted(job.appliedDate)}</td><td class="${followUp ? 'tracker-follow-up' : ''}">${followUp ? `<span class="phone-only">Follow up&nbsp;·&nbsp;</span>${followUp}` : dateCell(job, 'followUp')}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }

  function dateCell(job, field) {
    return formatPosted(job[field]) || `<button type="button" class="add-date" data-date="${field}" data-owner="${escape(job.id)}">Add date</button>`;
  }

  function trackerDirectory() {
    const people = ui.trackerSection === 'people';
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
      ${ui.directoryOpen ? `<form id="directory-form" class="subsection"><div class="two"><label class="field">Name<input name="name" required maxlength="120"></label>
        ${people ? '<label class="field">Company<input name="company" maxlength="120"></label><label class="field">Email<input name="email" type="email" maxlength="240"></label>' : '<label class="field">Website<input name="url" type="url" maxlength="300"></label>'}</div>
        <label class="field">Notes<textarea name="notes" rows="3" maxlength="2000"></textarea></label><div class="form-actions"><button type="submit" class="button primary">Save ${label}</button><button type="button" class="button text-button" data-action="cancel-directory">Cancel</button></div></form>` : ''}
      ${entries.length ? `<ul class="directory-list">${entries.map(item => {
        const company = people ? item.company : item.name;
        const jobs = byCompany.get(company?.toLowerCase()) ?? [];
        return `<li><strong>${escape(item.name)}</strong>${people && item.company ? `<p class="muted">${escape(item.company)}</p>` : ''}
          ${item.email ? `<p class="muted">${escape(item.email)}</p>` : ''}${sourceUrl(item.url) ? `<a href="${escape(sourceUrl(item.url))}" target="_blank" rel="noopener noreferrer">Website ${icon('external-link')}</a>` : ''}
          ${item.notes ? `<p class="paragraph">${escape(item.notes)}</p>` : ''}
          ${jobs.length ? `<div class="form-actions">${jobs.map(job => `<button class="button text-button" data-job="${escape(job.id)}">${escape(job.role)}</button>`).join('')}</div>` : ''}</li>`;
      }).join('')}</ul>` : `<p class="list-message">${people ? 'Add recruiters or contacts from your job search.' : 'Saved employers appear here when you add a job.'}</p>`}
      </section>`;
  }

  function listItems() {
    const jobs = sortedJobs();
    if (!jobs.length) return `<p class="list-message">${state.jobs.length ? 'No saved jobs match these filters.' : 'Jobs you save will appear here.'}</p>`;
    return jobs.map(job => {
      const pay = payCheck(job, state.profile);
      const cvStatus = job.submitted?.trim() ? 'CV version recorded' : job.application?.trim() ? 'CV draft' : '';
      return `<button class="job-card ${job.id === ui.selected ? 'selected' : ''}" data-job="${escape(job.id)}" aria-pressed="${job.id === ui.selected}">
        <span class="job-card-content"><span>${escape(job.company)}, ${escape(job.location)}</span><strong>${escape(job.role)}</strong>
          <span class="card-tags">${pill(job.stage)}${pill(pay.text, pay.tone)}${cvStatus ? pill(cvStatus) : ''}</span></span>
      </button>`;
    }).join('');
  }

  function detailView() {
    const job = visibleJobs(ui, state).find(item => item.id === ui.selected);
    if (!job) return `<div class="detail-empty"><h2>${state.jobs.length ? 'No jobs to review' : 'Start with a job you’d consider'}</h2>${state.jobs.length ? '<p class="muted">Try a different title, company or stage.</p>' : '<div class="form-actions"><button class="button primary" data-view="discover">Find jobs</button><button class="button text-button" data-action="demo">Explore an example</button></div>'}</div>`;
    const tabs = [['overview', 'Review job'], ['application', 'Tailor CV'], ['apply', 'Apply'], ['interview', 'Interview']];
    const sections = { overview, application, apply: applicationHandoff, interview };
    const source = sourceUrl(job.url);
    return `
      <header class="role-header">
        <div class="role-title"><h2 tabindex="-1">${escape(job.role)}</h2></div>
        <div class="role-actions">${source ? `<a class="button text-button" href="${escape(source)}" target="_blank" rel="noopener noreferrer">Original posting ${icon('external-link')}</a>` : ''}<button class="button text-button" data-action="edit">Edit job</button></div>
        <p class="role-meta">${escape([job.company, job.location, job.arrangement !== 'Unspecified' && job.arrangement].filter(Boolean).join(', '))}</p>
      </header>
      <nav class="tabs job-steps" aria-label="Application workflow">${tabs.map(([id, label]) => `<button class="tab ${ui.panel === id ? 'active' : ''}" data-panel="${id}"${ui.panel === id ? ' aria-current="step"' : ''}>${label}</button>`).join('')}</nav>
      ${sections[ui.panel](job)}`;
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
    const floor = money(state.profile.floor);
    const difference = job.salaryMin - state.profile.floor;
    const comparison = pay.text === 'Meets your floor' && difference > 0
      ? `${money(difference)} above your floor of ${floor}`
      : pay.text.endsWith('your floor') ? `${pay.text} of ${floor}` : pay.text;
    const salary = pay.text === 'Ask for pay range' ? '' : salaryLabel(job).replace('–', ' to ').replace(' / year', '');
    const evidence = [job.salaryBasis !== 'Unspecified' && job.salaryBasis,
      job.salaryType === 'Employer-posted' ? 'posted by the employer' : job.salaryType !== 'Unknown' && job.salaryType].filter(Boolean).join(', ');
    const status = job.feedId && ['Verified open', 'Listed by employer'].includes(job.open) ? 'Seen in employer feed' : job.open;
    const row = (label, content) => `<div class="margin-row"><dt>${label}</dt><dd>${content}</dd></div>`;
    return `${keywordCoverage(job, job.application?.trim() || cvText(cvDocument(state.profile)), Boolean(job.application?.trim()))}
      <dl class="overview" aria-label="Before you apply">
      ${row('Stage', `<div class="stage-choice" role="group" aria-label="Job stage">${stages.map(stage =>
        `<button data-set-stage="${stage}" aria-pressed="${stage === job.stage}">${stage}</button>`).join('')}</div>
        <select id="job-stage" aria-label="Job stage">${options(stages, job.stage)}</select>`)}
      ${row('Pay', `${salary ? `<strong class="pay-range">${escape(salary)}</strong>` : 'Pay not posted.'}
        ${escape(comparison)}. ${evidence ? escape(evidence) + '.' : ''}
        ${sourceUrl(job.salaryUrl) ? `<a href="${escape(sourceUrl(job.salaryUrl))}" target="_blank" rel="noopener noreferrer">Pay source ${icon('external-link')}</a>` : ''}`)}
      ${row('Details', `${escape([languageLabels[job.languageEvidence] || job.language || 'Unclear', job.employment?.toLowerCase()].filter(Boolean).join(', '))}.
        ${escape(status)}. ${job.checked ? `Checked ${escape(job.checked)}` : 'No date recorded'}.`)}
      ${companyReportMatches(job).length ? row('Company', reportMatches(job, true)) : ''}
      ${checks.length ? row('To check', checks.map(check => escape(check.text) + '.').join(' ')) : ''}
      ${next && job.open !== 'Closed' ? row('Next step', `<div class="next-action"><p>${next[0] === 'interview' ? 'Rehearse an example from the CV you used.' : pay.tone === 'red' ? 'The listed salary is below your minimum.' : checks.length ? 'Check the flagged details before spending time on your CV.' : pay.text === 'Ask for pay range' ? 'If salary is a deal-breaker, ask for the range before tailoring your CV.' : 'Match your experience to the role.'}</p>
        <button class="button ${pay.tone === 'red' && next[0] === 'application' ? 'secondary' : 'primary'}" data-panel="${next[0]}">${next[1]}</button></div>`) : ''}
      ${row('Dates', `<div class="dates">${[['Saved','savedDate'], ['Applied','appliedDate'], ['Follow up','followUp']].map(([label,key]) =>
        `<div><small>${label}</small>${dateCell(job, key)}</div>`).join('')}</div>`)}
      ${row('Requirements', `<p class="paragraph">${escape(job.mustHaves || 'No requirements section available. Read the posting to check what the employer asks for.')}</p>
        ${job.posting ? `<details><summary>Saved job description</summary><p class="paragraph">${escape(job.posting)}</p></details>` : ''}`)}
      ${row('<label for="job-note">Your notes</label>', `<form id="decision-form">
        <textarea id="job-note" name="note" rows="3" placeholder="Why pursue, clarify, or pass?">${escape(job.note)}</textarea>
      </form>`)}
    </dl>`;
  }

  function impactDialog(question) {
    return `<header class="dialog-header"><h2 id="dialog-title">Describe the impact</h2>
      <button type="button" class="button text-button" data-impact-cancel>Cancel</button></header>
      <div class="dialog-body">
        <h3>Original bullet</h3><p class="paragraph" data-impact-original></p>
        <label class="field">${escape(question)}<textarea data-impact-answer rows="3" maxlength="400" aria-describedby="impact-hint"></textarea></label>
        <p id="impact-hint" class="muted">Describe a result you measured. Include the number and what it measures. Leave this blank if you have no figure you can back up.</p>
        <h3>Revised bullet</h3><p class="paragraph" data-impact-preview aria-live="polite">Add a measured result to preview the revision.</p>
      </div>
      <footer class="dialog-footer"><button type="button" class="button primary" data-impact-use disabled>Use revised bullet</button></footer>`;
  }

  function application(job) {
    const evidence = state.profile.achievements;
    const master = cvDocument(state.profile);
    const masterCv = cvText(master);
    const plan = tailorCv(master, job);
    const draft = job.application?.trim();
    const draftLines = job.application?.split('\n').map(line => line.trim()) ?? [];
    const suggestions = plan.evidence.filter(({ text }) => {
      const index = draftLines.indexOf(text);
      return index >= 0 && index === draftLines.lastIndexOf(text) && text.split(/\s+/).length >= 4 && impactQuestion(text);
    }).slice(0, 3);
    const choices = master.sections.flatMap(section => section.entries.map(entry => ({
      id: entry.id,
      employer: section.key === 'roles' ? entry.organisation : '',
      label: [entry.title || entry.organisation || section.label, entry.dates].filter(Boolean).join(' · '),
      lines: cvDetailLines(entry, section.key),
    })));
    if (master.sections.length && master.pasted) choices.push({ id: 'pasted', label: 'Pasted CV text' });
    return `<div class="detail-body">
      <form id="application-form" class="application-grid">
        <div class="draft-editor">
          <h3 tabindex="-1">${draft ? 'Review your draft' : 'Tailor your CV for ' + escape(job.company)}</h3>
          ${(hostedTailoring || document.querySelector('meta[name=local-tailoring]')) && (!draft || [plan.draft,plan.focused].includes(job.application)) && master.sections.some(s=>['roles','projects'].includes(s.key) && s.entries.some(e=>e.details?.trim())) ?
            '<button type="button" class="button secondary" data-action="rewrite-cv">Auto-tailor CV with Mistral</button>' : ''}
          ${draft && plan.evidence.length ? `<details class="keyword-coverage" data-tailoring>
            <summary>Why these achievements?</summary>
            <p>These are related topics from your master CV and the posting. Check that the work is comparable.</p>
            ${plan.evidence.map(line=>`<details><summary>${escape(line.context)} · ${escape(line.reasons.map(r=>r.label).join(', '))}</summary>
              <p><b>Master CV</b> · ${escape(line.text)}</p>
              ${line.reasons.map(r=>`<p><b>${escape(r.label)}</b> · ${escape(r.quote)}</p>`).join('')}
            </details>`).join('')}
          </details>` : ''}
          ${plan.reordered && job.application === plan.draft ? '<p class="draft-change">Matching lines moved up within each role or project. Your wording stays the same.</p>' : ''}
          ${draft && plan.omitted.length && [plan.draft,plan.focused].includes(job.application) ? `
            <details class="keyword-coverage" data-shorten>
              <summary>${job.application===plan.focused?'Restore omitted achievements':'Preview a shorter CV'} · ${plan.omitted.length} ${plan.omitted.length===1?'line':'lines'}</summary>
              <p>The shorter version leaves out these lines. All roles and dates stay in place.</p>
              ${plan.omitted.map(line=>`<p><b>${escape(line.context)}</b><br>${escape(line.text)}</p>`).join('')}
              <button type="button" class="button secondary" data-action="toggle-length">${job.application===plan.focused?'Restore full draft':'Use shorter draft'}</button>
            </details>` : ''}
          <div id="draft-coverage">${keywordCoverage(job, draft || masterCv, Boolean(draft))}</div>
          <div class="form-actions draft-tools"${draft ? '' : ' hidden'}>
            <button type="button" class="button secondary" data-action="edit-lines">Edit by line</button>
            <button type="button" class="button primary" data-action="optimise">Optimise wording</button>
          </div>
          <div class="start-cv"${draft ? ' hidden' : ''}>
            ${plan.reordered ? '<p>Move matching achievements to the top of each role or project. Keep the original wording and dates.</p><button type="button" class="button primary" data-action="tailor-copy">Create tailored draft</button>' : ''}
            ${masterCv ? `<button type="button" class="button ${plan.reordered ? 'text-button' : 'primary'}" data-action="use-master-cv">Start with my CV</button>` : '<button type="button" class="button text-button" data-action="open-master-cv">Add a master CV</button>'}
            ${choices.length ? `<details class="cv-selection"><summary>Choose what to include</summary>${choices.map((entry, pos) => `${entry.employer && choices[pos-1]?.employer !== entry.employer ? `<h4 class="cv-employer">${escape(entry.employer)}</h4>` : ''}<div class="cv-choice"><label class="practice-check"><input type="checkbox" name="cvItem" value="${escape(entry.id)}" checked> ${escape(entry.label)}</label>
              ${entry.lines?.map((line, index) => {
                const key = escape(entry.id + ':' + index);
                return `<div class="cv-choice-line">
                  <label class="practice-check"><input type="checkbox" name="cvLine" value="${key}" checked>Include achievement ${index + 1}</label>
                  <textarea rows="2" data-draft-line="${key}" aria-label="Edit achievement ${index+1} for ${escape(entry.label)}">${escape(line)}</textarea>
                  <details><summary>Compare with master CV</summary><p>${escape(line)}</p></details>
                </div>`;
              }).join('') || ''}</div>`).join('')}</details>` : ''}
          </div>
          ${suggestions.length ? `<section class="draft-suggestions">
            <h3>Add a result you can verify</h3>
            <p class="muted">Choose a line to preview a revision using your own figures.</p>
            ${suggestions.map(({ text, context, skills }) => `<button type="button" class="impact-option" data-impact-line="${escape(text)}">
              <small>${escape([context, skills.join(', ')].filter(Boolean).join(' · '))}</small>
              <span>${escape(text)}</span><strong>Improve this line ${icon('arrow-right')}</strong></button>`).join('')}
          </section>` : ''}
          <p class="muted">Edits stay in this job’s draft. Your master CV stays unchanged.</p>
          <label class="field">CV draft<textarea name="application" rows="10" placeholder="Paste or write a CV for this job.">${escape(job.application)}</textarea></label>
          <div class="form-actions"><button type="button" class="button secondary" data-action="ask-impact">Improve bullet impact</button><small class="muted">Tap a line in the draft to edit another achievement.</small></div>
          ${mode === 'demo' ? '<button type="button" class="button text-button" data-action="original-example">Open original example</button>' : ''}
            <details><summary>See a worked example</summary><p class="paragraph"><strong>Requirement</strong> Experience with SQL modelling.<br><strong>Original CV</strong> Built SQL data models and dashboards.<br><strong>The candidate added</strong> “Four operations teams used them to review weekly performance.”<br><strong>CV bullet</strong> Built SQL data models and dashboards used by four operations teams to review weekly performance.</p></details>
          <p class="muted" id="claim-status" role="status">${claimStatus(job)}</p>
          <label class="practice-check"><input type="checkbox" name="claimChecked" aria-describedby="claim-status"${job.claimChecked === true ? ' checked' : ''}> I can back up every claim.</label>
          <div class="form-actions"><button type="button" class="button secondary" data-action="copy">Copy draft</button></div>
        </div>
        <details class="application-reference"${job.proof || !masterCv ? ' open' : ''}><summary>Match a requirement manually</summary>
          ${job.mustHaves || job.posting ? `<details><summary>Read the requirements</summary><p class="paragraph">${escape(job.mustHaves || job.posting)}</p></details>` : '<p class="muted">Check the employer posting for the requirements.</p>'}
          <label class="field">Requirement from the posting<input name="requirement" maxlength="240" value="${escape(job.requirement)}" placeholder="e.g. Build reliable SQL models"></label>
          <label class="field">Your relevant achievement<select name="proof"><option value="">Choose one achievement</option>${evidence.map(item => `<option value="${escape(item.id)}"${job.proof === item.id ? ' selected' : ''}>${escape(item.text)}</option>`).join('')}<option value="gap"${job.proof === 'gap' ? ' selected' : ''}>I have no direct evidence</option></select></label>
          <p id="proof-hint" class="muted">${job.proof === 'gap' ? 'Describe related experience honestly, or leave this requirement out of your CV.' : 'Choose work you can explain in an interview.'}</p>
          <button type="button" class="button text-button" data-action="draft" ${job.proof && job.proof !== 'gap' ? '' : 'hidden'}>Insert achievement</button>
          <details${evidence.length ? '' : ' open'}><summary>Add a reusable achievement</summary><label class="field">New achievement<textarea data-new-proof rows="2" maxlength="1000"></textarea></label><button type="button" class="button secondary" data-action="add-proof">Save and select achievement</button></details>
        </details>
      </form>
      ${job.open !== 'Closed' ? `<div class="step-actions"><button class="button primary" data-panel="apply">Continue to application ${icon('arrow-right')}</button></div>` : ''}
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
          ${!applied && job.open !== 'Closed' ? applicationAnswers(job.url) : ''}
          </section>
        <form id="submitted-form" data-vacancy="${escape(job.id)}">
          <h3>${applied ? 'Application recorded' : 'Submit to the employer'}</h3>
          ${job.open === 'Closed' ? '<p class="muted">This posting is marked closed.</p>' : ''}
          <button type="button" class="button text-button" data-cv-section="answers">Review application answers</button><p class="muted">Reuse confirmed details here and check them before filling in the employer’s form.</p>
          ${!applied && job.open !== 'Closed' ? posting ? `<p class="muted">Submit on the employer’s site, then mark the job as applied here.</p><a class="button primary" href="${escape(posting)}" target="_blank" rel="noopener noreferrer">Open employer posting ${icon('external-link')}</a>` : '<p class="muted">Add the employer’s posting link in Edit job.</p>' : ''}
          <label class="field">CV version sent<textarea name="submitted" rows="4" placeholder="Add the filename or paste the CV text you sent.">${escape(job.submitted)}</textarea></label>
          ${job.application?.trim() ? `<button type="button" class="button text-button" data-action="record-cv-draft"${job.submitted?.trim() ? ' hidden' : ''}>Use draft as version sent</button>` : ''}
          <div class="form-actions">${applied ? `<button type="button" class="button primary" data-panel="interview">Start interview prep ${icon('arrow-right')}</button>` : ['Saved', 'Shortlisted'].includes(job.stage) ? '<button type="button" class="button secondary" data-action="mark-applied">Mark as applied</button>' : ''}</div>
        </form>
      </div>
    </div>`;
  }

  function reportMatches(job, overview = false) {
    const reports = companyReportMatches(job);
    const profile = overview && isAutoScout(job) ? `<p>AutoScout24 connects vehicle buyers with dealers and private sellers. Dealers use its tools to manage listings and track enquiries. <a href="https://www.autoscout24.com/company/company-profile/portrait/" target="_blank" rel="noopener noreferrer">Company profile</a></p>` : '';
    return reports.length ? `${profile}<details class="subsection"><summary>${overview ? 'Candidate and employee reviews (' + reports.length + ')' : reports.length + ' reports matched from the saved index'}</summary>
          <p class="muted">Individual accounts from other roles. Teams and hiring processes may differ.</p>
          ${reports.map(report => `<p><strong>${escape(report.background)}</strong> · ${escape(report.date)}<br>${escape(report.summary)} <a href="${escape(report.source)}" target="_blank" rel="noopener noreferrer">${new URL(report.source).hostname.replace('www.', '')}</a></p>`).join('')}</details>`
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
    return `<div class="dialog-header"><h2 id="dialog-title">Review practice brief</h2>
      <button type="button" class="button icon-button" data-action="cancel" aria-label="Close">${icon('close')}</button></div>
      <div class="dialog-body">
        <p class="muted">${escape(cvSource)} Remove details you want to keep private, and add any work samples you want to discuss. Edits here apply to this export.</p>
        <label class="field">Practice brief (Markdown)<textarea rows="14" autofocus>${escape(markdown)}</textarea></label>
        <p class="muted">Paste the brief into your AI tool or give it the Markdown file. Start a voice session there if available.</p>
        <p class="muted" role="status"></p>
      </div><div class="dialog-footer">
        <button type="button" class="button secondary" data-action="download-brief">Download Markdown</button>
        <button type="button" class="button primary" data-action="copy-brief">Copy brief</button>
      </div>`;
  }

  function roundPrompt(round) {
    return {
      'Recruiter screen': 'Practise why this role interests you. Prepare to discuss your availability and salary range.',
      'Hiring manager': 'Explain a decision you owned and how it helped your team.',
      Technical: 'Explain a trade-off you made and how you checked the result.',
      Final: 'Explain why you want this role and what you would prioritise first.',
    }[round] ?? '';
  }

  function profileView() {
    const tabs = [['master', 'Content'], ['preview', 'Preview'], ['checks', 'Checks'], ['match', 'Job match', 'Match'], ['letter', 'Cover letter', 'Letter'], ['answers', 'Application answers', 'Answers']];
    const sections = { master: cvEditor, preview: cvPreview, checks: cvChecks, match: jobMatchView, letter: coverLetterView, answers: answerLibrary };
    return `${ui.returnToJobCv ? `<button class="button text-button" data-action="back-to-job-cv">${icon('arrow-left')} Back to job CV</button>` : ''}
    ${ui.letterOrigin && ['letter','answers'].includes(ui.cvSection) ? `<button class="button text-button" data-action="back-from-cover-letter">${icon('arrow-left')} Back to application</button>` : ''}
    <header class="page-heading cv-page-heading"><h1>My CV</h1>${mode === 'personal' && !state.jobs.length && !state.profile.masterCv && !state.profile.cv ? '<button class="button secondary" data-action="add">Add a posting</button>' : ''}</header>
    <nav class="tabs cv-tabs" aria-label="CV workspace">${tabs.map(([id, label, short]) => `<button class="tab${ui.cvSection === id ? ' active' : ''}" aria-label="${label}" data-cv-section="${id}"${ui.cvSection === id ? ' aria-current="page"' : ''}>${short ? `<span class="full-label">${label}</span><span class="short-label">${short}</span>` : label}</button>`).join('')}</nav>
    ${sections[ui.cvSection]()}`;
  }

  function applicationAnswers(url) {
    if (posting(url)) return '<section id="application-questions">Checking Greenhouse questions…</section>';
    const rows = state.profile.answers ?? [];
    const fields = [...basicAnswers, ...scopedAnswers.map(s => [s.key, s.label])];
    const items = fields.map(([key,label]) => {
      const value = answerFor(rows,key,url);
      return value ? `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>` : '';
    }).join('');
    return items ? `<details class="answer-summary"><summary>Confirmed answers for this application</summary>
      <p class="muted">Check these against the employer’s questions. Nothing has been sent.</p>
      <dl>${items}</dl></details>` : '';
  }

  function answerLibrary() {
    const hints = contactDefaults(state.profile);
    const rows = state.profile.answers ?? [];
    const origin = state.jobs.find(item => item.id === ui.letterOrigin);
    const formJob = origin && posting(origin.url) ? origin : null;
    function entry(key, label, type, url = '', options = undefined) {
      const row = rows.find(r => r.key === key && r.url === url);
      const hint = !row && !url ? hints[key] : '';
      const value = escape(row?.value ?? hint);
      const control = options
        ? `<select data-answer><option value="">Choose an answer</option>${options.map(o => `<option ${row?.value === o ? 'selected' : ''}>${escape(o)}</option>`).join('')}</select>`
        : `<input data-answer type="${type}" maxlength="300" value="${value}">`;
      return `<fieldset class="answer-row" data-key="${key}" data-url="${escape(url)}" ${damaged ? 'disabled' : ''}>
        <label class="field">${escape(label)}${control}</label>
        ${hint ? '<small class="prefill" data-prefill>Prefilled from your CV · Review before reuse</small>' : ''}
        <label><input type="checkbox" data-confirm-answer ${row?.confirmed ? 'checked' : ''} ${!value ? 'disabled' : ''}> ${url ? 'Confirm for this ' + scopedAnswers.find(s=>s.key===key)?.scope : 'Confirm for reuse'}</label>
        ${url ? '<button type="button" class="button text-button" data-action="remove-answer">Remove</button>' : ''}
      </fieldset>`;
    }
    return `<div class="cv-builder">
      <section class="profile-panel basic-profile"><h2>Application answers</h2>
      <p>Skip repeat typing. Confirm your details once. Under Tracker → Apply, you’ll see them filled in when you preview a supported Greenhouse application.</p>
      <p class="prefill">Optional. Entries save in this browser as you type, even if unchecked. Anyone using this browser profile can read them. Only confirmed answers are reused. Nothing is sent to employers here.</p>
      <p class="muted">Editing resets confirmation. Clear a field to delete its saved answer.</p>
      ${basicAnswers.map(([key,label,type]) => entry(key,label,type || 'text')).join('')}${checkLibrary()}</section>
      <section class="profile-panel"><h2>Employer and job questions</h2>
      <p class="muted">Skip this unless a Greenhouse application asks a question you want to reuse. Salary applies to one job. Employer answers can apply to other jobs on the same board.</p>
      <form id="add-answer"><label class="field">Greenhouse job URL<input required type="url" name="url" value="${escape(formJob?.url ?? '')}" placeholder="https://job-boards.greenhouse.io/…"></label>
      ${formJob ? `<small class="prefill">From Tracker · ${escape(formJob.role)} at ${escape(formJob.company)}</small>` : ''}
      <label class="field">Question<select name="key">${scopedAnswers.map(s => `<option value="${s.key}">${s.scope === 'job' ? 'Job' : 'Employer'} · ${escape(s.label)}</option>`).join('')}</select></label>
      <button class="button secondary" ${damaged ? 'disabled' : ''}>Add question</button></form>
      ${rows.filter(row=>row.url).map(row=>{
        const spec = scopedAnswers.find(s=>s.key===row.key);
        const scope = spec.scope === 'job' ? 'Job · ' + row.url.split('/').slice(-3).join('/') : 'Employer · ' + posting(row.url).board;
        return `<p class="muted">${escape(scope)}</p>` + entry(row.key,spec.label,'text',row.url,spec.options);
      }).join('')}</section></div>`;
  }

  function coverLetterView() {
    const job = state.jobs.find(item => item.id === ui.letterJobId);
    const { example, opening, from, focus } = job ? letterNotes(job, state.profile) : { example:'', opening:'', from:'', focus:'' };
    const starter = job && job.coverLetter === undefined
      ? coverLetter({ ...job, letterWhy: opening, letterProof: example }, state.profile.cv?.name)
      : '';
    return `<div class="cv-builder cover-workspace">
      <section class="profile-panel"><h2>Cover letter</h2>
        ${state.jobs.length ? `<div class="field"><label for="letter-job">Tracked job</label><select id="letter-job"><option value="">Choose a job</option>${state.jobs.map(item => `<option value="${escape(item.id)}"${job === item ? ' selected' : ''}>${escape(item.role)}, ${escape(item.company)}</option>`).join('')}</select></div>` : '<p class="muted">Save a job to write a letter for it.</p><button class="button secondary" data-view="discover">Find jobs</button>'}
        ${job ? `<form id="cover-letter-form">
          <p class="muted" data-letter-status role="status">${starter ? `Suggested from ${from} for this role. Check the facts before copying.` : job.coverLetter?.trim() ? 'Your saved letter. Edits save as you type.' : 'Add an example from your CV to start a draft.'}</p>
          <label class="field">Letter draft<textarea name="coverLetter" rows="14" maxlength="12000" placeholder="Add an example or write your own letter.">${escape(job.coverLetter ?? starter)}</textarea></label></form>
        <div class="form-actions"><button type="button" class="button primary" data-action="copy-letter">Copy letter</button></div>
        ` : ''}
      </section>
      ${job ? `<form class="profile-panel" id="cover-notes"><h3>Draft notes</h3>
          ${job.requirement ? `<p class="muted"><strong>Requirement</strong> ${escape(job.requirement)}</p>` : ''}
          <label class="field">Why this role? (optional)<textarea name="letterWhy" rows="3" maxlength="1600" placeholder="Explain what drew you to this work.">${escape(opening)}</textarea></label>
          ${focus && !opening ? `<small class="prefill" data-source-note>The posting mentions ${escape(focus)}. What interests you about that work?</small>` : ''}
          <label class="field">Relevant experience<textarea name="letterProof" rows="4" maxlength="3000" placeholder="Describe one example and its result.">${escape(example)}</textarea></label>
          ${example && job.letterProof === undefined ? `<small class="prefill" data-prefill>Prefilled from ${from} · Check the wording</small>` : ''}
          <div class="form-actions"><button type="button" class="button secondary" data-action="draft-cover">${job.coverLetter?.trim() ? 'Redraft from notes' : 'Save draft from notes'}</button></div>
        </form>` : '<section class="match-evidence"><h2>Your letter</h2><p class="muted">Choose a job to add its cover letter.</p></section>'}
    </div>`;
  }

  function cvFields() {
    const profile = state.profile;
    const content = profile.cv ?? {};
    const keyboards = { name: 'text', phone: 'tel', email: 'email', link: 'url' };
    const fields = [['name', 'Full name'], ['email', 'Email'], ['phone', 'Phone'], ['location', 'Location'], ['link', 'Portfolio or profile URL'], ['target', 'Target title']];
    return `<section class="cv-section"><h3>Contact and profile</h3><div><div class="joined">
          <div class="two">${fields.map(([id, label]) => `<label class="field">${label}<input data-cv-profile="${id}" ${keyboards[id] ? `inputmode="${keyboards[id]}" autocomplete="${id === 'name' ? 'name' : keyboards[id]}"` : ''} maxlength="240" value="${escape(content[id])}"></label>`).join('')}</div>
          <label class="field">Professional summary<textarea data-cv-profile="summary" rows="3" maxlength="100000">${escape(content.summary)}</textarea></label>
        </div></div></section>
        ${cvSections.map(section => cvEditorSection(section, content[section.key] ?? [])).join('')}
    `;
  }

  function cvEditor() {
    const profile = state.profile;
    const content = profile.cv ?? {};
    return `${ui.recommendationSetup ? recommendationForm() : ''}
    <div class="cv-builder">
      <div class="profile-panel master-cv">
        <div class="import-start"><button class="button primary" data-action="import-cv">${mode === 'personal' && !state.jobs.length && !profile.masterCv && !profile.cv ? 'Start with my CV' : 'Import CV'}</button>
          <button class="button text-button phone-only" data-action="paste-cv">Paste CV</button>
          <span class="muted">PDF, DOCX or ODT · Read on this device</span></div>
        ${ui.recommendationSetup ? '' : cvSearchAction(true)}
        <button class="button secondary" data-cv-section="match">Check keywords &amp; tailor CV</button>
        ${content.importSource ? `<details class="import-source"><summary>Original extracted text</summary><pre>${escape(content.importSource)}</pre></details>` : ''}
        ${cvFields()}
        <details class="paste-section" ${profile.masterCv || ui.masterCvInput || ui.returnToJobCv ? 'open' : ''}><summary>Paste a CV</summary><form id="master-cv-form">
          <div class="field"><label for="master-cv-text">CV text</label><textarea id="master-cv-text" name="masterCv" rows="7" maxlength="100000" placeholder="Paste your experience, education, and skills.">${escape(ui.masterCvInput ?? profile.masterCv)}</textarea></div>
          <label class="practice-check"><input type="checkbox" data-cv-profile="includePasted"${content.includePasted === false ? '' : ' checked'}> Include pasted text in the CV</label>
        <div class="form-actions"><button class="button primary" type="submit">${ui.returnToJobCv ? 'Save CV and return to job' : 'Save master CV'}</button><span class="saved-local" id="master-cv-status">${!saveFailed && ui.masterCvInput === undefined ? 'Stored in this browser as plain text' : 'Unsaved changes'}</span></div></form>
        </details>
      </div>
      <section class="cv-preview-pane" aria-label="Live CV preview"><div id="cv-preview-paper">${cvPaper()}</div></section>
    </div>
    <div class="cv-extras">
      <details class="profile-panel cv-achievements"><summary>Reusable achievements</summary><p class="muted">Save examples you can use when tailoring or preparing for an interview.</p>
        <ul class="achievement-list">${profile.achievements.map(item => `<li>${escape(item.text)}<button class="button text-button" aria-label="Remove achievement" data-remove-evidence="${escape(item.id)}">Remove</button></li>`).join('')}</ul>
        <form id="evidence-form"><label class="field">New achievement<textarea name="text" rows="4" required maxlength="1000"></textarea></label><button class="button secondary" type="submit">Add achievement</button></form>
      </details>
    <details class="profile-panel cv-preferences"><summary>Job preferences</summary><form id="profile-form">
      <label class="field">Target roles<textarea name="roles" rows="2">${escape(profile.roles)}</textarea></label>
      <label class="field">Location<input name="location" value="${escape(profile.location)}"></label>
      <label class="field">Working language<input name="language" value="${escape(profile.language)}"></label>
      <div class="two"><label class="field">Minimum annual pay (€)<input type="number" min="0" step="1" name="floor" value="${profile.floor || ''}"></label><label class="field">Pay basis<select name="basis">${options(salaryBases.slice(1), profile.basis)}</select></label></div>
      <button class="button secondary" type="submit">Save preferences</button></form></details>
    ${tailoringNotice}
    <details class="profile-panel"><summary>Local data</summary>
      ${mode === 'personal' ? transferButton(globalThis.location?.origin) : ''}
      <p>Close other Matchmappe tabs first. Deleting your data also removes local recovery copies.</p>
      <button type="button" class="button secondary" data-action="erase-local">Delete local Matchmappe data</button>
    </details></div>`;
  }

  function cvEditorSection(section, entries) {
    return `<section class="cv-section" data-editor-section="${section.key}">
      <h3>${section.label}</h3><div>
      ${entries.map((entry, index) => `${section.key === 'roles' ? `<h4 class="cv-employer" ${!entry.organisation || entries[index-1]?.organisation === entry.organisation ? 'hidden' : ''}>${escape(entry.organisation)}</h4>` : ''}<fieldset class="cv-entry" data-cv-entry="${escape(entry.id)}"><legend>${section.label} entry ${index + 1}</legend><div class="joined">
        <div class="two">${section.fields.slice(0, 3).map((label, field) => label ? `<label class="field">${label}<input data-cv-field="${cvEntryFields[field]}" maxlength="100000" value="${escape(entry[cvEntryFields[field]])}"></label>` : '').join('')}</div>
        <label class="field">${section.fields[3]}<textarea data-cv-field="details" rows="3" maxlength="100000"${['roles', 'projects'].includes(section.key) ? ' placeholder="One achievement per line"' : ''}>${escape(entry.details)}</textarea></label>
        </div><button class="button text-button" type="button" data-remove-cv-entry="${escape(entry.id)}">Remove entry</button>
      </fieldset>`).join('')}
      <button class="button text-button" type="button" data-add-cv-entry="${section.key}">${section.add}</button>
    </div></section>`;
  }

  function cvPaper(doc = cvDocument(state.profile)) {
    const style = state.profile.cvStyle ?? {};
    return `<article class="cv-paper" data-type="${escape(style.type || 'Sans serif')}" data-density="${escape(style.density || 'Standard')}" data-heading="${escape(style.heading || 'Left')}">
      ${doc.name || doc.contacts.length || doc.target ? `<header>${doc.name ? `<h2>${escape(doc.name)}</h2>` : ''}${doc.contacts.length ? `<p class="cv-contact">${escape(doc.contacts.join(' · '))}</p>` : ''}${doc.target ? `<p class="cv-target">${escape(doc.target)}</p>` : ''}</header>` : ''}
      ${doc.summary ? `<p class="cv-body-text">${escape(doc.summary)}</p>` : ''}
      ${doc.sections.map(section => `<section class="cv-paper-section"><h3>${section.label}</h3>
        ${section.entries.map((entry, i) => `${section.key === 'roles' && entry.organisation && entry.organisation !== section.entries[i-1]?.organisation ? `<strong class="cv-employer">${escape(entry.organisation)}</strong>` : ''}<div class="cv-paper-entry"><div class="cv-entry-head"><strong>${escape([entry.title, section.key === 'roles' ? '' : entry.organisation].filter(value => value?.trim()).join(' · '))}</strong>${entry.dates?.trim() ? `<span>${escape(entry.dates)}</span>` : ''}</div>${entry.details?.trim() ? `<p class="cv-body-text">${escape(entry.details)}</p>` : ''}</div>`).join('')}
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
      ${doc.pasted ? '<p class="muted">Pasted text isn’t checked automatically. In the preview, check your name, email and experience or projects.</p>' : ''}
      ${checks.length ? `<ul class="cv-checks">${checks.map(check => `<li>${escape(check)}</li>`).join('')}</ul>` : doc.pasted ? '' : '<p class="muted">The structured CV passes these basic content checks.</p>'}
      <button class="button secondary" data-cv-section="master">Edit CV content</button>
      </section><section class="cv-preview-pane" aria-label="CV preview">${cvPaper()}</section></div>`;
  }

  function trackedMatchResults() {
    const query = ui.matchQuery.trim().toLowerCase();
    const jobs = state.jobs.filter(job => `${job.role} ${job.company}`.toLowerCase().includes(query));
    if (!state.jobs.length) return '<p class="muted">No tracked jobs yet.</p>';
    if (!jobs.length) return '<p class="muted">No tracked jobs match this search.</p>';
    const master = cvText(cvDocument(state.profile));
    return jobs.slice(0, 5).map(job => {
      const terms = compareCvSkills([job.posting,job.mustHaves].filter(Boolean).join('\n'), job.application?.trim() || master);
      const count = terms.filter(skill => skill.cv).length;
      return `<button class="match-option" type="button" data-match-job="${escape(job.id)}" aria-pressed="${job.id === ui.matchingJobId}"><span><strong>${escape(job.role)}</strong><br>${escape(job.company)}</span>${terms.length && (master || job.application?.trim()) ? `<strong>${count}/${terms.length} keywords</strong>` : ''}</button>`;
    }).join('')
      + (jobs.length > 5 ? '<p class="muted">Showing the first five. Search by title or company to narrow the list.</p>' : '');
  }

  function jobMatchView() {
    return `<div class="match-workspace">
      <section class="profile-panel match-inputs" aria-labelledby="job-match-title">
        <h2 id="job-match-title">Choose a job to compare</h2>
        <label class="field">Search tracked jobs<input id="match-search" type="search" value="${escape(ui.matchQuery)}" placeholder="Job title or company"></label>
        <div class="match-options" id="match-options">${trackedMatchResults()}</div>
        <details class="subsection"${state.jobs.length && !ui.comparedPosting ? '' : ' open'}><summary>Paste a job posting</summary><form id="match-form">
          <div class="two"><label class="field">Job title<input name="role" required maxlength="120" value="${escape(ui.matchInput.role)}"></label><label class="field">Company<input name="company" required maxlength="100" value="${escape(ui.matchInput.company)}"></label></div>
          <label class="field">Job description<textarea name="posting" required rows="10" maxlength="40000">${escape(ui.matchInput.posting)}</textarea></label>
          <button class="button primary" type="submit">Compare with my CV</button>
        </form></details>
      </section>
      <section class="match-evidence" aria-label="Match results" tabindex="-1" id="match-evidence">${matchEvidence()}</section>
    </div>`;
  }

  function matchEvidence() {
    const job = ui.matchingJobId ? state.jobs.find(item => item.id === ui.matchingJobId) : ui.comparedPosting;
    if (!job) return '<h2>CV evidence</h2><p class="muted">Choose a tracked job or paste a posting to see which skills it shares with your CV.</p>';
    const posting = [job.mustHaves, job.posting].filter(Boolean).join('\n').trim();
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
      <div class="match-summary"><strong>${matches.length ? `CV keyword match · ${count} of ${matches.length}` : 'No recognised skill keywords in this posting'}</strong>
        <p class="muted">${basis}. Compare each keyword below.</p></div>
      <div class="form-actions">${tailor}</div>
      ${matches.length ? `<ul class="match-skills">${matches.map(skill => `<li><div class="section-line"><strong>${escape(skill.label)}</strong>${pill(skill.cv ? 'In CV text' : 'No CV mention found', skill.cv ? 'green' : 'amber')}</div>
        <dl><dt>Posting</dt><dd>${escape(skill.listing)}</dd>${skill.cv ? `<dt>CV</dt><dd>${escape(skill.cv)}</dd>` : ''}</dl></li>`).join('')}</ul>` : ''}`;
  }

  function showJobForm(job = {}, tailor = false) {
    const input = (name, label, type = 'text', attrs = '') => `<label class="field">${label}<input name="${name}" type="${type}" value="${escape(job[name])}" ${attrs}></label>`;
    return `<form id="job-form"${tailor ? ' data-tailor="true"' : ''}><div class="dialog-header"><h2 id="dialog-title">${job.id ? 'Edit job' : 'Add a posting'}</h2><button class="button icon-button" type="button" data-action="cancel" aria-label="Close">${icon('close')}</button></div>
      <input type="hidden" name="id" value="${escape(job.id)}">
      <div class="dialog-body"><div class="joined">
        <div class="two">${input('role', 'Job title', 'text', 'required maxlength="120"')}${input('company', 'Company', 'text', 'required maxlength="100"')}</div>
        ${input('url', 'Original posting URL', 'url')}
        ${input('location', 'Location', 'text', 'required')}
        <label class="field">Job description<small>Paste the description to tailor your CV to this role.</small><textarea name="posting" rows="5" maxlength="40000">${escape(job.posting)}</textarea></label>
        ${mode === 'demo' && !job.id ? '<p>This job will be saved in your personal tracker, outside the example.</p>' : ''}
        <details class="posting-details"${job.id ? ' open' : ''}><summary>Employment, pay and tracking details</summary>
        ${input('language', 'Working language')}
        <div class="two"><label class="field">Work arrangement<select name="arrangement">${options(['Unspecified', 'Hybrid', 'On-site', 'Remote from Germany'], job.arrangement)}</select></label><label class="field">Employment type<select name="employment">${options(['Full-time', 'Part-time', 'Contract', 'Unspecified'], job.employment || 'Unspecified')}</select></label></div>
        <div class="two"><label class="field">Posting status<select name="open">${options(['Unchecked', 'Listed by employer', 'Verified open', 'Closed'], job.open === 'Verified open' && job.feedId ? 'Listed by employer' : job.open)}</select></label>${input('checked', 'Date checked', 'date')}</div>
        ${job.id ? input('savedDate', 'Date saved', 'date') : ''}
        <div class="two">${input('appliedDate', 'Date applied', 'date')}${input('followUp', 'Follow-up date', 'date')}</div>
        <div class="two"><label class="field">Pay evidence<select name="salaryType">${options(salaryTypes, job.salaryType)}</select></label><label class="field">Pay basis<select name="salaryBasis">${options(salaryBases, job.salaryBasis)}</select></label></div>
        <div class="two">${input('salaryMin', 'Annual pay from (€)', 'number', 'min="1" step="1"')}${input('salaryMax', 'Annual pay to (€)', 'number', 'min="1" step="1"')}</div>
        ${input('salaryUrl', 'Pay evidence URL', 'url')}
        <label class="field">Must-haves<textarea name="mustHaves" rows="3">${escape(job.mustHaves)}</textarea></label>
        </details>
        </div><p id="form-error" class="form-error" role="alert"></p>
      </div><div class="dialog-footer"><button class="button secondary" type="button" data-action="cancel">Cancel</button><button class="button primary" type="submit">${mode === 'demo' && !job.id ? 'Save to my personal tracker' : 'Save job'}</button></div></form>`;
  }

  return { render, liveStatus, liveList, feedChecks, trackerTable, listItems, detailView, reportMatches, reviewPracticeBrief, roundPrompt, cvFields, cvEditorSection, cvPaper, trackedMatchResults, matchEvidence, showJobForm, impactDialog };
}
