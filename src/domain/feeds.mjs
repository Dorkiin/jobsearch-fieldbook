import { descriptionLanguage, isBerlin, isFullTime, plainText, workingLanguage } from '../domain/listings.mjs';
import { canonicalUrl, sourceUrl } from '../domain/fieldbook.mjs';

export const feeds = [
  { key: 'thinkcell', company: 'think-cell', ats: 'Greenhouse', board: 'thinkcellsoftware' },
  { key: 'autoscout', company: 'AutoScout24', ats: 'Greenhouse', board: 'autoscout24' },
  { key: 'planet', company: 'Planet', ats: 'Greenhouse', board: 'planetlabs' },
  { key: 'aboutyou', company: 'ABOUT YOU', ats: 'SmartRecruiters', board: 'ABOUTYOUGmbH' },
  { key: 'seven', company: 'Seven Senders', ats: 'SmartRecruiters', board: 'SevenSenders' },
  { key: 'flink', company: 'Flink', ats: 'SmartRecruiters', board: 'Flink3' },
  { key: 'scalable', company: 'Scalable Capital', ats: 'SmartRecruiters', board: 'ScalableGmbH' },
  { key: 'las', company: 'LAS Art Foundation', ats: 'Personio', board: 'light-art-space-ggmbh' },
  { key: '1komma5', company: '1KOMMA5°', ats: 'Personio', board: '1komma5grad' },
];

const berlinDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
const validId = value => /^\d+(?:-\d+)*$/.test(String(value ?? ''));
const roleDescription = (sections = {}) => [sections.qualifications?.text, sections.jobDescription?.text, sections.additionalInformation?.text]
  .filter(Boolean).map(plainText).join('\n\n');

function arrangementFromPosting(text) {
  const normal = text.replace(/\s+/g, ' ');
  if (/\b(?:remote from germany|remote within germany|remote anywhere in germany)\b/i.test(normal)) return 'Remote from Germany';
  if (/\b(?:hybrid (?:working model|role|work arrangement|workplace)|workplace(?: type)?\s*:\s*hybrid)\b/i.test(normal)) return 'Hybrid';
  if (/\b(?:on[ -]site (?:role|position)|workplace(?: type)?\s*:\s*on[ -]site|this (?:role|position) (?:is|requires) on[ -]site)\b/i.test(normal)) return 'On-site';
  return 'Unspecified';
}

function fromPublicFeed(source, raw, feedId, observed, salary) {
  if (raw.deadline && Number.isFinite(Date.parse(raw.deadline)) && Date.parse(raw.deadline) < Date.parse(observed)) return null;
  if (!raw.berlin || !isFullTime({ title: raw.title, schedule: raw.schedule, text: raw.description })) return null;
  const adLanguage = raw.language || descriptionLanguage(raw.description);
  const languageEvidence = workingLanguage(adLanguage, raw.description);
  if (!['confirmed', 'english-ad'].includes(languageEvidence)) return null;
  const hasAnnualEur = salary.currency === 'EUR' && salary.period === 'YEARLY';
  return {
    feedId, canonicalId: feedId,
    role: raw.title.trim(), company: source.company, ats: source.ats,
    url: sourceUrl(raw.url), location: 'Berlin',
    arrangement: raw.arrangement && raw.arrangement !== 'Unspecified' ? raw.arrangement : arrangementFromPosting(raw.description),
    employment: 'Full-time', languageEvidence,
    language: languageEvidence === 'confirmed' ? 'English' : '',
    open: 'Listed by employer', checked: berlinDate.format(new Date(observed)), published: raw.published ?? '',
    posting: raw.description.slice(0, 10000), mustHaves: (raw.requirements ?? '').slice(0, 3000),
    salaryType: hasAnnualEur ? salary.type : 'Unknown', salaryBasis: salary.basis ?? 'Unspecified',
    salaryMin: hasAnnualEur ? salary.min : null, salaryMax: hasAnnualEur ? salary.max : null,
    salaryUrl: hasAnnualEur ? sourceUrl(salary.source) : '',
  };
}


