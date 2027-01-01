import { validQualifications } from '../domain/qualifications.mjs';
import { validAnswer } from '../domain/answers.mjs';
import { defaultProfile, cvEntryFields, cvSections } from '../domain/matchmappe.mjs';
import { examples } from './demo.mjs';

// Existing deployments must keep their original keys and cross-tab lock names.
const prefix = globalThis.document?.querySelector?.('meta[name="storage-prefix"]')?.getAttribute('content')
  || 'matchmappe.v1.';
const keyFor = name => prefix + name;
const originals = new Map();
export function hasWorkspace() {
  try { return localStorage.getItem(keyFor('personal')) !== null; }
  catch { return true; } // Let recovery explain the storage error.
}
export let waiting = false;
export let fallback = !globalThis.navigator?.locks;
let release;
let generation = 0;

export const damaged = new Set();
export let saveFailed = false;
export function onSave(callback) {
  notify = callback;
}
let notify;
let dirty = false;
let saveTimer;

function read(key, fallback) {
  originals.delete(key);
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
export let state;

function write(key, data) {
  if (localStorage.getItem(keyFor(key)) !== originals.get(key)) return false;
  const raw = JSON.stringify(data);
  localStorage.setItem(keyFor(key), raw);
  originals.set(key, raw);
  return true;
}

// Reserve browser storage for CVs and tracker entries when boards include full descriptions.
export async function storeFeeds(cache) {
  let value = cache;
  if (Object.values(cache).some(entry => entry.jobs?.some(job => job.nationwide))) {
    const stream = new Blob([JSON.stringify(cache)]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    value = { gzip: btoa(binary) };
  }
  const update = () => write('live-feeds', value);
  return fallback ? update() : navigator.locks.request(keyFor('live-feeds'), update);
}

function validJob(job) {
  return typeof job?.role === 'string' && typeof job.company === 'string';
}

function usableRows(rows, valid, invalid) {
  const clean = Array.isArray(rows) ? rows.filter(valid) : [];
  if (!Array.isArray(rows) || clean.length !== rows.length) invalid();
  return clean;
}

export async function loadFeeds() {
  let cache = read('live-feeds', {});
  if (typeof cache?.gzip === 'string') {
    try {
      const bytes = Uint8Array.from(atob(cache.gzip), char => char.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      cache = await new Response(stream).json();
    } catch { damaged.add('live-feeds'); return {}; }
  }
  const feeds = {};
  for (const [key, entry] of Object.entries(cache ?? {})) {
    if (entry?.error) feeds[key] = entry;
    else if (Array.isArray(entry?.jobs)) {
      feeds[key] = { ...entry, jobs: usableRows(entry.jobs, job => validJob(job) && job.feedId, () => damaged.add('live-feeds')) };
    } else damaged.add('live-feeds');
  }
  return feeds;
}

export function loadWorkspace(workspace = mode) {
  const fallback = workspace === 'demo' ? structuredClone(examples) : { profile: { ...defaultProfile, roles: '', floor: 0 }, jobs: [] };
  damaged.delete(workspace);
  const data = read(workspace, fallback);
  return validateWorkspace(data, fallback, () => damaged.add(workspace));
}

function validateWorkspace(data, fallback, invalid) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    invalid();
    return fallback;
  }
  const clean = (rows, valid) => usableRows(rows, valid, invalid);
  const optionalText = value => value == null || typeof value === 'string';
  const hasId = row => typeof row?.id === 'string' && row.id.length > 0;
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  const jobText = ['location', 'language', 'application', 'submitted', 'posting', 'mustHaves', 'companyReports', 'requirement', 'letterWhy', 'letterProof', 'coverLetter'];
  data.jobs = clean(data.jobs, job => validJob(job) && hasId(job) && jobText.every(key => optionalText(job[key])));
  if (!record(data.profile)) invalid();
  const profile = data.profile = { ...fallback.profile, ...(record(data.profile) ? data.profile : {}) };
  check(profile, 'qualifications', validQualifications);
  if ('answers' in profile) profile.answers = clean(profile.answers, validAnswer);
  profile.achievements = clean(profile.achievements, item => hasId(item) && typeof item.text === 'string');
  function check(object, key, valid, replacement = undefined) {
    if (object[key] === undefined || valid(object[key])) return;
    invalid();
    object[key] = replacement;
  }
  for (const key of ['roles', 'location', 'language', 'basis', 'masterCv']) {
    check(profile, key, value => typeof value === 'string', fallback.profile[key]);
  }
  check(profile, 'cvStyle', style => style == null || (record(style) && Object.values(style).every(optionalText)));
  check(profile, 'cv', value => value == null || record(value));
  const cv = profile.cv;
  if (cv) {
    for (const { key } of cvSections) {
      if (key in cv) cv[key] = clean(cv[key], entry => hasId(entry) && cvEntryFields.every(field => optionalText(entry[field])));
    }
    check(cv, 'includePasted', value => typeof value === 'boolean');
    for (const key of ['name', 'email', 'phone', 'location', 'link', 'target', 'summary', 'importSource']) check(cv, key, optionalText);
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

const conflict = new Error('Another tab changed the saved data. Copy your edits before reloading.');
export function persist(message = '') {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    if (waiting || damaged.has(mode)) throw new Error('Incomplete workspace');
    if (!write(mode, state)) throw conflict;
  } catch (error) {
    dirty = saveFailed = true;
    notify(false, error === conflict ? conflict : undefined);
    return false;
  }
  const recovered = saveFailed;
  dirty = saveFailed = false;
  notify(true, message, recovered);
  return true;
}

export function originalData() {
  return originals.get(mode);
}

// A domain transfer must reject records that normal recovery would silently drop.
export function inspectCopy(raw) {
  const data = JSON.parse(raw);
  const reject = () => { throw Error('Incomplete workspace'); };
  if (!data?.profile || !Array.isArray(data.jobs) || !Array.isArray(data.profile.achievements)) reject();
  if (Object.keys(data.profile).some(key => ['__proto__','constructor','prototype'].includes(key))) reject();
  const collections = ['jobs', 'people', 'companies', 'savedSearches'];
  for (const [key, value] of Object.entries(data)) {
    if (key !== 'profile' && (!collections.includes(key) || !Array.isArray(value))) reject();
  }
  validateWorkspace(data, {profile:defaultProfile, jobs:[]}, reject);
  return data;
}

export function savedCopy() {
  if (mode !== 'personal' || waiting || damaged.has(mode) || !flushChanges()) return;
  const raw = originalData();
  if (raw && raw === localStorage.getItem(keyFor('personal'))) return raw;
}

// Only an empty destination with an exclusive lock may accept a copy. No replace mode.
export function canReceiveCopy() {
  return mode === 'personal' && !waiting && !fallback && !damaged.has(mode) &&
    !dirty && release != null && originalData() === null && !hasWorkspace();
}

export function installCopy(raw) {
  inspectCopy(raw);
  if (!canReceiveCopy()) throw conflict;
  localStorage.setItem(keyFor('personal'), raw);
  originals.set('personal', raw);
}

export function continueRecovery() {
  const raw = originalData();
  if (waiting || !damaged.has(mode) || typeof raw !== 'string') return;
  try {
    if (localStorage.getItem(keyFor(mode)) !== raw) {
      return 'The saved workspace changed. Copy your edits and reload before recovering.';
    }
    const suffix = crypto.getRandomValues(new Uint32Array(4)).join('-');
    const backup = keyFor(mode) + '.backup.' + suffix;
    if (localStorage.getItem(backup) !== null) return 'Backup already exists. Try again.';
    localStorage.setItem(backup, raw);
    if (localStorage.getItem(backup) !== raw) return 'Could not verify the backup. Saving remains paused.';
  } catch {
    return 'Could not back up the original data. Saving remains paused.';
  }
  damaged.delete(mode);
  if (!persist('Original backed up. Recovered records saved.')) {
    damaged.add(mode);
    return 'Backup created, but recovery could not be saved. Saving remains paused.';
  }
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

let erasing = false;
function clearPending() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  dirty = false;
  waiting = true;
  originals.clear();
}

export async function eraseLocalData() {
  const other = mode === 'personal' ? 'demo' : 'personal';
  const unlock = fallback ? undefined : await acquire(other, true);
  try {
    if (waiting || unlock === null) return 'Close the other editing tab and try again.';
    const owned = key => key.startsWith(keyFor(''));
    const keys = Object.keys(localStorage).filter(owned);
    clearPending();
    for (const key of keys) localStorage.removeItem(key);
    // Notify idle tabs too, even if the workspace was never saved.
    localStorage.setItem(keyFor('erased'), '1');
    localStorage.removeItem(keyFor('erased'));
    if (Object.keys(localStorage).some(owned)) throw Error('Storage changed');
  } catch {
    return 'Deletion incomplete. Clear site data in your browser and reload.';
  } finally {
    unlock?.();
  }
}

export function followStorage(key, refresh) {
  if (key === keyFor('erased') && !erasing) {
    erasing = true;
    clearPending();
    location.reload();
    return;
  }
  if (key === keyFor('live-feeds')) return refresh(true);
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
  if (dirty && damaged.has(mode) && discard) {
    if (!await discard() || ticket !== generation) return false;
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
