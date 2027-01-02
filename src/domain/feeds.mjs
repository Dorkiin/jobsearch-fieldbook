import { retailFeeds, retailFields, storeRole, boutiques } from '../domain/retail.mjs';
import { descriptionLanguage, isBerlin, isFullTime, missingSchedule, plainText, workingLanguage } from '../domain/listings.mjs';
import { canonicalUrl, sourceUrl } from '../domain/matchmappe.mjs';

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
  { key: 'wooga', company: 'Wooga', ats: 'Greenhouse', board: 'wooga' },
  { key: 'tripledot', company: 'Tripledot Studios', ats: 'Greenhouse', board: 'tripledotstudios' },
  ...retailFeeds,
  { key: 'amazon-de', company: 'Amazon', nationwide: true, ats: 'Amazon Jobs', budget: 32,
    endpoint: 'https://www.amazon.jobs/en/search.json?country=DEU&result_limit=100' },
  { key: 'nvidia-de', company: 'NVIDIA', nationwide: true, ats: 'Workday', budget: 120,
    endpoint: 'https://jobs.nvidia.com/api/pcsx/search?domain=nvidia.com&location=Germany' },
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

function nationwideFields(raw) {
  const employment = /^full[ -]time$/i.test(raw.schedule) ? 'Full-time' : /^part[ -]time$/i.test(raw.schedule) ? 'Part-time' : 'Unspecified';
  const contract = /\b(?:working[ -]student\w*|werkstudent\w*|werkstudierende\w*)\b/i.test(raw.title) ? 'Working student'
    : raw.intern || /\b(?:intern(?:ship)?s?|praktik\w*)\b/i.test(raw.title) ? 'Internship' : '';
  return { nationwide: true, location: raw.location, employment, contract: contract || raw.contract || '' };
}

function fromPublicFeed(source, raw, feedId, observed, salary) {
  if (raw.deadline && Number.isFinite(Date.parse(raw.deadline)) && Date.parse(raw.deadline) < Date.parse(observed)) return null;
  if (source.nationwide && !source.endpoint && /\b(?:initiativbewerbung\w*|talent ?pool|general application|open application|expression of interest|talent community|speculative application|unsolicited application|spontanbewerbung)\b/iu.test(raw.title)) return null;
  const retail=!!source.segment;
  const hours = {title:raw.title,schedule:raw.schedule,text:raw.description};
  const fullTime = isFullTime(hours);
  const allowUnknown = source.ats==='Greenhouse' && missingSchedule(hours);
  if (retail) {
    const local=source.city==='Berlin' ? isBerlin(raw.location || '') : raw.location?.toLowerCase().includes(source.city.toLowerCase());
    if (!local || !storeRole(raw.title)) return null;
  } else if (!source.nationwide && (!raw.berlin || (!allowUnknown && !fullTime))) return null;
  const adLanguage = raw.language || descriptionLanguage(raw.description);
  const languageEvidence = workingLanguage(adLanguage, raw.description);
  if (!retail && !source.nationwide && !['confirmed', 'english-ad'].includes(languageEvidence)) return null;
  const hasAnnualEur = salary.currency === 'EUR' && salary.period === 'YEARLY';
  return {
    feedId, canonicalId: feedId,
    role: raw.title.trim(), company: source.company, ats: source.ats,
    url: sourceUrl(raw.url), location: 'Berlin',
    arrangement: raw.arrangement && raw.arrangement !== 'Unspecified' ? raw.arrangement : arrangementFromPosting(raw.description),
    employment: fullTime ? 'Full-time' : 'Unspecified', languageEvidence,
    language: languageEvidence === 'confirmed' ? 'English' : '',
    open: 'Listed by employer', checked: berlinDate.format(new Date(observed)), published: raw.published ?? '',
    posting: raw.description.slice(0, 10000), mustHaves: (raw.requirements ?? '').slice(0, 3000),
    salaryType: hasAnnualEur ? salary.type : 'Unknown', salaryBasis: salary.basis ?? 'Unspecified',
    salaryMin: hasAnnualEur ? salary.min : null, salaryMax: hasAnnualEur ? salary.max : null,
    salaryUrl: hasAnnualEur ? sourceUrl(salary.source) : '',
    ...(retail ? retailFields(source,{...raw,language:adLanguage}) : {}),
    ...(source.nationwide ? nationwideFields(raw) : {}),
    ...(source.nationwide && !raw.description.trim() ? { summaryOnly: true } : {}),
    ...(raw.routeUnchecked ? { applicationRoute: 'Unverified', requisition: raw.req } : {}),
  };
}


