import { collect, feeds } from '../domain/feeds.mjs';
export { feeds };

const publicSite = ['https://matchmappe.de', 'https://jobsearch-fieldbook.onrender.com', 'https://fieldbook.chirac-berlin.de'].includes(globalThis.location?.origin);
const endpoint = publicSite ? 'https://fieldbook-ingestion-staging-9iai.onrender.com/api/listings' : '/api/listings';

export function usesSharedListings() {
  return publicSite || !!document.querySelector('meta[name="fieldbook-shared"]');
}

function parseXml(text) {
  const xml = new DOMParser().parseFromString(text, 'application/xml');
  if (xml.querySelector('parsererror') || xml.documentElement.localName !== 'workzag-jobs'
    || xml.querySelector('workzag-jobs > :not(position)')) throw Error('Invalid Personio board');
  return [...xml.querySelectorAll('position')].map(position => {
    const field = name => position.querySelector(`:scope > ${name}`)?.textContent?.trim() ?? '';
    return {
      id: field('id'), name: field('name'), createdAt: field('createdAt'), schedule: field('schedule'), employmentType: field('employmentType'),
      offices: [...position.querySelectorAll('office')].map(node => node.textContent.trim()),
      sections: [...position.querySelectorAll('jobDescription')].map(node => ({
        name: node.querySelector('name')?.textContent, value: node.querySelector('value')?.textContent,
      })),
    };
  });
}

async function load(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (response.status !== 200) throw Error(`HTTP ${response.status}`);
  return response.text();
}

export function retainSnapshot(previous, entry) {
  if (entry.checkedAt && Array.isArray(entry.jobs) && !entry.partial) return entry;
  return { ...entry, stale: true, checkedAt: previous?.checkedAt, jobs: previous?.jobs ?? [] };
}

export async function refreshLiveFeeds(cache = {}) {
  const attemptedAt = new Date().toISOString();
  const failed = (key, error) => retainSnapshot(cache[key], { key, attemptedAt, error: error.message });
  if (location.protocol !== 'file:') {
    try {
      const response = await fetch(endpoint, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(12000) });
      if (response.status !== 404 || usesSharedListings()) {
        if (!response.ok) throw Error('Shared listings unavailable');
        const entries = await response.json();
        return feeds.map(({ key }) => retainSnapshot(cache[key], entries.find(entry => entry.key === key) || { key }));
      }
    } catch (error) {
      return feeds.map(({ key }) => failed(key, error));
    }
  }
  // Standalone builds and static hosting have no worker endpoint.
  return Promise.all(feeds.map(async source => {
    try {
      if (source.ats==='SuccessFactors' || 'nationwide' in source) throw Error('Shared ingestion required');
      const records = await collect(source, load, parseXml, attemptedAt);
      return { key: source.key, checkedAt: attemptedAt, attemptedAt, jobs: records.map(r => r.job).filter(Boolean) };
    } catch (error) {
      return failed(source.key, error);
    }
  }));
}
