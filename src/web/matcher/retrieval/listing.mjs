import { relevance } from '../matching/shadow.mjs';
import { titleText } from '../matching/occupations.mjs';

// A feed can expose a system test as open. Require an explicit marker in
// the title. Instructions about where or how to apply aren't exclusions.
export function listingExclusion(v) {
  const title = titleText(v.occupation.quote);
  const marker = /\b(?:test|dummy|sample|demo|teststelle|testerfassung|testanzeige)(?: job| posting| vacancy)?[\s,:|]+(?:do not apply|don['’]t apply|nicht bewerben)\b/;
  if (marker.test(title) && !/\b(?:apply|bewerben) (?:by|via|through|if|unless|without|online|per|mit|über|wenn)\b/.test(title)) {
    return { id:v.id, reason:'test-posting', evidence:v.occupation };
  }
}

// Compare the primary job before its department or client. A title
// prefix can also be a location, programme or industry, so check for
// a professional head noun or an explicit relation to another role.
const profession = /\b(?:\p{L}+(?:ator|officer|leitung|leiterin|referentin|beraterin)|hospitation|job shadowing|coach|scout|lead|head|partner|architect|analyst|counsel|director|arzt|fachkraft|assistenz|trainer|ausbilder|officer|administrator|assistant|manager|specialist|advisor|consultant|auditor|engineer|developer|supervisor)$/u;
const scope = /\s+(?:for|für|fuer|to|of|der|des)\s+|\s*[,;|]\s*|\s+[\p{Pd}]\s+/u;

// The frozen bilingual vocabulary joins a profession and its field of
// work. An explicitly different occupation in that field is adjacent.
// Keep activity searches, student programmes and duty evidence separate.
const engineer=/\b(?:engineers?|[\p{L}]*ingenieur(?:in|en)?)\b/u;
const other=/\b(?:manager(?:in)?|technician|coordinator|assistant|supervisor|director|recruiter|[\p{L}]*(?:techniker|mechaniker|elektroniker|mechatroniker|leiter)(?:in)?)\b/u;
function activityOnly(v,profile) {
  if (!['Full-time','Part-time'].includes(profile.employment)) return;
  const target=titleText(profile.target);
  if (!engineer.test(target) || other.test(target)) return;
  const title=titleText(v.occupation.quote);
  if (!/\bengineering\b/.test(title) || engineer.test(title)) return;
  const primary=title.split(/[,;|]/)[0];
  if (!other.test(primary) || relevance(v,profile).occupation?.evidence) return;
  return {reason:'field-only',evidence:v.occupation,primary};
}

export function differentFunction(v,profile) {
  const field = activityOnly(v,profile);
  if (field) return field;
  const title = v.occupation.quote.replace(/([a-zäöü])[:*/]in\b/gi,'$1');
  const boundary = scope.exec(title.toLowerCase());
  if (!boundary) return;
  const primary = titleText(title.slice(0,boundary.index));

  if (!primary || primary===titleText(title)) return;
  const head = profession.exec(primary)?.[0];
  const relation = /^(?:for|für|fuer)$/.test(boundary[0].trim());
  if (!head && (!relation || /\b(?:looking|searching|hiring|job|opportunity|position|vacancy|opening|internship|praktikum|stelle|suchen|gesucht|einstieg)$/.test(primary))) return;
  const target = titleText(profile.target);
  if (target===titleText(v.occupation.quote).replace(/^(?:senior|sr|junior|jr) /,'')) return;
  if (target.startsWith(primary+' ') || target===primary) return;
  const subject = { ...v, occupation:{ ...v.occupation, quote:primary } };
  const full = relevance(v,profile);
  const local = relevance(subject,profile);
  if (local.strong || local.title.length===full.title.length) return;
  if (head && target.split(' ').includes(head) && /^(?:head|director|lead|manager)$/.test(primary)) {
    const rest=titleText(title.slice(boundary.index+boundary[0].length).split(/[,;|]|\s+\p{Pd}\s+/u)[0])
      .replace(/ \((?:m\/[wf]\/[dx]|all genders)\)$/,'');
    if (target.replace(/^(?:senior|junior|sr|jr) /,'')===rest+' '+head) return;
  }
  return {reason:'different-function',evidence:v.occupation,primary};
}
