// Compare normalized titles only. Evidence offsets always refer to the unmodified source.
export function titleText(value) {
  return value.normalize('NFKC').toLowerCase().replace(/[\u00ad\u200b\u200c\u200d\ufeff]/g, '')
    .replace(/[\s\p{Pd}]+/gu, ' ').replace(/\bverkaeufer/g, 'verkäufer')
    .replace(/([a-zäöü])[:*/]in\b/g,'$1in').trim();
}

// A broader occupation can include a specialty. The reverse requires evidence
// of the requested specialty, so a mobile search does not return all developers.
const software = /\b(?:software[\s-]?(?:engineering|engineer|development|developer|entwickl\w*)|anwendungsentwickl\w*)\b/i;
const specialty = /\b(?:back[\s-]?end|front[\s-]?end|full[\s-]?stack|mobile|android|ios|web|app)[\s-]?(?:engineer|entwickl\w*|developer)\b/i;
const technical = /\b(?:engineer|engineering manager|developer|(?:\w+)?entwickler(?:in)?|ingenieur(?:in)?)\b/i;
const otherRole = /\b(?:recruit\w*|talent|sales|marketing|liaison|developer relations|personalvermittl\w*|vertrieb)\b/i;
const build = /\b(?:design|architect|develop|write|implement|build|create|ship|program|own|entwickel\w*|programmier\w*|implementier\w*|entwirfst)\b/i;
const artifact = /\b(?:software|applications?|apps?|apis?|features?|user interfaces?|backend services?|code|internal tooling|microservices?|codebase|anwendungen|schnittstellen|anwendungssoftware)\b/i;
const indirect = /\b(?:team|hire|hiring|recruit|manage|coach|our partners?|the vendor|outsourc\w*|external providers?|no coding|not responsible|kein\w*|nicht)\b/i;

// An occupation can be the audience of the advertised role. A title like
// "recruiter for engineers" does not offer both occupations.
export function supportingRole(target, title) {
  const support = [
    /\b(?:recruit\w*|talent acquisition|personalvermittl\w*)\b/i,
    /\b(?:assistant to|executive assistant|assistant (?:\w+ ){0,2}manager|manager assistant|assistenz der|stellvertretend\w*)\b/i,
    /\b(?:sales (?:specialist|representative|executive)|vertriebsmitarbeiter\w*)\b/i,
    /\b(?:engineering manager|head of engineering|engineering director)\b/i,
  ];
  return support.some(pattern => pattern.test(title) && !pattern.test(target));
}

function delegated(quote) {
  return /\b(?:teams?|developers?|employees?|engineers?|colleagues?) (?:who|that|to|in)\b|\b(?:support|manage|lead|help|mentor|coordinate with|advise) (?:our |a |the )?(?:teams?|developers?|employees?|engineers?|store owners?)\b/i.test(quote) ||
    /\b(?:du )?(?:unterstützt|betreust|führst) (?:unsere? |das |die )?(?:teams?|entwickler\w*|mitarbeit\w*)\b/i.test(quote);
}

function softwareWork(quote) {
  const verb = build.exec(quote);
  if (!verb || delegated(quote.slice(0,verb.index))) return false;
  const object = quote.slice(verb.index + verb[0].length, verb.index + 105)
    .replace(/\b(?:infrastructure as code|building code|code of conduct|dress code|no.code|applications? for employment)\b/gi, '');
  const product = artifact.exec(object);
  // Management after the object may describe the software's purpose
  // ("build tools to manage schedules"), not who writes the software.
  if (!product || indirect.test(quote.slice(0,verb.index)) || indirect.test(object.slice(0,product.index))) return false;
  return !/^\s+(?:(?:development|engineering|delivery|support)\s+)?(?:teams?|department|workforce|community)\b/i
    .test(object.slice(product.index + product[0].length));
}

