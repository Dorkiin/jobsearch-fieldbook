import { defaultProfile, cvEntryFields, cvSections } from '../domain/fieldbook.mjs';
import { examples } from './demo.mjs';

const keyFor = name => 'jobsearch-fieldbook.v1.' + name;
const originals = new Map();
export let waiting = false;
export let fallback = !globalThis.navigator?.locks;
let release;
let generation = 0;

export const damaged = new Set();
export let saveFailed = false;
let notify;
let dirty = false;
let saveTimer;

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(keyFor(key));
    originals.set(key, raw);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    damaged.add(key);
    return fallback;
  }
}

export let mode = 'personal';
export let state = loadWorkspace();

export function onSave(callback) {
  notify = callback;
}

function write(key, data) {
  if (localStorage.getItem(keyFor(key)) !== originals.get(key)) return false;
  const raw = JSON.stringify(data);
  localStorage.setItem(keyFor(key), raw);
  originals.set(key, raw);
  return true;
}

export function storeFeeds(cache) {
  const update = () => write('live-feeds', cache);
  return fallback ? update() : navigator.locks.request(keyFor('live-feeds'), update);
}

function validJob(job) {
  return typeof job?.role === 'string' && typeof job.company === 'string';
}

function usableRows(key, rows, valid) {
  const clean = Array.isArray(rows) ? rows.filter(valid) : [];
  if (!Array.isArray(rows) || clean.length !== rows.length) damaged.add(key);
  return clean;
}

export function loadFeeds() {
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

export function loadWorkspace(workspace = mode) {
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
  const jobText = ['location', 'language', 'application', 'submitted', 'posting', 'mustHaves', 'companyReports', 'requirement', 'letterWhy', 'letterProof', 'coverLetter'];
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
  if (profile.cvStyle && !Object.values(profile.cvStyle).every(optionalText)) {
    damaged.add(workspace);
    delete profile.cvStyle;
  }
  if (cv) {
    for (const { key } of cvSections) {
      if (key in cv) cv[key] = clean(cv[key], entry => hasId(entry) && cvEntryFields.every(field => optionalText(entry[field])));
    }
    if (cv.includePasted != null && typeof cv.includePasted !== 'boolean') {
      damaged.add(workspace);
      delete cv.includePasted;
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
    && (search.includeUnconfirmed == null || typeof search.includeUnconfirmed === 'boolean')
    && Object.entries(search.filters).every(([key, value]) => key === 'arrangements'
      ? Array.isArray(value) && value.every(item => typeof item === 'string')
      : typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number'));
  for (const key of ['people', 'companies']) {
    if (key in data) data[key] = clean(data[key], item => typeof item?.name === 'string' && optionalText(item.company));
  }
  return data;
}

export function persist(message = '') {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    if (waiting || damaged.has(mode)) throw new Error('Incomplete workspace');
    if (!write(mode, state)) {
      dirty = saveFailed = true;
      notify(false, 'Another tab changed the saved data. Copy your edits before reloading.', false, true);
      return false;
    }
  } catch {
    dirty = saveFailed = true;
    notify(false);
    return false;
  }
  const recovered = saveFailed;
  dirty = saveFailed = false;
  notify(true, message, recovered);
  return true;
}

export function flushChanges() {
  return !dirty || persist();
}

export function scheduleSave() {
  dirty = true;
  saveTimer ??= setTimeout(flushChanges, 200);
}

export function leave() {
  flushChanges();
  generation++;
  release?.();
  release = undefined;
  waiting = true;
}

export function followStorage(key, refresh) {
  if (waiting && !dirty && (!key || key === keyFor(mode))) {
    state = loadWorkspace();
    refresh();
  }
}

/** @returns {Promise<(() => void) | null | undefined>} */
function acquire(name, immediate) {
  return new Promise(resolve => {
    navigator.locks.request(keyFor(name), { ifAvailable: immediate }, lock => {
      if (!lock) return resolve(null);
      return new Promise(unlock => resolve(() => unlock(undefined)));
    }).catch(() => {
      fallback = true;
      resolve(undefined);
    });
  });
}

export async function switchWorkspace(workspace, refresh, discard, expected) {
  const ticket = generation;
  if (dirty && damaged.has(mode) && discard?.()) {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    dirty = saveFailed = false;
    notify(true, '', true);
  }
  if (workspace !== mode && !flushChanges()) return false;
  const unlock = fallback ? undefined : await acquire(workspace, true);
  if (ticket !== generation || (expected && (unlock === null || damaged.has(workspace))) || (workspace !== mode && !flushChanges())) {
    unlock?.();
    return false;
  }
  const owner = ++generation;
  release?.();
  release = unlock;
  mode = workspace;
  waiting = unlock === null;
  if (!dirty) state = expected ?? loadWorkspace();
  if (waiting) acquire(mode, false).then(grant => {
    if (owner !== generation) return grant?.();
    release = grant;
    waiting = false;
    if (!dirty) state = loadWorkspace();
    refresh();
  });
  return true;
}
