import { descriptionScope } from './description-scope.mjs';

// Retrieval priorities only. The ad itself remains the source for matching.
/** @type {Array<[string, RegExp]>} */
const sectors = [
  ['health', /erzieher|zahnmed|pädagog|fachkraft für betreuung|psycholog|physio|sozialarbeit|sozialassisten|rettung|krankenhaus|kita\b|betreuungskraft|heilerziehungs|pfleg|kranken|medizin|arzt|ärzt|patient|therapeut|therapie|apothek|gesundheit|clinical|nurs(?:e|ing)|hebamme|anästhes|sanitäter|radiolog|chirurg|dental|\b(?:mfa|zfa|mtra|mtla|ota|ata|pta|mtr)\b/iu],
  ['logistics', /paketzustell|fahrdienst|kraftfahr|paketbot|lager|logistik|logistics|warehouse|kommissionier|disponent|disposition|lieferdienst|fahrer|driver|courier|kurier|versand|zustell|transport|spedition|speditio|supply chain|stapler|umschlag|ausliefer|sortier|verladung|fuhrpark|waren(?:annahme|eingang|ausgang)|last mile|fulfil+l?ment/iu],
  ['technical', /ingenieur|engineer|techniker|technician|mechanic|mechanik|mechatron|werkstatt|meister|elektr|monteur|montage|instandhalt|schlosser|anlagen|produktion|production|fertigung|planer|planung|prüfer|qualität|quality|bauleit|bauüberwach|handwerk|konstruk|fahrzeug|autolackier|karosserie|baumaschinen|metallbau|maschine|installateur|kfz|zeichner|laborant|architekt|wartung|schweiß|sanitär|facility|schichtleit|handwerker|metall|projektleit|process|automatisierung|bautech/iu],
  ['office', /sachbearbeit|assistenz|assistant\b|büro|kaufm|auftragsabwicklung|kaufleute|großhandel|verwaltung|administrat|empfang|finanz|financ|controll|rechnungs|buchhalt|account(?:ant|ing| manager| executive)|office\b|personal|recruit|einkauf|procurement|kundendienst|kunden(?:betreu|service|berat|support)|autovermietung|serviceberater|disposition|support|kundenkontakt|customer|business development|vertrieb|projektmanage|project (?:manager|lead)|berater|consultant|marketing|sales (?:manager|representative)|\b(?:hr|payroll|teamassistenz|auditor|consulting)\b/iu],
  ['store', /augenoptik|optiker|hörakustik|buchhändler|verkauf|einzelhandel|warenverräum|filial|verkäufer|marktleiter|kassierer|filialleitung|augenoptiker|optometrist|store manager|shop manager|modeberater/iu],
  ['services', /sicherheitskraft|sicherheitsmitarbeiter|sicherheitsfachkraft|sicherheitsdienst|security officer|objektschutz|schutz und sicherheit|wachschutz|reinigungskraft|gebäudereinigung|hausmeister|housekeeping|hotellerie|hotelfach|frühstück|fruehstueck|zimmerreiniger|hoteldirektor|hotelmitarbeiter|empfangsmitarbeiter|servicekraft(?! au[sß]+endienst)|kantine|koch\b|küchen|gastronomie|empfangsdienst/iu],
];

export function inventoryFamily(job, includeBacklog = false) {
  const role = job.role?.normalize('NFKC').trim();
  if (!role || /initiativbewerbung|talent ?pool|talent (?:community|network)|speculative application|future opportunities|express interest|schülerpraktikum|school internship|duale[snr]? studium|bachelorarbeit|masterarbeit|abschlussarbeit|doktorand|wissenschaftliche\w* mitarbeiter|profess(?:or|ur)\b|postdoc|\bph\.?d\b/iu.test(role)) return null;
  if (/\b(?:reinigung|fenster|fahrzeug|grünflächen|landschafts|gebäude)pflege|produktdatenpflege/iu.test(role)) return 'services';
  return descriptionScope(job) ?? sectors.find(([, pattern]) => pattern.test(role))?.[0] ?? (includeBacklog && additional.test(role) ? 'backlog' : null);
}

// Broaden detail requests only. Existing board membership stays replayable.
const additional = /sozialpädagog|ergotherap|kinderpfleg|rehabilitation|sozialdienst|heilpädagog|altenhilfe|sozialassisten|fracht|kommission|speditions|warenwirtschaft|hafenlogistik|zollabwicklung|tourenplan|materialwirtschaft|warenfluss|logistic(?:s|ian)|instandsetz|handwerk|baustelle|fahrzeuglackier|karosserie|heizungs|wartung|schaltanlagen|anlagenbau|dachdeck|elektro|steuerfach|steuerberat|wirtschaftsprüf|abrechnung|backoffice|auftragsbearbeit|rechtsanwaltsfach|kaufleute|immobilienkauf|kaufmann|kauffrau|sekretär|sekretariat|teamassist|bürokraft|innendienst|office clerk|filialmitarbeiter|kassenmitarbeiter|verräum|store assistant|shop assistant|buchhand|fachhandel|fachberater|verkaufsmitarbeiter|kasse|sales associate|kassier|frühstück|rezeption|gäste(?:dienst|betreu|service)|food service|servicemitarbeiter|küchenhilfe|küche|zimmerreinigung|gastronom|restaurant|koch\b|köchin|barista|kellner|night audit|front office/iu;
