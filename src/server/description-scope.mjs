// Retrieval budget only. This never hides an ad or establishes a candidate qualification.
import { storeRole } from '../domain/retail.mjs';

// Match the function in the title. A sector by itself is weak evidence, for
// example a finance director at a hotel or a salesperson for cloud products.
const academic = /\b(?:uni(?:versity)? lecturer|teaching assistant|studentische hilfskraft|hochschullehrer\w*|wissenschaftliche\w* hilfskraft|duales studium|studiengang|ph\.?d|doctoral|doctorate|post[ -]?doc\w*|professor\w*|dissertation|thesis|doktorand\w*|abschlussarbeit\w*|(?:bachelor|master)s?arbeit\w*|promotionsstelle\w*|wissenschaftliche\w* mitarbeiter\w*|research (?:assistant|fellow)|lecturer|dozent\w*|lehrstuhl\w*)\b/;
const outside = /\b(?:account (?:director|manager|executive)|einkau\w*|beschaffung\w*|procurement|category manager|recruit\w*|talent acquisition|customer success|business development|pre[ -]?sales|sales (?:manager|development|representative|executive|engineer)|vertrieb\w*|au[ßs]+endienst\w*|innendienst\w*|b2b|real estate|immobilien\w*)\b/;

const technology = [
  /\b(?:analytics|business intelligence|power ?bi|tableau|daten(?:analyse|analyst|bank|wissenschaft|architekt|management|integration|modell|plattform|visualisierung)\w*)\b/,
  /\b(?:data|bi)[- ](?:engineer|analys|scien|archite|warehous|platform|infrastruc|manage|qualit|governan|model|integrat|product|pipelin|visuali|specialist|strateg|ops|steward|develop|entwickl|consult|berater|reporting)\w*\b/,
  /\b(?:business|product|marketing|reporting|growth|web|digital|operations|risk|quantitative) analyst\w*\b|\bbusiness analysis\b/,
  /\b(?:etl|mlops|ml engineer\w*|artificial intelligence|machine learning|künstliche\w* intelligenz|(?:ki|ai)[- ](?:engineer|research|developer|entwickl|specialist|consultant|architect|solution)\w*)\b/,
  /\b(?:software\w*|front[ -]?end|back[ -]?end|full[ -]?stack|devops|devsecops|sre|webentwick\w*|anwendungsentwick\w*|informatik\w*|fachinformatik\w*|programmierer\w*|developer|firmware|programming|cyber ?security|cloud|site reliability)\b/,
  /\b(?:java|python|web|sap|mobile|javascript|php)[- ]entwickler\w*|\b(?:platform|systems?|security|infrastructure|qa|test automation|app|android|ios|web|network) engineer\w*\b/,
  /\b(?:it[- ](?:engineer|support|security|consultant|beratung|berater|architect|architekt|infrastruktur|infrastructure|admin|system|projekt|service|operations)\w*|testautomatisierung|netzwerk(?:admin|techniker|engineer)\w*|systemadministrat\w*|sap[- ](?:berater|consultant|entwickler)\w*)\b/,
];
// An explicit technical function is stronger evidence than software used in an unrelated job.
const technicalField = /\b(?:sap|erp|abap|ki|ai|it|iot|machine learning|application|solutions?|enterprise|platform|database|data (?:&|and) ai)\b/;
const technicalWork = /\b(?:consultant\w*|consulting|advisory|entwickler\w*|architekt\w*|architect\w*|berater\w*|engineer\w*|analyst\w*|admin\w*|spezialist\w*|specialist\w*|automation|automatisierung\w*|anwendungsbetreu\w*|migration|testkoordin\w*|werkstudent\w*|praktikum|internship|trainee|working student|project manager|projektleit\w*|product owner|application support|security|projectmanager)\b/;
const technicalRoles = [
  /\b(?:forward deployed|founding|mobile|platform|tracking|java|python|backend|frontend|iot|database|infrastructure|web applications?|test automation|network security) engineer\w*\b/,
  /\b(?:cyber|systems?|information|application) security\b|\b(?:cyber defense|computer vision|web analytics|data science|data solutions|ai operations|it risk|it support|ml platform|it field service)\b/,
  /\b(?:server|system|linux|database|cloud|plattform|application|netzwerk|sap|it)[ -]?(?:administrat\w*|support|architekt\w*)\b/,
  /\b(?:pricing|commercial|fraud|supply chain|crm|performance|operations|insights|customer insights|tracking|conversion|strategic|payments?) (?:data )?analyst\w*\b|\b(?:pricing|commercial|produkt|daten|business)analyst\w*\b/,
];
const incidental = /\b(?:pre[- ]?sales|externer datenschutz|vertrieb\w*|marketing|sales|data protection|go[- ]to[- ]market|gtm|data privacy|ai design\w*|employee experience|human[- ]ai experience|human resources|strategy|strategie|workplace planning|user experience research|privacy counsel|hr business partner|business partner|controlling|fachplan\w*|rollout kommunikation|business developer|security guard|physical security|corporate security|bau\w*|mechanical|hvac|regulatory affairs|privacy|legal|key user|data (?:centre|center)|network (?:planner|planning)|legal counsel|key account|research associate|customer service|personalmanagement|quality control|site security)\b/;
const academicPath = /\b(?:phd|promotion(?:sstelle)?|masterand\w*|bachelorand\w*|duale[nsr]? studium|masterarbeit|bachelorarbeit|bachelor angewandte|studienarbeit)\b/;

