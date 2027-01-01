import { feeds } from '../domain/feeds.mjs';

// Germany-wide pilot uses separate source keys and its own database.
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

export const germanBoards = [
  ...market('Greenhouse', greenhouse),
  ...market('Personio', personio),
  ...market('SmartRecruiters', smart),
];

export const indexPilot = process.env.FIELDBOOK_DE_INDEX === '1';
// Summaries are for internal evaluation. Don't schedule the bulk provider by default.
const pilotBoards = process.env.FIELDBOOK_DE_SUMMARIES === '1'
  ? germanBoards : germanBoards.filter(feed => feed.ats !== 'SmartRecruiters');
export const registry = indexPilot ? pilotBoards : feeds;
if (indexPilot && !process.env.FIELDBOOK_DB?.endsWith('.de-index.sqlite')) {
  throw Error('Germany pilot requires a separate .de-index.sqlite database');
}
