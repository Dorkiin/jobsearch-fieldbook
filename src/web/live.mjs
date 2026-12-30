import { descriptionLanguage, isBerlin, isFullTime, plainText, workingLanguage } from '../domain/listings.mjs';
import { sourceUrl } from '../domain/fieldbook.mjs';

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
const validId = value => /^[\d-]+$/.test(String(value ?? ''));
function roleDescription(sections = {}) {
  const extra = plainText(sections.additionalInformation?.text);
  return [plainText(sections.qualifications?.text), plainText(sections.jobDescription?.text),
    extra && 'Additional information\n' + extra].filter(Boolean).join('\n\n');
}

function arrangementFromPosting(text) {
  const normal = text.replace(/\s+/g, ' ');
  if (/\b(?:remote from germany|remote within germany|remote anywhere in germany)\b/i.test(normal)) return 'Remote from Germany';
  if (/\b(?:hybrid (?:working model|role|work arrangement|workplace)|workplace(?: type)?\s*:\s*hybrid)\b/i.test(normal)) return 'Hybrid';
  if (/\b(?:on[ -]site (?:role|position)|workplace(?: type)?\s*:\s*on[ -]site|this (?:role|position) (?:is|requires) on[ -]site)\b/i.test(normal)) return 'On-site';
  return 'Unspecified';
}

async function load(url, format = 'json') {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return format === 'text' ? response.text() : response.json();
}

function fromPublicFeed(source, raw) {
  if (!validId(raw.id) || !raw.title?.trim() || !sourceUrl(raw.url)) return null;
  if (raw.deadline && Number.isFinite(Date.parse(raw.deadline)) && Date.parse(raw.deadline) < Date.now()) return null;
  if (!raw.berlin || !isFullTime({ title: raw.title, schedule: raw.schedule, text: raw.description })) return null;
  const adLanguage = raw.language || descriptionLanguage(raw.description);
  const languageEvidence = workingLanguage(adLanguage, raw.description);
  if (!['confirmed', 'english-ad'].includes(languageEvidence)) return null;
  const pay = raw.compensation;
  const hasAnnualEur = pay?.currency === 'EUR' && pay.period === 'YEARLY' && Number(pay.min) > 0 && Number(pay.max) >= Number(pay.min);
  return {
    feedId: `${source.key}:${raw.id}`,
    role: raw.title.trim(), company: source.company, ats: source.ats,
    url: sourceUrl(raw.url), location: 'Berlin',
    arrangement: raw.arrangement && raw.arrangement !== 'Unspecified' ? raw.arrangement : arrangementFromPosting(raw.description),
    employment: 'Full-time', languageEvidence,
    language: languageEvidence === 'confirmed' ? 'English' : '',
    open: 'Listed by employer', checked: berlinDate.format(new Date()), published: raw.published ?? '',
    posting: raw.description.slice(0, 10000), mustHaves: (raw.requirements ?? '').slice(0, 3000),
    salaryType: hasAnnualEur ? 'Employer-posted' : 'Unknown', salaryBasis: 'Unspecified',
    salaryMin: hasAnnualEur ? Number(pay.min) : null, salaryMax: hasAnnualEur ? Number(pay.max) : null,
    salaryUrl: hasAnnualEur ? sourceUrl(raw.url) : '',
  };
}

async function greenhouse(source) {
  const data = await load(`https://boards-api.greenhouse.io/v1/boards/${source.board}/jobs?content=true`);
  if (!Array.isArray(data.jobs)) throw new Error('Unrecognised job feed');
  return data.jobs.map(job => ({
    id: job.id, title: job.title, url: job.absolute_url, language: job.language, description: plainText(job.content),
    berlin: isBerlin(job.location?.name ?? ''), published: job.first_published, deadline: job.application_deadline,
    schedule: (job.metadata ?? []).filter(field => /^(?:employment type|job type|schedule|work schedule|time type)$/i.test(field.name)).flatMap(field => field.value ?? []).join(' '),
  }));
}