const foodService = [
  /\b(?:servicekraft|servicemitarbeiter|server|hostess|host|service staff)\b.*(?:café|bar\b|bistro|gaststätte|canteen|kantine|biergarten|pub\b)/,
  /\b(?:barista\w*|bartender\w*|barkeeper\w*|bar ?(?:staff|manager|supervisor|back|maid)|chef de (?:rang|partie|cuisine)|commis de (?:rang|cuisine|bar)|(?:sous|head|executive|pastry|breakfast|line)[ -]?chef)\b/,
  /\b(?:kellner\w*|koch|köch\w*|jungkoch|beikoch|küchen(?:leitung|leiter|chef|mitarbeiter|hilfe|kraft|personal|assistenz)\w*|küche|spül(?:hilfe|kraft|er)\w*|waiter\w*|waitress\w*|restaurant\w*|gastronom\w*|betriebsgastronomie|frühstücksservice|systemgastronom\w*)\b/,
  /\b(?:f ?& ?b|food (?:and|&) beverage|caf[eé]|coffee shop|kitchen|banquet|breakfast) (?:manager|supervisor|server|team|worker|assistant|attendant|staff|host|service|director|employee)\b/,
];
const hotel = /\b(?:night auditor|hotel front office|hotel front desk|hotel associate|hotel reception|room service|bellhop|hotelaushilfe|reinigungskraft im hotel|hotelfach\w*|hotel(?:lerie|manager|leiter|direktor|mitarbeiter|kauf)\w*|hotel (?:manager|management|associate|staff|assistant|operations|receptionist|porter|clerk)|house ?keeping|zimmermädchen|roomboy|room attendant|guest (?:experience|services?|relations)|gäste(?:service|betreu\w*)|hotelrezeption\w*|nachtportier|night audit\w*|concierge|front desk (?:agent|associate|manager|clerk))\b/;
const offSite = /\b(?:pfleg\w*|stationär\w*|krankenstation\w*|lager\w*|warehouse|fulfil+ment|distribution|logistics|logistik\w*|e[ -]?commerce|versand\w*|autovermietung|mietwagen|verkaufsgebiet|außenhandel\w*|back office|head office|regional manager|area manager|store (?:design|development|planning|support)|online[- ]?(?:sales|shop|store|marketing|vertrieb)|(?<!night )auditor\w*|fachplan\w*|planung|administration|labororganisation)\b/;
const shop = /\b(?:einzelhandel\w*|lebensmitteleinzelhandel|im verkauf|im laden|auf der verkaufsfläche|verkauf (?:lebensmittel|fisch|frische|fleisch|obst|getränke)|verkaufs(?:fläche|raum|mitarbeiter|hilfe|kraft|aushilfe)\w*|kasse|kassen(?:kraft|aufsicht|bereich|mitarbeiter)\w*|marktleit\w*|im (?:groß)?markt|sales floor|shop assistant|in[ -]store|laden(?:leitung|verkauf)|store (?:associate|assistant|supervisor|staff)|retail (?:associate|supervisor|sales|assistant))\b/;

