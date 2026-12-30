import { collect, normalize } from '../domain/feeds.mjs';
import { plainText } from '../domain/listings.mjs';

// A requisition can list several German sites. Keep all sites on one application.
function places(names) {
  const values = [...new Set(names.filter(Boolean))].sort();
  if (!values.length) throw Error('Missing German location');
  return values.join(' / ');
}

async function amazon(base, load) {
  const rows = [];
  let total;
  do {
    const partition = base + '&offset=' + rows.length;
    const { error, hits, jobs } = JSON.parse(await load(partition));
    if (error || !Number.isInteger(hits) || hits < 0 || hits >= 10000 || (total !== undefined && total !== hits)
      || !Array.isArray(jobs) || jobs.length !== Math.min(100, hits - rows.length)) throw Error('Incomplete Amazon search');
    total = hits;
    for (const job of jobs) {
      const req = String(job.id_icims);
      if (!/^\d+$/.test(req) || !job.job_path?.startsWith('/en/jobs/' + req + '/') || !job.description)
        throw Error('Invalid Amazon posting');
      const cities = (job.locations ?? []).map(site => typeof site === 'string' ? JSON.parse(site) : site)
        .filter(site => (site.normalizedCountryCode ?? site.countryIso3a) === 'DEU').map(site => site.city || 'Germany');
      if (job.country_code === 'DEU' && !cities.length) cities.push(job.city || 'Germany');
      const requirements = plainText(job.basic_qualifications || '');
      rows.push({ req, title: plainText(job.title), location: places(cities), partition,
        url: 'https://www.amazon.jobs' + job.job_path, schedule: job.job_schedule_type,
        published: job.posted_date, intern: job.is_intern === true, requirements,
        description: [plainText(job.description), requirements, plainText(job.preferred_qualifications || '')].filter(Boolean).join('\n\n') });
    }
  } while (rows.length < total);
  return rows;
}

async function workday(source, load) {
  const base = source.endpoint;
  const paths = new Set();
  let total;
  do {
    const offset = paths.size;
    const body = JSON.stringify({ appliedFacets: { locationHierarchy1: [source.countryFacet] }, limit: 20, offset, searchText: '' });
    // POST pages share a URL. Partition by offset for replay and retries.
    const data = JSON.parse(await load(base + '?offset=' + offset, { url: base, body }));
    if (!offset) total = data.total;
    // Workday reports zero on subsequent pages.
    if (!Number.isInteger(total) || total < 0 || total >= 2000 || (data.total !== 0 && data.total !== total)
      || !Array.isArray(data.jobPostings) || data.jobPostings.length !== Math.min(20, total - offset))
      throw Error('Incomplete Workday search');
    for (const { externalPath } of data.jobPostings) {
      if (!/^\/job\/[^?#]+_JR\d+(?:-\d+)?$/.test(externalPath) || paths.has(externalPath)) throw Error('Invalid Workday page');
      paths.add(externalPath);
    }
  } while (paths.size < total);
  const rows = [];
  for (const path of paths) {
    const partition = base.slice(0, -5) + path;
    const { jobPostingInfo: job } = JSON.parse(await load(partition));
    if (!job?.posted || !job.canApply || !job.jobDescription || !/^JR\d+$/.test(job.jobReqId)
      || path.split('_').at(-1).split('-')[0] !== job.jobReqId) throw Error('Invalid Workday detail');
    const sites = [job.location, ...(job.additionalLocations ?? [])].filter(site => /^Germany(?:,|$)/.test(site));
    const url = new URL(job.externalUrl);
    if (url.origin !== new URL(base).origin || url.pathname !== '/' + source.board + path || url.username || url.password)
      throw Error('Unexpected Workday link');
    rows.push({ req: job.jobReqId, title: job.title, partition, url: url.href,
      location: places(sites.map(site => site.replace(/^Germany, /, ''))), schedule: job.timeType,
      description: plainText(job.jobDescription) });
  }
  return rows;
}

export async function collectBoard(source, load, parseXml, observed) {
  if (!source.nationwide) return collect(source, load, parseXml, observed);
  const rows = source.ats === 'Workday' ? await workday(source, load) : await amazon(source.endpoint, load);
  const records = normalize(source, rows, observed);
  if (records.length !== rows.length) throw Error('Duplicate requisition in paginated results');
  return records;
}
