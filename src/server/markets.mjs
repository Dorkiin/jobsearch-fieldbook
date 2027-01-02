import { ashby, personio as extraPersonio, branchOffices } from './priority-boards.mjs';
import { regionalSmart, regionalPersonio, regionalGreenhouse, regionalAshby, regionalOffices } from './regional-boards.mjs';
import { feeds } from '../domain/feeds.mjs';

// Country-scoped feeds use their own keys so Berlin vacancies retain their history.
const smart = [
  ['BoschGroup','Bosch Group'],
  ['Continental','Continental'],
  ['METROMAKRO','METRO/MAKRO'],
  ['AccorHotel','AccorHotel'],
  ['Eurofins','Eurofins'],
  ['DeliveryHero','Delivery Hero'],
  ['SIXT','SIXT'],
  ['Vattenfall','Vattenfall'],
  ['RedBull','Red Bull'],
  ['SGS','SGS'],
  ['RolandBerger','Roland Berger'],
  ['Devoteam','Devoteam'],
  ['ZooplusSE','zooplus SE'],
  ['DreesSommerSE','Drees & Sommer SE'],
  ['Ramboll3','Ramboll'],
  ['DeutscheGlasfaser','Deutsche Glasfaser'],
  ['ALTEN','ALTEN'],
  ['SopraSteria1','Sopra Steria'],
  ['Ubisoft2','Ubisoft'],
  ['Omio','Omio'],
  ['Primark','Primark'],
  ['HMGroup','H&M Group'],
  ['SMCP','SMCP'],
  ['Salomon','Salomon'],
  ['KOSTALGroup','KOSTAL Group'],
  ['ArtemedSE','Artemed SE'],
  ['RobertBoschKrankenhausGmbH','Robert Bosch Krankenhaus GmbH'],
  ['DeutschePruefserviceGmbH','Deutsche Pruefservice GmbH'],
  ['UmdaschGroup','Umdasch Group'],
  ['ATUAuto-Teile-Unger','A.T.U Auto-Teile-Unger'],
  ['SWARCO','SWARCO'],
  ['ATParchitekteningenieure','ATP architekten ingenieure'],
  ['BayWaAG','BayWa AG'],
  ['Bertelsmann-Jobs','Bertelsmann-Jobs'],
  ['FinanzenNetGmbH','finanzen.net GmbH'],
  ['SAPITBusinessSysteme','SAP IT Business Systeme'],
  ['MiltenyiBiotec1','Miltenyi Biotec'],
  ['Netcompany1','Netcompany'],
  ['ABOUTYOUGmbH','ABOUT YOU SE & Co. KG'],
  ['SevenSenders','Seven Senders'],
  ['Flink3','Flink'],
  ['ScalableGmbH','Scalable GmbH'],
  ['JYSK','JYSK'],
];

const greenhouse = [
  ['anthropic', 'Anthropic'],
  ['vercel', 'Vercel'],
  ['chainguard', 'Chainguard'],
  ['unframe', 'Unframe'],
  ['descope', 'Descope'],
  ['airbnb', 'Airbnb'],
  ['wizinc', 'Wiz'],
  ['aloyoga', 'Alo Yoga'],
  ['quince', 'Quince'],
  ['projectaservicesgmbhcokg', 'A11 (portfolio jobs)'],
  ['wolt', 'Wolt'],
  ['deliveroo', 'Deliveroo'],
  ['dept', 'DEPT'],
  ['samsara', 'Samsara'],
  ['commercetools', 'commercetools'],
  ['intercom', 'Intercom'],
  ['zscaler', 'Zscaler'],
  ['reddit', 'Reddit'],
  ['flexport', 'Flexport'],
  ['blacklane', 'Blacklane'],
  ['workato', 'Workato'],
  ['databricks', 'Databricks'], ['celonis', 'Celonis'], ['mongodb', 'MongoDB'],
  ['gitlab', 'GitLab'], ['elastic', 'Elastic'], ['grafanalabs', 'Grafana Labs'],
  ['stripe', 'Stripe'], ['datadog', 'Datadog'], ['okta', 'Okta'], ['n26', 'N26'],
  ['sumup', 'SumUp'], ['hellofresh','HelloFresh'], ['caronsale','CarOnSale'],
  ['adyen','Adyen'], ['asana','Asana'], ['contentful','Contentful'], ['figma','Figma'],
];