export function descriptionScope(job) {
  const title = job.role.normalize('NFKC').toLowerCase().replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ').trim();
  if (academic.test(title) || academicPath.test(title) || /^(?:bachelor|master) (?:of |studium|studiengang|angewandte|informatik)|schülerpraktikum|schuelerpraktikum|school internship/.test(title)) return null;
  if (outside.test(title)) return null;
  if (/\b(?:business developer|food developer|product developer (?:women|female)|graduate sales associate|director, developer success|produktionsmitarbeiter lebensmittelindustrie|software solution sales)\b/.test(title)) return null;
  const industrial = /\bcnc\b|\becosystem development|fertigungsbereich|halbleiter[- ]?backend|instandhalter|physical security|gsoc|product marketing|logistics|semiconductor|vertrieb|lieferant/;
  if (!industrial.test(title) && technology.some(pattern => pattern.test(title))) return 'tech';
  if (!incidental.test(title) && (technicalRoles.some(pattern => pattern.test(title)) ||
    (technicalField.test(title) && technicalWork.test(title)))) return 'tech';

  if (offSite.test(title) || /wahlleistungsstation|krankenstation|hotelimmobilien/.test(title)) return null;
  const lodging = /\b(?:hotel|hostel|resort|inn)\b|hotel(s)?$/i.test(job.company ?? '');
  const guestService = lodging || /^(Coffee Fellows|Fleesensee Hotelbetriebsgesellschaft|MOA Group|Primestar Hospitality|SMARTments Group|Vivaldi AG)$/i.test(job.company ?? '');
  const restaurant = /^(?:Cafe Del Sol|Bavaria Alm|dean&david .+|Coffee Fellows|Alsterpavillon|LewensLust|Stadthafen Leipzig|Mmaah)$/i.test(job.company ?? '');
  if (restaurant && /^(?:servicekraft|servicemitarbeiter|schichtleit|stellv\. betriebsleit|betriebsleiter|stellvertretender betriebsleiter|leitung produktionsküche|stellvertretende shopleitung café|filialleiter.*café|.*store manager)/.test(title)) return 'food';
  if (/^(?:mountain sports outlet|zurheide feine kost|my boo|bültel|wiesender|niederegger|schöffel)$/i.test(job.company ?? '') &&
    /filialleitung|fachverkäufer|imbissverkäufer|warenverräum|filialleiter/.test(title)) return 'store';
  if (/\b(?:laborant\w*|abfallentsorgung|entsorgungsfachkraft|lebensmittelchemiker\w*)/.test(title)) return null;
  if (/\b(?:barchef\w*|pizzabäcker\w*|frühstücks(?:koch|köchin|chef|leiter\w*)|sommelier\w*|spülküche|tresenkraft)\b/.test(title)
    || (restaurant && /\b(?:minijob - service|griller|host \/ hostess)\b/.test(title))) return 'food';
  if ((guestService || /\b(?:hotel|resort|hostel)\b/.test(title)) &&
    /\b(?:reservations? (?:agent|supervisor|manager)|empfangsmitarbeiter\w*|rooms division manager|front office|guest relations agent)\b/.test(title)) return 'hotel';
  if (guestService && /^(?:aushilfe breakfast|breakfast agent|f&b agent|bankettkoch|frühstücksmitarbeiter)/.test(title)) return 'food';
  if (guestService && /^(?:front office agent|night audit|smarthost|stellvertretende empfangsleitung|hotel[ -]allrounder|agent gruppenreservierung|rezeption|mitarbeiter.*housekeeping)/.test(title)) return 'hotel';
  if (foodService.some(pattern => pattern.test(title)) || (guestService && /\b(?:service(?:kraft|mitarbeiter|personal)|back of house)/.test(title))) return 'food';
  if (hotel.test(title) || ((guestService || /\bhotel\b/.test(title)) && /\b(?:front office|general manager|night manager|rezeption\w*|receptionist)\b/.test(title))) return 'hotel';

  if (/autovermietung|car rental|mietwagen/.test(title) || job.company === 'SIXT') return null;
  if (/\b(?:warenverräum\w*|regalbetreuung|verkauf (?:in teilzeit|an der theke|in vollzeit)|verkäufer(?:in)? im supermarkt)\b/.test(title)) return 'store';
  if (job.company === 'TMS' && /\binditex abteilungsleiter\b/.test(title)) return 'store';
  if (/^(?:Bäckerei |Boulangerie )/.test(job.company ?? '') && /\b(?:filialleitung|filialleiter\w*|fachverkäufer\w*)\b/.test(title)) return 'store';
  if (shop.test(title)) return 'store';
  // Department heads and sales advisers also work in offices and rental branches.
  if (/abteilungsleit|department manager|verkaufsberater|sales (?:consultant|advisor)|client (?:advisor|consultant)|filialleitung/.test(title) &&
    !/store|boutique|shop|markt |einzelhandel|retail|verkauf /.test(title) &&
    !/^(?:JYSK|H&M Group|Primark|SMCP|Salomon)$/.test(job.company)) return null;
  return storeRole(title) ? 'store' : null;
}

