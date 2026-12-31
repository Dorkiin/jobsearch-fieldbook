import { plainText } from '../domain/listings.mjs';

// A scoped search is authoritative only within its own market. Use new keys for new markets.
export const retailFeeds = [
  { key:'jysk-de-berlin', company:'JYSK', board:'JYSK', ats:'SmartRecruiters', segment:'General retail', brand:'JYSK' },
  { key:'hm-de-berlin', company:'H&M Group', board:'HMGroup', ats:'SmartRecruiters', segment:'General retail' },
  { key:'smcp-de-berlin', company:'SMCP', board:'SMCP', ats:'SmartRecruiters', segment:'Premium fashion' },
  { key:'closed', company:'Closed', board:'closed', ats:'Personio', segment:'Premium fashion', brand:'Closed' },
  { key:'flaconi', company:'flaconi', board:'flaconi', ats:'Greenhouse', segment:'Beauty retail', brand:'flaconi' },
  { key:'1913-de-berlin', company:'1913 Group', board:'1913group', ats:'SuccessFactors', segment:'Luxury fashion' },
].map(feed=>({...feed,city:'Berlin',country:'de'}));

export function storeRole(title) {
  if (/warehouse|distribution cent|lagerist|lagermitarbeiter|e[- ]?commerce|head office|headquarter|area manager|regional manager|online store|digital merchandis|store (?:design|development|planning|operations analyst)/i.test(title)) return false;
  return /\b(?:sales (?:assistant|associate|advisor|consultant|stylist)|client (?:advisor|adviser|consultant)|beauty advisor|cashier|personal shopper|visual merchandis(?:er|ing)|(?:store|boutique|shop|department) ?(?:manager|lead|director|leiter)|filialleit|verk(?:äu|aü|aeu)fer|verkaufsberater|kassierer|modeberater|abteilungsleit)/i.test(title);
}

export function retailFields(source,raw) {
  const title=raw.title;
  const text=raw.description || '';
  const hours=title.match(/\b\d{1,2}(?:[.,]\d+)?(?:\s*[-–]\s*\d{1,2})?\s*(?:h(?:rs?)?|hours?|std\.?|stunden)\b/i)?.[0]
    || text.match(/\b\d{1,2}(?:[.,]\d+)?(?:\s*[-–]\s*\d{1,2})?\s*(?:hours?|stunden|std\.?|h)\s*(?:pro Woche|per week|\/Woche|weekly)\b/i)?.[0] || '';
  const schedule=[raw.schedule,title].join(' ');
  const part=/part[ -]?time|teilzeit|\bPT\b/i.test(schedule);
  const full=/full[ -]?time|vollzeit/i.test(schedule);
  const employment=part===full?'Unspecified':part?'Part-time':'Full-time';
  const brand=raw.brand || source.brand || title.match(/^(PRADA|MIU MIU|Church's|Versace|COS|H&M|& Other Stories)\b/i)?.[1] || '';
  const languageNotes=text.split(/\n+|(?<=[.!?])\s+(?=[A-ZÄÖÜ])/).filter(line=>/\b(?:deutsch(?:kenntnisse|e[nrs]?)?|englisch(?:kenntnisse|e[nrs]?)?|german|english|french|französisch)\b/i.test(line) &&
    !/sprachkurse|language courses|english version/i.test(line)).join('\n').slice(0,1200);
  const store=title.split(/\s+[-–]\s+/).find(part=>part.toLowerCase().includes(source.city.toLowerCase()) && !storeRole(part))?.trim();
  return {segment:source.segment,brand,parent:source.company,company:brand||source.company,
    location:store && !raw.location.toLowerCase().includes(store.toLowerCase()) ? [store,raw.location].join(' · ') : raw.location,
    employment,hours,contract:raw.contract || (title+'\n'+text).match(/\b(?:unbefristet\w*|befristet\w*|fixed.term|permanent contract|temporary contract)\b/i)?.[0] || '',
    languageNotes,adLanguage:raw.language || '',schedule:raw.schedule || ''};
}

// This group publishes a server-rendered result count and JobPosting microdata.
// If pagination or markup changes, keep the previous snapshot until reconciled.
export async function boutiques(base,load) {
  const html=await load(base);
  const total=html.match(/Page 1 of 1, Results 1 to (\d+) of \1"/)?.[1];
  const links=new Set(Array.from(html.matchAll(/class="jobTitle-link" href="(\/job\/[^"]+?\/\d+\/)"/g),m=>m[1]));
  if (!total || links.size!==Number(total)) throw Error('Incomplete 1913 Group results');
  const rows=[];
  for (const link of links) {
    const id=link.split('/').at(-2);
    const url=new URL(link,base);
    if (url.origin!==new URL(base).origin || !url.pathname.startsWith('/job/')) throw Error('Unexpected posting URL');
    const page=await load(url.href);
    const location=page.match(/itemprop="streetAddress" content="([^"]+)"/)?.[1];
    const title=plainText(page.match(/itemprop="title"[^>]*>([^<]+)/)?.[1]);
    const description=plainText(page.match(/<span class="jobdescription">([\s\S]+?)<\/span>\s*<\/span>/)?.[1]);
    if (!title || !description || !location || !page.includes('/talentcommunity/apply/'+id+'/')) throw Error('Incomplete 1913 Group posting');
    rows.push({id,title,location,description,url:url.href,partition:url.href,
      published:page.match(/itemprop="datePosted" content="([^"]+)"/)?.[1]});
  }
  return rows;
}