const personio = [
  ['westwing', 'Westwing'],
  ['feldwerke', 'Feldwerke', 'de'],
  ['closed', 'Closed', 'de'],
  ['armedangels', 'ARMEDANGELS', 'de'],
  ['thomassabo', 'THOMAS SABO', 'de'],
  ['pier14', 'Pier 14', 'de'],
  ['brokeberlin', 'Broke+Schön', 'de'],
  ['pepco', 'PEPCO Germany', 'de'],
  ['lush', 'LUSH', 'de'],
  ['pegador', 'PEGADOR', 'de'],
  ['gruber', 'Gewandhaus Gruber', 'de'],
  ['seidensticker-gruppe', 'Seidensticker', 'de'],
  ['bekleidungshaus-bredl-gmbh', 'Bredl', 'de'],
  ['aktiv-schuh-handelsgesellschaft-mbh', 'Aktiv-Schuh', 'de'],
  ['senzera-gmbh-3', 'Senzera', 'de'],
  ['lumas', 'LUMAS', 'de'],
  ['stilfaser-gmbh', 'Stilfaser', 'de'],
  ['multiecom-1', 'Multiecom', 'de'],
  ['nobilis', 'NOBILIS GROUP', 'de'],
  ['paperandtea', 'Paper & Tea', 'de'],
  ['flexa', 'Flexa'],
  ['everphone', 'Everphone', 'de'],
  ['enerparc', 'ENERPARC', 'de'],
  ['instaffo', 'Instaffo', 'de'],
  ['getquin', 'getquin'],
  ['clark', 'CLARK'],
  ['1nce', '1NCE'],
  ['polarstern-gmbh', 'Polarstern', 'de'],
  ['belectric', 'BELECTRIC', 'de'],
  ['homeday', 'Homeday', 'de'],
  ['personio','Personio'], ['thermondo','thermondo', 'de'],
  ['ottonova','ottonova', 'de'], ['envelio','envelio', 'de'],
  ['capmo','Capmo', 'de'], ['1komma5grad','1KOMMA5°', 'de'], ['sungrow-emea','Sungrow EMEA'],
];

function market(ats, boards) {
  return boards.map(([board, company, locale]) => ({
    board, company, ats, key: 'de-' + board.toLowerCase(), nationwide: true,
    ...(locale ? { locale } : {}),
    budget: ats === 'SmartRecruiters' ? 32 : 3,
  }));
}

export const priorityBoards = [
  ...market('Personio', extraPersonio.map(([board, company]) => [board, company, 'de'])),
  ...market('Ashby', ashby),
].map(feed => ({ ...feed, focused: true, officesDE: branchOffices.get(feed.board) }));

export const regionalBoards = [
  ...market('Greenhouse', regionalGreenhouse),
  ...market('Ashby', regionalAshby),
  ...market('Personio', regionalPersonio.map(([board, company]) => [board, company, 'de'])),
].map(feed => ({
  ...feed, focused: feed.ats === 'Personio' || feed.ats === 'Ashby', officesDE: regionalOffices.get(feed.board),
}));

export const germanBoards = [
  ...market('Greenhouse', greenhouse),
  ...market('Personio', personio),
  ...market('SmartRecruiters', smart),
  ...market('SmartRecruiters', regionalSmart),
];

export const indexPilot = process.env.FIELDBOOK_DE_INDEX === '1';
// A supervised Render worker publishes Germany by default. Local runs require explicit opt-in.
const publish = process.env.FIELDBOOK_DE_PUBLISH ?? (process.env.RENDER_EXTERNAL_HOSTNAME === 'fieldbook-ingestion-staging-9iai.onrender.com' ? '1' : '0');
const pilotBoards = process.env.FIELDBOOK_DE_SUMMARIES === '1'
  ? germanBoards : germanBoards.filter(feed => feed.ats !== 'SmartRecruiters');
export const expanded = !indexPilot && publish === '1' && process.env.FIELDBOOK_SCHEDULE === '1';
const families = process.env.FIELDBOOK_DE_FAMILIES ?? (expanded ? '1' : '0');
const selected = indexPilot ? pilotBoards : expanded ? [...feeds, ...germanBoards] : feeds;
export const registry = (expanded || indexPilot) && families === '1' ? [...selected, ...priorityBoards, ...regionalBoards] : selected;
if (indexPilot && !process.env.FIELDBOOK_DB?.endsWith('.de-index.sqlite')) {
  throw Error('Germany pilot requires a separate .de-index.sqlite database');
}

// SmartRecruiters lists the same posting with and without a title suffix.
export function postingKey(job) {
  // Personio language editions share a requisition. Keep the original application URL on the job.
  if (/^https:\/\/[^/]+\.jobs\.personio\.(?:de|com)\/job\/\d+\/?(?:[?#]|$)/i.test(job.url))
    return job.url.split(/[?#]/)[0].replace(/\/$/, '');
  return job.url.replace(/^(https:\/\/jobs\.smartrecruiters\.com\/[^/]+\/\d+)(?:-.*|[?#].*)$/, '$1');
}

export function combineMarkets(entries, markets, seen = new Set()) {
  // Keep the richer Berlin detail when the nationwide board lists the same URL.
  for (const board of entries) {
    if (!board.key.startsWith('de-')) for (const job of board.jobs) seen.add(postingKey(job));
  }
  for (const entry of entries) {
    if (!entry.key.startsWith('de-')) continue;
    const { company, ats } = markets.get(entry.key);
    entry.company = company;
    entry.ats = ats;
    entry.jobs = entry.jobs.filter(job => {
      const key = postingKey(job);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return entries;
}

// Encode one employer at a time. A single JSON string for all German ads exceeded
// the worker heap. Keep only UTF-8 bytes and deduplication keys across boards.
export function marketBytes(boards, markets) {
  const seen = new Set();
  const encoded = [];
  for (const board of boards) {
    if (!markets.has(board.key)) continue;
    combineMarkets([board], markets, seen);
    encoded.push({key:board.key, body:Buffer.from(JSON.stringify(board))});
  }
  encoded.sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const chunks = [Buffer.from('[')];
  const comma = Buffer.from(',');
  for (const {body} of encoded) {
    if (chunks.length > 1) chunks.push(comma);
    chunks.push(body);
  }
  chunks.push(Buffer.from(']'));
  return Buffer.concat(chunks);
}