const sampleSize = { tech: 40, store: 30, food: 15, hotel: 15 };

// Take one role per employer per pass. Do not spend the sample on 100 locations
// advertising the same role. A short category never spills into another one.
export function descriptionPilot(jobs) {
  const pools = new Map(Object.keys(sampleSize).map(key => [key, new Map()]));
  const seen = new Set();
  // Keep vocational training searchable, but prefer regular positions where available.
  const training = job => /ausbildung|auszubildende|duales studium|azubi|lehrling|apprentice/i.test(job.role);
  const candidates = jobs.filter(job => job.summaryOnly && job.ats === 'SmartRecruiters' &&
    !job.posting?.trim() && !job.stale && job.url && job.company && job.role?.trim());
  const posted = job => Date.parse(job.published) || 0;
  const core = job => /\b(?:analytics|data (?:analyst|engineer|scientist)|business intelligence|datenanalyse|software(?:entwickl\w*| engineer\w*| developer))\b/i.test(job.role);
  candidates.sort((a,b) => Number(training(a)) - Number(training(b)) ||
    Number(core(b)) - Number(core(a)) || posted(b) - posted(a));
  for (const job of candidates) {
    const family = descriptionScope(job);
    if (!family) continue;
    const key = job.company + '\n' + job.role.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
    if (seen.has(key) || seen.has(job.url)) continue;
    seen.add(job.url);
    seen.add(key);
    const employers = pools.get(family);
    if (!employers.has(job.company)) employers.set(job.company, []);
    employers.get(job.company).push(job);
  }

  const queue = [];
  for (const [family, employers] of pools) {
    let places = sampleSize[family];
    while (places && employers.size) {
      for (const [name, rows] of employers) {
        queue.push({ family, job: rows.shift() });
        if (!rows.length) employers.delete(name);
        places--;
        if (!places) break;
      }
    }
  }
  return queue;
}
