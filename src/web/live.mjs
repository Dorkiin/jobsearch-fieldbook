import { collect, feeds as defaults } from '../domain/feeds.mjs';

const index = globalThis.document?.querySelector?.('meta[name="de-index"]')?.getAttribute('content');
export const feeds = index ? JSON.parse(decodeURIComponent(index)) : [...defaults];

const publicSite = ['https://matchmappe.de', 'https://jobsearch-fieldbook.onrender.com', 'https://fieldbook.chirac-berlin.de'].includes(globalThis.location?.origin);
const endpoint = publicSite && !index ? 'https://fieldbook-ingestion-staging-9iai.onrender.com/api/listings?market=de' : '/api/listings';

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
  const response = await fetch(url, { signal: AbortSignal.timeout(30000), credentials: 'omit', referrerPolicy: 'no-referrer' });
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
      // A Germany-wide gzip response can take over 20 seconds on mobile data.
      const response = await fetch(endpoint, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(60000) });
      if (response.status !== 404 || usesSharedListings() || index) {
        if (!response.ok) throw Error('Shared listings unavailable');
        const entries = await response.json();
        const byKey = new Map(entries.map(entry => [entry.key,entry]));
        if (publicSite && !index) {
          const additions = entries.filter(entry => /^de-[a-z0-9-]+$/.test(entry.key) && entry.company && entry.ats);
          feeds.splice(defaults.length, feeds.length, ...additions.map(({key,company,ats})=>({key,company,ats})));
        }
        return feeds.map(({ key }) => retainSnapshot(cache[key], byKey.get(key) || { key }));
      }
    } catch (error) {
      const keys = new Set(feeds.map(feed => feed.key));
      if (publicSite && !index) for (const key of Object.keys(cache)) if (key.startsWith('de-')) keys.add(key);
      return Array.from(keys, key => failed(key, error));
    }
  }
  if (index) return feeds.map(({key}) => failed(key, Error('Shared index required')));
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
