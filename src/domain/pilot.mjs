// The only allowed outbound CV vocabulary. Never forward a free-form span.
const words=new Set(('junior senior staff principal lead head assistant associate specialist manager director officer '+
  'developer engineer designer product analyst architect administrator consultant coordinator representative '+
  'software hardware mechanical electrical engineering android ios app mobile backend frontend cloud security '+
  'business intelligence development operations retail store logistics data science scientist research analysis '+
  'marketing finance account sales service customer support project program quality assurance teaching '+
  'analytics design procurement supply chain testing embedded systems it hr people resources human web '+
  'gmbh ag ltd inc llc kg se ug plc').split(' '));
const shapes=new Set(['[date]','[hidden]','[bullet]','[sentence]','[lowercase]','[line]']);

export function maskedSpan({header,text}) {
  if (!header) {
    if (/^[•*\-]/u.test(text)) return '[bullet]';
    if (/^\p{Ll}/u.test(text)) return '[lowercase]';
    return /[.!?]$/.test(text)?'[sentence]':'[line]';
  }
  if (/\b(?:19|20)\d\d\b/.test(text)) return '[date]';
  return text.toLowerCase().split(/\s+/).map(w=>words.has(w)?w:'[hidden]').slice(0,8).join(' ');
}

export function validMask(text) {
  return typeof text==='string' && (shapes.has(text) ||
    text.split(' ').length<=8 && text.split(' ').every(w=>words.has(w)||w==='[hidden]'));
}

export const embedVersion='mistral-embed-2312';
export async function vacancyKey(job) {
  const text=JSON.stringify([embedVersion,job.canonicalId,job.role,job.location,job.posting,job.mustHaves,job.employment,job.contract]);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
