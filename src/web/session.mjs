import { filterLiveJobs, liveCandidates } from '../domain/listings.mjs';
import { rankRecommendations } from '../domain/recommendations.mjs';
import { trialRows } from './comparison.mjs';
import { applyPreferences } from '../domain/qualifications.mjs';
import { findDuplicate, sourceUrl } from '../domain/matchmappe.mjs';

export function workspaceSelection(state) {
  return {
    selected: state.jobs[0]?.id,
    filter: 'All jobs',
    query: '',
    panel: 'overview',
    searchOrigin: null,
    returnToJobCv: false,
    matchOrigin: false,
    matchQuery: '',
    matchInput: {},
    matchingJobId: '',
    comparedPosting: undefined,
    letterJobId: '',
    letterOrigin: '',
    exampleFromHome: false,
    trackerSection: 'jobs',
    trackerFiltersOpen: false,
    directoryOpen: false,
    trackerBackSection: 'jobs',
    masterCvInput: undefined,
    mobileDetail: false,
    shortlistGroup: "Shortlist",
    temporaryChecks: {},
    recommendation: null,
    comparison: null,
    recommendationSetup: false,
  };
}

export function createSession(liveCache) {
  return {
    ...workspaceSelection({ jobs: [] }),
    liveCache,
    view: 'profile',
    searchRole: '',
    searchCity: '',
    liveLoading: false,
    liveQuery: '',
    includeUnconfirmed: false,
    liveFilters: {},
    livePage: 0,
    liveSelected: '',
    liveDetailOpen: false,
    filtersOpen: false,
    openSearchSites: false,
    cvSection: 'master',
    trackerView: 'table',
    trackerSort: { key: 'stage', ascending: true },
  };
}

export function openJob(ui, selected, panel) {
  Object.assign(ui, { selected, panel, view: 'jobs', filter: 'All jobs', query: '', mobileDetail: true });
}

export const recordId = () => crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-');
const directFeedTtl = 60 * 60 * 1000;
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

export function visibleJobs(ui, state) {
  const term = ui.query.trim().toLowerCase();
  return state.jobs.filter(job => (ui.filter === 'All jobs' || job.stage === ui.filter)
    && (!term || `${job.role} ${job.company} ${job.location}`.toLowerCase().includes(term)));
}

export function currentFeed(entry) {
  if (!entry?.checkedAt || entry.stale || entry.partial || entry.error) return false;
  const checked = Date.parse(entry.checkedAt);
  const until = entry.expiresAt ? Date.parse(entry.expiresAt) : checked + directFeedTtl;
  const now = Date.now();
  return checked <= now && now < until;
}

export function liveRows(ui) {
  return Object.values(ui.liveCache).flatMap(entry => currentFeed(entry) ? entry.jobs :
    (entry.jobs ?? []).map(job => ({ ...job, stale: true, open: 'Unchecked' })));
}

export function filteredLiveRows(ui, profile = undefined) {
  if (ui.recommendation && profile) {
    const jobs = liveRows(ui).filter(job => !job.summaryOnly);
    const standard = rankRecommendations(jobs,profile,ui.recommendation,ui.temporaryChecks);
    if (ui.comparison?.active!=='trial') return standard;
    const rows = trialRows(jobs,ui.comparison,profile,ui.temporaryChecks,standard);
    return applyPreferences(rows,{...profile.qualifications,...ui.temporaryChecks});
  }
  return filterLiveJobs(liveCandidates(liveRows(ui), ui.includeUnconfirmed, ui.liveQuery), ui.liveFilters);
}

export function resumePanel(job) {
  if (job.stage === 'Interview' || job.stage === 'Applied') return 'interview';
  return job.stage !== 'Passed' && job.application?.trim() ? 'application' : 'overview';
}

export function prepareJob(input, destination) {
  if (!input.role || !input.company || !input.location) return { error: 'Enter a title, company, and location.' };
  if ([input.url, input.salaryUrl].some(url => url && !sourceUrl(url))) return { error: 'Use an HTTP or HTTPS link.' };
  const min = Number(input.salaryMin || input.salaryMax) || null;
  const max = Number(input.salaryMax || input.salaryMin) || null;
  if (input.salaryType !== 'Unknown' && (!min || !max || min > max)) return { error: 'Enter a valid pay amount or range.' };
  const current = destination.jobs.find(job => job.id === input.id);
  const job = { ...current, ...input, id: current?.id ?? recordId(), stage: current?.stage ?? 'Saved', salaryMin: input.salaryType === 'Unknown' ? null : min, salaryMax: input.salaryType === 'Unknown' ? null : max };
  if (!current) job.savedDate = today();
  const duplicate = findDuplicate(destination.jobs, job);
  if (duplicate) return { error: `You already saved ${duplicate.role} at ${duplicate.company}.` };
  return { job, current };
}

export function saveContact(state, key, entry) {
  const entries = state[key] ??= [];
  if (entry.url && !sourceUrl(entry.url)) return 'Enter an HTTP or HTTPS website.';
  const existing = entries.find(item => item.name.toLowerCase() === entry.name.toLowerCase()
    && (key === 'companies' || (item.company === entry.company && item.email === entry.email && item.notes === entry.notes)));
  if (existing && key === 'people') return 'This contact is already saved.';
  if (existing) Object.assign(existing, entry);
  else entries.push(entry);
}

export function removeAchievement(state, removeEvidence) {
  state.profile.achievements = state.profile.achievements.filter(item => item.id !== removeEvidence);
  for (const savedJob of state.jobs) {
    if (savedJob.proof !== removeEvidence) continue;
    savedJob.proof = '';
    if (savedJob.rehearsal === 'Rehearsed') savedJob.rehearsal = 'Needs another pass';
  }
}

export function stageChange(job, stage) {
  return stage === 'Applied' && !job.appliedDate ? { stage, appliedDate: today() } : { stage };
}

export function editJob(job, name, value) {
  job[name] = value;
  if (name === 'application') job.claimChecked = false;
  if (!['requirement', 'proof', 'submitted', 'interview', 'round'].includes(name) || job.rehearsal !== 'Rehearsed') return false;
  job.rehearsal = 'Needs another pass';
  return true;
}
