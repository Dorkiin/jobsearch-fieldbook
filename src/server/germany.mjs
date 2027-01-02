import { descriptionScope } from './description-scope.mjs';
import { inventoryFamily } from './inventory-scope.mjs';
import { collect, normalize, germanLocation, entryPoint } from '../domain/feeds.mjs';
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

async function nvidia(source, load) {
  const positions = new Map();
  let total;
  do {
    const page = JSON.parse(await load(source.endpoint + '&start=' + positions.size));
    const data = page.data;
    if (page.status !== 200 || !Number.isInteger(data?.count) || data.count < 0 ||
      (total !== undefined && data.count !== total) || !Array.isArray(data.positions) ||
      data.positions.length !== Math.min(10, data.count - positions.size)) throw Error('Incomplete NVIDIA search');
    total = data.count;
    for (const { id, displayJobId } of data.positions) {
      if (!Number.isSafeInteger(id) || !/^JR\d+$/.test(displayJobId) || positions.has(id))
        throw Error('Invalid NVIDIA page');
      positions.set(id, displayJobId);
    }
  } while (positions.size < total);

  const rows = [];
  for (const [id, req] of positions) {
    const partition = 'https://jobs.nvidia.com/api/pcsx/position_details?domain=nvidia.com&position_id=' + id;
    const { status, data: job } = JSON.parse(await load(partition));
    if (status !== 200 || job?.id !== id || job.displayJobId !== req || !job.jobDescription ||
      job.publicUrl !== 'https://jobs.nvidia.com/careers/job/' + id) throw Error('Invalid NVIDIA detail');
    const sites = job.locations.filter(site => /^Germany(?:,|$)|^Remote - Germany$/.test(site))
      .map(site => site === 'Remote - Germany' ? 'Remote' : site.replace(/^Germany, /, ''));
    const url = new URL(job.positionUserActions.applyAction.applyUrl);
    if (url.origin !== 'https://nvidia.wd5.myworkdayjobs.com' || url.username || url.password ||
      !url.pathname.startsWith('/NVIDIAExternalCareerSite/job/') ||
      !new RegExp('_' + req + '(?:-\\d+)?(?:/apply){1,2}$').test(url.pathname)) throw Error('Unexpected NVIDIA application link');
    rows.push({ req, title: job.name, partition, url: job.publicUrl, routeUnchecked: true,
      location: places(sites), schedule: job.efcustomTextTimeType?.[0], intern: job.department === 'Intern',
      published: job.postedTs ? new Date(job.postedTs * 1000).toISOString() : '',
      description: plainText(job.jobDescription) });
  }
  return rows;
}

// Only for offline replay of feeds-6 snapshots.
async function workday(load) {
  const base = 'https://nvidia.wd5.myworkdayjobs.com/wday/cxs/nvidia/NVIDIAExternalCareerSite/jobs';
  const paths = new Set();
  let total;
  do {
    const offset = paths.size;
    const body = JSON.stringify({ appliedFacets: { locationHierarchy1: ['2fcb99c455831013ea52adc65f5d3254'] }, limit: 20, offset, searchText: '' });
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
    if (url.origin !== new URL(base).origin || url.pathname !== '/NVIDIAExternalCareerSite' + path || url.username || url.password)
      throw Error('Unexpected Workday link');
    rows.push({ req: job.jobReqId, title: job.title, partition, url: url.href,
      location: places(sites.map(site => site.replace(/^Germany, /, ''))), schedule: job.timeType,
      description: plainText(job.jobDescription) });
  }
  return rows;
}

function germanSite(site) {
  const address = site.address?.postalAddress;
  const country = address?.addressCountry?.trim();
  if (country ? !/^(?:DE|DEU|Germany|Deutschland)$/i.test(country) : !germanLocation(site.location,false)) return '';
  const label = site.location?.trim() || address?.addressLocality;
  return label && germanLocation(label,false) ? label : [label, 'Germany'].filter(Boolean).join(', ');
}

async function ashby(source, load, observed) {
  const partition = entryPoint(source);
  const { jobs } = JSON.parse(await load(partition));
  if (!Array.isArray(jobs)) throw Error('Incomplete Ashby board');
  const ids = new Set();
  const rows = [];
  for (const job of jobs) {
    if (typeof job.id !== 'string' || !job.id.trim() || ids.has(job.id) || typeof job.isListed !== 'boolean') throw Error('Invalid Ashby listing');
    ids.add(job.id);
    if (!job.isListed) continue;
    if (!job.title?.trim() || !job.location?.trim()) throw Error('Missing Ashby role or location');
    const offices = [job, ...(job.secondaryLocations ?? [])].map(site =>
      source.officesDE?.has(site.location) && !site.address?.postalAddress?.addressCountry
        ? site.location : germanSite(site)).filter(Boolean);
    if (!offices.length) continue;
    const url = new URL(job.jobUrl);
    const [,board,id,...tail] = url.pathname.split('/');
    if (url.origin !== 'https://jobs.ashbyhq.com' || url.username || url.password ||
        board?.toLowerCase() !== source.board.toLowerCase() || id !== job.id || tail.length)
      throw Error('Unexpected Ashby posting URL');
    const description = job.descriptionPlain?.trim() || plainText(job.descriptionHtml);
    rows.push({ req: job.id, title: job.title, partition, url: url.href, description,
      location: places(offices), published: job.publishedAt,
      schedule: job.employmentType?.replace(/([a-z])([A-Z])/g,'$1-$2'),
      intern: job.employmentType === 'Intern', arrangement: ({Remote:'Remote from Germany', Hybrid:'Hybrid', OnSite:'On-site'})[job.workplaceType] });
  }
  return normalize(source, rows, observed);
}

async function focusedBoard(source, load, parseXml, observed) {
  const records = source.ats === 'Ashby' ? await ashby(source, load, observed) : await collect(source, load, parseXml, observed);
  // Preserve the original four-family extraction when replaying archived boards.
  const family = source.legacyScope ? descriptionScope : inventoryFamily;
  return records.filter(({ job }) => job && family(job) &&
    !/\b(?:talent (?:community|network)|speculative application|future opportunities|talentpool|express interest)\b/i.test(job.role))
    .map(record => {
      if (!usableText(record.job.posting)) {
        record.job.summaryOnly = true;
        record.evidence.fields.summaryOnly = 'derived';
      }
      return record;
    });
}

export function usableText(text) {
  return (text ?? '').replace(/\s+/gu, ' ').trim().length >= 600;
}

export async function collectBoard(source, load, parseXml, observed) {
  if (source.focused) return focusedBoard(source, load, parseXml, observed);
  if (!source.endpoint) return collect(source, load, parseXml, observed);
  const rows = source.legacyWorkday ? await workday(load)
    : source.ats === 'Workday' ? await nvidia(source, load) : await amazon(source.endpoint, load);
  const records = normalize(source, rows, observed);
  if (records.length !== rows.length) throw Error('Duplicate requisition in paginated results');
  return records;
}