function softwareFit(vacancy, title) {
  if (otherRole.test(title) || !technical.test(title)) return;
  const work = vacancy.responsibilities.find(r => softwareWork(r.quote.replace(/\s+/g,' ')));
  const named = software.test(title) || specialty.test(title);
  if (named && (!/\b(?:manager|management)\b/i.test(title) || work)) return { evidence: vacancy.occupation };
  if (work) return { evidence: work };
}

// Generic titles like "advisor" or "analyst" need evidence about the kind of
// work. Use responsibilities only, never a tool, desired background or benefit.
const occupations = [
  {
    family: 'retail',
    target: /\b(?:verkauf|verkäufer(?:in)?|verkaufsberater(?:in)?|retail sales(?: (?:assistant|associate))?|sales (?:assistant|associate)|store associate)\b/i,
    direct: /\b(?:verkäufer(?:in)?|sales (?:associate|assistant)|store associate|shop assistant|einzelhandelskauf\w*)\b/i,
    related: /\b(?:(?:sales|client|customer) advis[oe]r|(?:verkaufs|kunden)berater(?:in)?)\b/i,
    duties: /\b(?:shop floor|sales floor|boutique|till|store|kasse\w*|verkaufsfläche|warenpräsentation|anprobe|ladenfläche)\b/i,
    exclude: /\b(?:manager|director|head|wholesale|b2b|leiter\w*)\b/i,
  },
  {
    family: 'analytics',
    target: /\b(?:data analy(?:st|tics|sis)|datenanaly(?:st(?:in)?|se)|business intelligence(?: analyst)?)\b/i,
    direct: /\b(?:data analyst|datenanalyst(?:in)?|(?:business intelligence|bi) analy(?:st|tics))\b/i,
    related: /\b(?:(?:product|marketing|web|growth|commercial|customer|business|insights) analyst|(?:produkt|marketing|web|geschäfts)analyst(?:in)?|analytics engineer)\b/i,
    duties: /\b(?:dashboards?|cohort analysis|a\/b test\w*|kpis?|data analysis|data visuali[sz]ation|datenanalyse|nutzerdaten|kennzahlen|kundenverhalten)\b/i,
    exclude: /\b(?:recruiter|director|manager)\b/i,
  },
  {
    family: 'finance',
    target: /\b(?:financial analyst|finance analyst|finanzanalyst(?:in)?|fp&a(?: analyst)?)\b/i,
    direct: /\b(?:financial analyst|finance analyst|finanzanalyst(?:in)?|fp&a analyst)\b/i,
    related: /\b(?:controller(?:in)?|controlling|finance|fp&a|finanzplanung)\b/i,
    duties: /\b(?:variances?|forecasts?|budgeting|financial planning|financial models?|cash flow|finanzplanung|abweichungsanalyse|budgetplanung)\b/i,
    exclude: /\b(?:sales|payroll|director|recruiter|account executive)\b/i,
  },
];

// Evaluate occupations separately from skills. An isolated shared tool or a
// generic word like "engineer" is never itself sufficient for promotion.
export function occupationFit(target, vacancy) {
  const title = titleText(vacancy.occupation.quote);
  if (software.test(target) && !/\b(?:manager|director|sales|recruiter|architect)\b/i.test(target)) {
    return { family: 'software', modifiers: target.replace(software, ''), ...softwareFit(vacancy, title) };
  }
  const family = occupations.find(f => f.target.test(target));
  if (!family) return;
  const { direct, related, duties, exclude } = family;
  let evidence;
  if (!exclude.test(title) && !supportingRole(target, title)) {
    if (direct.test(title)) evidence = vacancy.occupation;
    else if (related.test(title)) evidence = vacancy.responsibilities.find(r => {
      const quote = r.quote.replace(/\s+/g,' ');
      return duties.test(quote) && !delegated(quote);
    });
  }
  return { family: family.family, modifiers: target.replace(family.target, ''), evidence };
}