export function entryPoint(source) {
  if (source.ats === 'Greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${source.board}/jobs?content=true`;
  if (source.ats === 'Personio') return `https://${source.board}.jobs.personio.de/xml?language=en`;
  return `https://api.smartrecruiters.com/v1/companies/${source.board}/postings`;
}

export function disclosure(posted, estimate, url, observed) {
  for (const [pay, type] of [[posted, 'Employer-posted'], [estimate, 'Third-party estimate']]) {
    const source = pay === posted ? url : sourceUrl(pay?.source) || pay?.method;
    if (!source || !(Number(pay?.min) > 0) || !Number.isFinite(Number(pay.max)) || Number(pay.max) < Number(pay.min)) continue;
    return { type, min: Number(pay.min), max: Number(pay.max), currency: pay.currency ?? null,
      period: pay.period ?? null, basis: pay.basis ?? null, source, date: pay.date ?? null, observed };
  }
  return { type: 'Unknown', observed };
}

// Fields share a run, partition and observation time unless the evidence specifies another source.
function provenance(record, observed, derivedUrl) {
  const fields = {};
  const derived = ['id', 'canonicalId', 'feedId', 'open', 'checked', 'arrangement', 'employment', 'languageEvidence', 'language'];
  for (const [field, value] of Object.entries({ ...record.job, title: record.title, req: record.req,
    location: record.location, url: record.url, id: record.id, salary: record.salary.type })) {
    if (value == null || ['', 'Unknown', 'Unspecified'].includes(value)) fields[field] = 'unknown';
    else if (field.startsWith('salary')) fields[field] = record.salary.type;
    else if (['ats', 'company'].includes(field)) fields[field] = 'registry';
    else if (derived.includes(field) || (field === 'url' && derivedUrl)) fields[field] = 'derived';
    else fields[field] = 'employer';
  }
  if (record.job) fields['job.location'] = 'derived';
  return { observed, source: record.partition, fields };
}

export function normalize(source, rows, observed) {
  const vacancies = new Map();
  for (const raw of rows) {
    const url = canonicalUrl(raw.url);
    if (!url || !raw.title?.trim()) throw Error('Invalid employer posting');
    const req = String(raw.req ?? '').trim();
    const location = raw.location?.trim() || '';
    const id = [source.key, req ? 'req:' + req : url, location.toLowerCase()].map(encodeURIComponent).join(':');
    const salary = disclosure(raw.compensation, raw.estimate, url, observed);
    const job = fromPublicFeed(source, raw, id, observed, salary);
    const record = { id, req, location, title: raw.title, url, salary, job, partition: raw.partition };
    const prior = vacancies.get(id);
    const postings = prior?.postings ?? [];
    postings.push({ url, title: raw.title, partition: raw.partition });
    if (!prior || (!prior.job && job) || (job?.languageEvidence === 'confirmed' && prior.job?.languageEvidence !== 'confirmed')) {
      vacancies.set(id, { ...record, postings, evidence: provenance(record, observed, raw.derivedUrl) });
    }
  }
  return [...vacancies.values()];
}

async function greenhouse(base, load) {
  const data = JSON.parse(await load(base));
  if (!Array.isArray(data.jobs) || data.meta?.total !== data.jobs.length) throw Error('Incomplete Greenhouse board');
  return data.jobs.map(job => ({
    id: job.id, req: job.requisition_id, location: job.location?.name, partition: base,
    title: job.title, url: job.absolute_url, language: job.language, description: plainText(job.content),
    berlin: isBerlin(job.location?.name ?? ''), published: job.first_published, deadline: job.application_deadline,
    schedule: (job.metadata ?? []).filter(field => /^(?:employment type|job type|schedule|work schedule|time type)$/i.test(field.name)).flatMap(field => field.value ?? []).join(' '),
  }));
}

async function smart(base, load) {
  const listings = new Map();
  let total;
  do {
    const page = `${base}?limit=100&offset=${listings.size}`;
    const data = JSON.parse(await load(page));
    total ??= data.totalFound;
    if (!Number.isSafeInteger(total) || total < 0 || data.totalFound !== total || !Array.isArray(data.content)
      || (!data.content.length && listings.size < total)) throw Error('Incomplete SmartRecruiters page');
    for (const job of data.content) {
      if (!validId(job.id) || listings.has(String(job.id))) throw Error('Invalid or overlapping pages');
      listings.set(String(job.id), { job, page });
    }
  } while (listings.size < total);
  if (listings.size !== total) throw Error('Inconsistent posting count');
  const rows = [];
  for (const [id, listing] of listings) {
    let { job, page } = listing;
    const berlin = isBerlin(job.location?.city ?? '', job.location?.country);
    if (berlin && isFullTime({ title: job.name, schedule: job.typeOfEmployment?.label })
      && (!job.language?.code || /^en\b/i.test(job.language.code))) {
      page = `${base}/${id}`;
      const detail = JSON.parse(await load(page));
      if (String(detail.id) !== id || !detail.jobAd?.sections || detail.active === false) throw Error('Incomplete posting details');
      job = { ...job, ...detail };
    }
    const sections = job.jobAd?.sections;
    rows.push({
      id, derivedUrl: !job.postingUrl, req: job.refNumber, partition: page, title: job.name,
      url: job.postingUrl || `https://jobs.smartrecruiters.com/${base.split('/').at(-2)}/${id}`,
      location: [job.location?.city, job.location?.country].filter(Boolean).join(', '),
      berlin: berlin && Boolean(sections), published: job.releasedDate, language: job.language?.code,
      schedule: job.typeOfEmployment?.label, description: roleDescription(sections),
      requirements: plainText(sections?.qualifications?.text), compensation: job.compensation,
      arrangement: job.location?.hybrid ? 'Hybrid' : job.location?.remote ? 'Remote from Germany' : 'Unspecified',
    });
  }
  return rows;
}

export async function collect(source, load, parseXml, observed) {
  const base = entryPoint(source);
  let rows;
  if (source.ats === 'Greenhouse') rows = await greenhouse(base, load);
  else if (source.ats === 'SmartRecruiters') rows = await smart(base, load);
  else rows = parseXml(await load(base)).map(({ id, name, offices, createdAt, schedule, sections }) => {
    const description = sections.map(section => plainText(section.value)).join('\n\n');
    return {
      id, derivedUrl: true, title: name, partition: base, url: new URL(`/job/${id}?language=en`, base).href,
      location: offices.slice().sort().join(', '), berlin: offices.some(place => isBerlin(place)),
      published: createdAt, schedule, description, language: descriptionLanguage(description),
      requirements: sections.filter(section => /profile|qualifications|requirements/i.test(section.name)).map(section => plainText(section.value)).join('\n'),
    };
  });
  if (rows.some(r => !validId(r.id))) throw Error('Missing posting ID');
  if (new Set(rows.map(r => String(r.id))).size !== rows.length) throw Error('Repeated posting in board');
  return normalize(source, rows, observed);
}