export function entryPoint(source) {
  if (source.endpoint) return source.endpoint;
  if (source.ats === 'SuccessFactors') return 'https://jobs.1913group.com/search/?q=&locationsearch='+encodeURIComponent(source.city);
  if (source.ats === 'Greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${source.board}/jobs?content=true`;
  if (source.ats === 'Ashby') return 'https://api.ashbyhq.com/posting-api/job-board/' + encodeURIComponent(source.board);
  if (source.ats === 'Personio') return `https://${source.board}.jobs.personio.de/xml?language=${source.locale ?? (source.segment ? 'de' : 'en')}`;
  const base = `https://api.smartrecruiters.com/v1/companies/${source.board}/postings`;
  if (source.nationwide) return base+'?country=de';
  return source.segment ? base+'?country='+source.country+'&city='+encodeURIComponent(source.city) : base;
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
  const derived = ['id', 'canonicalId', 'feedId', 'open', 'checked', 'arrangement', 'employment', 'languageEvidence', 'language', 'hours', 'brand', 'contract', 'summaryOnly', 'applicationRoute', 'languageNotes'];
  for (const [field, value] of Object.entries({ ...record.job, title: record.title, req: record.req,
    location: record.location, url: record.url, id: record.id, salary: record.salary.type })) {
    if (value == null || ['', 'Unknown', 'Unspecified'].includes(value)) fields[field] = 'unknown';
    else if (field.startsWith('salary')) fields[field] = record.salary.type;
    else if (['ats', 'company', 'parent', 'segment'].includes(field)) fields[field] = 'registry';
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
  if (data.jobs.some(job => !validId(job.id) || !job.location?.name?.trim()) ||
    new Set(data.jobs.map(job => String(job.id))).size !== data.jobs.length) throw Error('Missing or repeated Greenhouse position');
  return data.jobs.map(job => ({
    id: job.id, req: job.requisition_id, location: job.location?.name, partition: base,
    title: job.title, url: job.absolute_url, language: job.language, description: plainText(job.content),
    berlin: isBerlin(job.location?.name ?? ''), published: job.first_published, deadline: job.application_deadline,
    schedule: (job.metadata ?? []).filter(field => /^(?:employment type|job type|schedule|work schedule|time type)$/i.test(field.name)).flatMap(field => field.value ?? []).join(' '),
  }));
}

async function smart(base, load, source) {
  const endpoint=base.split('?')[0];
  const listings = new Map();
  let total;
  do {
    const page = `${base}${base.includes('?') ? '&' : '?'}limit=100&offset=${listings.size}`;
    const data = JSON.parse(await load(page));
    if (data.offset != null && data.offset !== listings.size) throw Error('Wrong SmartRecruiters offset');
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
    if (source.segment && (job.location?.city?.toLowerCase() !== source.city.toLowerCase() || job.location?.country?.toLowerCase() !== source.country))
      throw Error('Unexpected retail market');
    if (source.nationwide && (!/^\d+$/.test(id) || job.location?.country?.toLowerCase() !== 'de' || job.active === false ||
      job.company?.identifier?.toLowerCase() !== source.board.toLowerCase())) throw Error('Unexpected German posting');
    // The German index uses the published summary and links to the official ad.
    // Fetching a detail for every listing would exhaust the shared request budget.
    const needsDetail = source.segment ? storeRole(job.name) : berlin && isFullTime({ title: job.name, schedule: job.typeOfEmployment?.label })
      && (!job.language?.code || /^en\b/i.test(job.language.code));
    if (!source.nationwide && needsDetail) {
      page = `${endpoint}/${id}`;
      const detail = JSON.parse(await load(page));
      if (String(detail.id) !== id || !detail.jobAd?.sections || detail.active === false) throw Error('Incomplete posting details');
      job = { ...job, ...detail };
    }
    const sections = job.jobAd?.sections;
    const custom = key=>job.customField?.find(item=>item.fieldLabel===key)?.valueLabel;
    if (source.segment && sections) {
      const link = new URL(job.postingUrl);
      const path = '/'+source.board+'/'+id;
      if (link.origin!=='https://jobs.smartrecruiters.com' || (link.pathname!==path && !link.pathname.startsWith(path+'-')))
        throw Error('Unexpected retail posting URL');
    }
    rows.push({
      id, derivedUrl: !job.postingUrl, req: job.refNumber ?? '', partition: page, title: job.name,
      url: job.postingUrl || `https://jobs.smartrecruiters.com/${source.board}/${id}`,
      routeUnchecked: source.nationwide && !sections,
      brand: custom('Brands'), contract: custom('Type of contract'),
      location: [source.segment && job.location?.address, job.location?.city, source.nationwide ? 'Germany' : job.location?.country].filter(Boolean).join(', '),
      berlin: berlin && Boolean(sections), published: job.releasedDate, language: job.language?.code,
      schedule: job.typeOfEmployment?.label, description: roleDescription(sections),
      intern: source.nationwide && job.typeOfEmployment?.id === 'internship',
      requirements: plainText(sections?.qualifications?.text), compensation: job.compensation,
      arrangement: job.location?.hybrid ? 'Hybrid' : job.location?.remote ? 'Remote from Germany' : 'Unspecified',
    });
  }
  return rows;
}

// A location on the posting is required. Generic EMEA and remote ads stay unscoped.
const germanPlaces = new Set([
  'aachen|ahlbeck|ahrensfelde|albstadt|altötting|augsburg|bad kissingen|bad liebenzell',
  'bad saulgau|bad zwischenahn|baden-württemberg|balingen|bayern|berlin|berlin brandenburg|bernau',
  'besigheim|biedenkopf|bielefeld|bochum|bonn|braunschweig|brehna|breidenbach',
  'bremen|bremerhaven|böblingen|chemnitz|cochem|cologne|cottbus|darmstadt',
  'deggendorf|dessau|dessau-roßlau|dorfen|dortmund|dresden|duisburg|dusseldorf',
  'düren|düsseldorf|emsdetten|eppingen|erding|erfurt|erlangen|essen',
  'ettenheim|euskirchen|falkensee|frankfurt|frankfurt am main|frankfurt oder|freiberg|freiburg',
  'freising|friedrichshafen|fürstenfeldbruck|fürth|fürth (bayern)|geislingen|gelsenkirchen|germering',
  'gersthofen|giessen|gießen|grimmen|gundelsheim|görlitz|göttingen|günzburg',
  'hagenow land|halberstadt|halle|halle (saale)|hamburg|hanau|hannover|hanover',
  'heidelberg|heilbronn|henstedt ulzburg|herford|heringsdorf|herne|herrenberg|herrsching am ammersee',
  'herzogenaurach|hettstedt|hildburghausen|hildesheim|homburg|idar-oberstein|ingolstadt|kaisheim',
  'kalefeld|kamp-lintfort|karlsruhe|kassel|kaufbeuren|kempten|kempten im allgäu|kiel',
  'kirchheim unter teck|knittlingen|kolitzheim|krefeld|köln|köpenick|laichingen|landau (pfalz)',
  'landau an der isar|landshut|lauf an der pegnitz|leipzig|leverkusen|lindern|lingen|luckenwalde',
  'ludwigsburg|löningen|lübeck|lüneburg|magdeburg|mainz|malchow|mannheim',
  'marburg|memmingen|meppen|merzig|metzingen|moers|munich|möhnesee',
  'mönchengladbach|mülheim|münchen|münsingen|münster|neubrandenburg|neuching|neumarkt in der oberpfalz',
  'neumünster|neustadt an der aisch|niederhambach|niedersachsen|norddeutschland|nordrhein-westfalen|northeim|nuremberg',
  'nürnberg|oberhausen|obersulm|ochtrup|offenbach|oldenburg|oranienburg|osnabrück',
  'ostdeutschland|otzberg|pfullendorf|potsdam|radolfzell|ravensburg|regensburg|remscheid',
  'rheinland-pfalz|riederich|rostock|röbel|rövershagen|saarbrücken|saarlouis|sachsen',
  'schwarzheide|schwenningen|schwerin|schwäbisch gmünd|schwäbisch hall|siegburg|singen|soltau',
  'sottrum|starnberg|stockach|stralsund|strausberg|stuttgart|süddeutschland|tegernsee',
  'templin|thüringen|titisee-neustadt|treptow|trier|uckermark|uedem|ulm',
  'ulmen|vaihingen|vöhringen|wangen|waren an der müritz|wasserburg|weimar|werne',
  'wertheim|wesel|wetzlar|wiesbaden|winsen|winsen (luhe)|wismar|wittstock dosse',
  'wolfenbüttel|wolfratshausen|wolfsburg|wuppertal|wustermark|würzburg|zwickau|ückeritz'
].flatMap(group => group.split('|')));

export function germanLocation(place, personio) {
  if (!place || /\b(?:outside|except|excluding|außer|ausgenommen)\s+(?:germany|deutschland)\b/iu.test(place)) return false;
  if (/\b(?:germany|deutschland|deutschlandweit)\b/iu.test(place) || /,\s*deu(?:$|[;|/])/iu.test(place)) return true;
  return place.split(/\s*[;|/]\s*/).some(part => {
    // Don't turn Berlin, CT or Hamburg, NY into German vacancies.
    if (/^[^,]+,\s*(?:[a-z]{2}|usa|united states|canada|australia|united kingdom)(?:,|$)/i.test(part.trim())) return false;
    const normalized = part.trim().toLowerCase().replace(/\s*\((?:hybrid|remote|on-site|\d{5})\)$/u, '');
    if (germanPlaces.has(normalized)) return true;
    if (/^(?:Hybrid - )?(?:Berlin|Munich|Hamburg|Frankfurt)(?:, (?:Berlin|Munich|Hamburg|Frankfurt))+$/iu.test(part.trim())) return true;
    if (!personio) {
      const city = normalized.split(', ').at(-1);
      return /\(\d{5}\)$/.test(part) && germanPlaces.has(city);
    }
    // Personio offices often include a location type, a branch name or a district.
    const office = normalized.replace(/^(?:filiale|lumas|shop|region|outlet|store) /u, '').replace(/ (?:office|store|ho|outlet|headquarter)$/u, '');
    if (/^(?:deutschlandweit|bundesweit|remote de|berlin brandenburg|insel usedom oder kühlungsborn)$/iu.test(office)) return true;
    const words = office.split(/[ ,–-]+/u);
    return germanPlaces.has(office) || germanPlaces.has(office.split(' - ')[0]) || (!office.includes(',') && germanPlaces.has(words[0])) || /^(?:berlin|hamburg|frankfurt), (?:hq|mitte|alstertal|europapassage|neuer wall|roßmarkt)$/iu.test(office);
  });
}

export async function collect(source, load, parseXml, observed) {
  const base = entryPoint(source);
  let rows;
  if (source.ats === 'Greenhouse') rows = await greenhouse(base, load);
  else if (source.ats === 'SmartRecruiters') rows = await smart(base, load, source);
  else if (source.ats === 'SuccessFactors') rows = await boutiques(base,load);
  else rows = parseXml(await load(base)).map(({ id, name, offices, createdAt, schedule, employmentType, sections }) => {
    const sites = source.focused ? offices.filter(place => germanLocation(place,true) || source.officesDE?.has(place)) : offices.slice();
    // Field teams publish the state in the XML office and the assigned store area in the title.
    if (source.board === 'tmsgmbh' && sites.length && sites.every(site => source.officesDE?.has(site))) {
      const area = name?.split(/\b(?:großraum|region)\s+/iu).at(1)
        ?? name?.match(/(?:filialleiter|abteilungsleiter|department manager|handel fashion)\s*(?:\([mwdxf/ ]+\))?\s+([\p{L} .-]+)$/iu)?.[1];
      if (area?.trim()) sites.unshift(area.trim());
    }
    const namedCity = name?.match(/\b(Berlin|München|Stuttgart|Frankfurt am Main|Düsseldorf|Köln|Hamburg|Leipzig)(?:[- ][\p{L}]+)?$/u)?.[1];
    if (source.focused && namedCity && !sites.length && offices.length && offices.every(place=>place==='Remote')) sites.push(namedCity);
    const description = sections.map(section => plainText(section.value)).filter(Boolean).join('\n\n');
    return {
      id, contract:employmentType, derivedUrl: true, title: name, partition: base, url: new URL(`/job/${id}?language=${source.locale ?? (source.segment ? 'de' : 'en')}`, base).href,
      location: sites.sort().join(source.nationwide ? ' / ' : ', '), berlin: offices.some(place => isBerlin(place)),
      published: createdAt, schedule, description, language: descriptionLanguage(description),
      requirements: sections.filter(section => /profile|qualifications|requirements|\bprofil\b|mitbring|bringst du mit|wiedererkennst|voraussetzungen|anforderungen/i.test(section.name)).map(section => plainText(section.value)).join('\n'),
    };
  });
  if (source.ats === 'Personio' && rows.some(r => !r.title?.trim())) throw Error('Missing Personio title');
  if (rows.some(r => !validId(r.id))) throw Error('Missing posting ID');
  if (new Set(rows.map(r => String(r.id))).size !== rows.length) throw Error('Repeated posting in board');
  if (source.ats==='Greenhouse' && source.segment) for (const row of rows) {
    const link=new URL(row.url);
    if (link.username || link.password || !['https://job-boards.eu.greenhouse.io','https://job-boards.greenhouse.io'].includes(link.origin)
      || link.pathname!=='/'+source.board+'/jobs/'+row.id) throw Error('Unexpected retail application route');
    if (link.searchParams.get('gh_jid')===String(row.id)) link.searchParams.delete('gh_jid');
    row.url=link.href;
  }
  if (source.nationwide && source.ats !== 'SmartRecruiters') {
    rows = rows.filter(row => source.focused ? Boolean(row.location) : germanLocation(row.location, source.ats === 'Personio'));
  }
  return normalize(source, rows, observed);
}