async function smartRecruiters(source) {
  const base = `https://api.smartrecruiters.com/v1/companies/${source.board}/postings`;
  const listings = [];
  let offset = 0;
  let total;
  do {
    const data = await load(`${base}?limit=100&offset=${offset}`);
    if (!Array.isArray(data.content)) throw new Error('Unrecognised job feed');
    listings.push(...data.content);
    offset += data.content.length;
    total = Number(data.totalFound ?? offset);
    if (!data.content.length) break;
  } while (offset < total && offset < 1000);

  const candidates = listings.filter(job => validId(job.id) && isBerlin(job.location?.city ?? '', job.location?.country)
    && isFullTime({ title: job.name, schedule: job.typeOfEmployment?.label })
    && (!job.language?.code || /^en\b/i.test(job.language.code)));
  const results = [];
  let failed = 0;
  for (let first = 0; first < candidates.length; first += 5) {
    const batch = await Promise.allSettled(candidates.slice(first, first + 5).map(job => load(`${base}/${job.id}`)));
    for (const result of batch) {
      if (result.status === 'rejected') { failed++; continue; }
      const job = result.value;
      if (job.active === false) continue;
      results.push({
        id: job.id, title: job.name, url: job.postingUrl, language: job.language?.code,
        berlin: isBerlin(job.location?.city ?? '', job.location?.country), published: job.releasedDate,
        schedule: job.typeOfEmployment?.label, description: roleDescription(job.jobAd?.sections),
        requirements: plainText(job.jobAd?.sections?.qualifications?.text), compensation: job.compensation,
        arrangement: job.location?.hybrid ? 'Hybrid' : job.location?.remote ? 'Remote from Germany' : 'Unspecified',
      });
    }
  }
  if (failed && !results.length) throw new Error('Posting details unavailable');
  return { rows: results, partial: failed > 0 || offset < total };
}

async function personio(source) {
  const host = `https://${source.board}.jobs.personio.de`;
  const xml = new DOMParser().parseFromString(await load(`${host}/xml?language=en`, 'text'), 'application/xml');
  if (xml.querySelector('parsererror') || xml.documentElement.localName !== 'workzag-jobs') throw new Error('Unrecognised job feed');
  return [...xml.querySelectorAll('position')].map(position => {
    const field = name => position.querySelector(`:scope > ${name}`)?.textContent?.trim() ?? '';
    const locs = [...position.querySelectorAll('office')].map(office => office.textContent);
    const descriptions = [...position.querySelectorAll('jobDescription')].map(section => ({
      label: section.querySelector('name')?.textContent ?? '', text: plainText(section.querySelector('value')?.textContent ?? ''),
    }));
    const description = descriptions.map(section => section.text).join('\n\n');
    const id = field('id');
    return {
      id, title: field('name'), url: validId(id) ? `${host}/job/${id}?language=en` : '',
      berlin: locs.some(location => isBerlin(location)), published: field('createdAt'),
      schedule: field('schedule'), description, language: descriptionLanguage(description),
      requirements: descriptions.filter(section => /profile|qualifications|requirements/i.test(section.label)).map(section => section.text).join('\n'),
    };
  });
}

const adapters = { Greenhouse: greenhouse, SmartRecruiters: smartRecruiters, Personio: personio };

export async function refreshLiveFeeds() {
  const results = await Promise.allSettled(feeds.map(async source => {
    const data = await adapters[source.ats](source);
    const raw = Array.isArray(data) ? data : data.rows;
    return {
      key: source.key, checkedAt: new Date().toISOString(), partial: Boolean(data.partial),
      jobs: raw.map(row => fromPublicFeed(source, row)).filter(Boolean),
    };
  }));
  return results.map((result, index) => result.status === 'fulfilled' ? result.value : {
    key: feeds[index].key, error: result.reason?.message ?? 'Feed unavailable',
  });
}
