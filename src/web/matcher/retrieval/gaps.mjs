// An independent check for missed applicant requirements. Keep uncertain
// passages in a separate review list. These are never pass/fail questions.
const attributes = /\b(?:experienc(?:e|ed)|expertise|background|proficiency|proficient|knowledge|qualifications?|fluen\w+|skills?|ability|understanding|familiarity|command of|track record|competenc\w+|willingness|degree|diploma|enrolled|enrollment|bachelor|master['’]s|ph\.?d|certified|licen[cs]e)\b/iu;
const german = /\b(?:\w*erfahrung\w*|\w*kenntnisse\w*|\w*abschluss|studium|ausbildung|immatrikuliert\w*|bereitschaft|kompetenz\w*|fähigkeit\w*|fließend\w*|sicherer umgang|führerschein|verhandlungssicher\w*)\b/iu;
const applicant = /^(?:you (?:have|are|bring|can|hold)|du (?:bringst|bist|hast|verfügst|sprichst)|sie (?:haben|sind|verfügen|bringen)|proven|demonstrated|hands.on|excellent|strong|solid|first.hand|good|advanced|sehr gute|ausgeprägte|fundierte|idealerweise|ideally|speak, write|currently pursuing)\b/i;
const anchor = /^(?:(?:relevant|prior|technical|prior professional|practical|industry|professional|hands.on|demonstrated|solid|recent|proven|strong|advanced|deep|extensive|good|excellent|fundierte|gute|sehr gute|erste|mehrjährige|einschlägige|praktische|ausgeprägte)\s+){0,3}(?:experience|expertise|background|proficiency|skills|understanding|knowledge|command|ability|track record|[a-zäöüß]*(?:erfahrung|kenntnisse)|studium|abschluss|degree|bachelor|master|fachhochschulreife|\d+\+? (?:years?|jahre))\b/i;
// A list may describe abilities without leading with "experience".
// Require at least one concrete applicant marker, even in a long list.
const evidence = /(?:^|[\s,(])(?:\d+\+? (?:years?|jahre)|[abc][12](?=\W|$)|(?:written|spoken) (?:and (?:spoken|written) )?(?:english|german)|in wort und schrift|[a-zäöüß]*(?:kenntnisse|erfahrung|abschluss|ausbildung|verständnis|fähigkeiten|studium)|proficien(?:t|cy)|fluent(?:ly)?|(?:university|college) degree|eligible to|berechtigt,?|immatrikuliert\w*|certifications?)\b/iu;
const capability = /^(?:(?:a |an )?(?:strong |excellent |clear |sound |good |solid |deep |practical |demonstrated |working |proven |great )?(?:communication|mindset|ability|capability|confidence|willingness|curiosity|comfortable|background|expertise|understanding|familiarity)|grundkenntnisse|erfolgreich abgeschlossen\w*|ausgezeichnete|fortgeschrittene|sehr gut\w*|du (?:kannst|beherrschst|kennst|kommunizierst))\b/iu;
// Distinguish attributes the applicant brings from qualifications earned
// during training, recruiting language and employer or team descriptions.
const narrative = /\b(?:you(?:['’]ll| will)|we (?:are|have|encourage)|(?:team|organization|organisation|program(?:me)?) (?:is|has|provides|includes|consists|currently)|even if you|diverse experiences|do you want|is a[n]? (?:\w+ ){0,3}(?:team|opportunity)|(?:du|sie) (?:arbeitest|lernst|erhältst|erwirbst|entwickelst|besuchst)|(?:erwirbst|entwickelst|besuchst) du|vielfältige erfahrungen|du hast (?:auch )?die (?:chance|möglichkeit)|nach erfolgreichem abschluss|entwicklungsperspektiven)\b/i;
const exclude = /^(?:(?:preferred |optional )?qualifications (?:are not|aren['’]t) (?:needed|required) to apply\b|(?:ausbau|ausweitung|aufbau) (?:der|von) (?:expertise|kompetenzen)\b|we\b|wir |our |unser|you are part of|you will |you['’]ll |du wirst |your benefits|deine vorteile|you receive |develop(?:ing)? |own |enhance |improve |gain |build |design |ensure |enjoy |provide |support |manage |lead |deliver |collect |create )|\b(?:customer|user|employee|brand|shopping|candidate) experience\b|\b(?:equal opportunity|salary|benefits|pension plan|bewerbungsprozess|gehalt|urlaubstage)\b/i;

const background = /^(?:(?:our|your|the) (?:team|values|culture|benefits|perks|offer)|about (?:us|the team)|benefits(?: and perks)?|what we offer|das bieten wir|was wir (?:dir |ihnen )?bieten|über uns|unser(?:e)? (?:team|werte|angebot|vorteile|benefits))\s*:?$/i;
// Do not turn a heading into evidence. Match only whole category names,
// never a specific competency such as "Knowledge of Excel".
const category = /^(?:(?:knowledge|skills?|qualifications?|experience|competenc(?:ies|es)|kenntnisse|erfahrung|kompetenzen|fähigkeiten)(?: (?:and|und|&) )?){1,3}$/i;
const resume = /^(?:requirements|qualifications|your profile|dein profil|ihr profil|anforderungen|voraussetzungen|what you bring|what we expect|was du mitbringst|das bringst du mit)\s*:?$/i;

function* lines(text) {
  let skipped = false, previousEnd = 0, afterProse = false;
  for (const m of text.matchAll(/[^\r\n•·]+/g)) {
    const quote = m[0].replace(/^[\s*–-]+/,'').trim();
    const marker = /^\s*[*–-]/.test(m[0]) || /[•·]/.test(text[m.index-1] || '');
    const gap = text.slice(previousEnd,m.index);
    if (category.test(quote)) {
      skipped = false;
      continue;
    }
    if (background.test(quote)) {
      skipped = true;
      afterProse = false;
    } else if (resume.test(quote) || (quote.length<70 && quote.endsWith(':')) ||
        (afterProse && marker && /\n\s*\n/.test(gap) && signal(quote))) skipped = false;
    else if (!marker && quote.length>=80) afterProse = true;
    previousEnd = m.index + m[0].length;
    if (skipped || !quote || quote.length > 500 || quote.endsWith(':')) continue;
    const start = m.index + m[0].indexOf(quote);
    yield { field:'posting', start, end:start + quote.length, quote };
  }
}


// An isolated language level, enrollment or time commitment has a concrete
// meaning even if an export dropped the surrounding section title.
const concrete = /^(?:(?:languages?|sprachen)\s*:.{0,85}(?:\b[abc][12]\b|fluent|fließend|proficien|kenntnisse|wort und schrift)|(?:language proficiency|sprachkenntnisse)\s*:|(?:speak,? (?:write,? and )?read|fluent(?:ly)?|business fluency|spoken and written|written and spoken)\b|(?:currently )?(?:enrolled in|in your (?:final|penultimate) year|pursuing a (?:degree|bachelor|master))|(?:available (?:for|to)|work) .{0,55}(?:hours?|weeks?|months?|full.time|part.time)|(?:vollzeit|teilzeit|verfügbar) .{0,55}(?:stunden|wochen|monate)|(?:derzeit |aktuell )?immatrikuliert\b)/iu;
const personal = /^(?:(?:an? )?(?:passion for|interest in|enthusiasm for|familiarity with|willingness to|background in|curiosity about|ability to|residency in|relevant studies|interesse (?:an|für)|verständnis für|begeisterung für)|you (?:love|enjoy|gained|show|successfully completed)|you['’]re (?:excited|comfortable|confident)|du (?:liebst|bringst|zeigst|beherrschst))\b/iu;

function signal(quote) {
  const text = quote.replace(/\s+/g,' ');
  if (/^you(?:['’]ll| will) need (?:to have|a |an |strong |experience|knowledge)/i.test(text)) return true;
  if (exclude.test(text) || narrative.test(text)) return false;
  if (text.length>180 && !applicant.test(text) && !anchor.test(text) &&
      !/^(?:the (?:ideal |successful )?candidate|(?:erfolgreich )?abgeschlossen\w*|\p{L}+: (?:du|sie) )/iu.test(text)) return false;
  return concrete.test(text) || personal.test(text) || capability.test(text) || evidence.test(text) || applicant.test(text) || attributes.test(text) || german.test(text);
}

// A single item between two independently recognized applicant passages
// may be another criterion. Never bridge two gaps or infer a requirement
// strength. Require a consistent list and reject headings and job duties.
function interiors(v,known,result) {
  const anchors=[...v.qualifications,...result].filter(s=>s.field==='posting').sort((a,b)=>a.start-b.start);
  const post=v.source.posting;
  const separator=/^\s*([*•·–-]?)[ \t]*$/;
  const attribute=/^(?:have (?:an? |prior |publications? )|verfüg\w* über available (?:for|to) |currently (?:in|pursuing) |interesse |dich zeichnen |willing to |deep |prior |you (?:must|should) )|\b(?:mindset|motivation|ownership|vertraut|schulnoten|kenntnisse|expertise|aptitude|curiosity)\b/iu;
  const extra=[];
  for (let i=1;i<anchors.length;i++) {
    const left=anchors[i-1],right=anchors[i];
    const gap=post.slice(left.end,right.start);
    if (!gap || gap.length>340) continue;
    const quote=gap.replace(/^[\s*•·–-]+/,'').replace(/[\s*•·–-]+$/,'');
    if (quote.length<24 || /[\r\n•·]|[:?]$/.test(quote) || known.has(quote) ||
        exclude.test(quote) || narrative.test(quote) || background.test(quote) ||
        !attribute.test(quote)) continue;
    const start=left.end+gap.indexOf(quote);
    const end=start+quote.length;
    const before=post.slice(left.end,start), after=post.slice(end,right.start);
    const marker=separator.exec(before)?.[1];
    if (marker===undefined || !/[\n•·]/.test(before) || !/[\n•·]/.test(after) ||
        marker!==separator.exec(after)?.[1]) continue;
    if (v.responsibilities.some(s=>s.start<end && start<s.end)) continue;
    known.add(quote);
    extra.push({field:'posting',start,end,quote,kind:'unresolved',manual:true});
  }
  return extra;
}

export function evidenceGaps(v) {
  const known = new Set(v.qualifications.map(q=>q.quote));
  const result = [];
  let group = [];
  function flush() {
    // Look for a run of applicant attributes, not isolated words in prose.
    const anchored = group.some(({quote})=>anchor.test(quote) || evidence.test(quote));
    const repeated = group.length >= 3 && group.some(({quote})=>capability.test(quote));
    const specific = group.some(({quote})=>concrete.test(quote));
    if (specific || (group.length >= 2 && (anchored || repeated))) {
      for (const line of group) {
        if (known.has(line.quote) || v.qualifications.some(q =>
          q.field === 'posting' && q.start < line.end && line.start < q.end)) continue;
        known.add(line.quote);
        result.push({ ...line, kind:'unresolved', manual:true });
      }
    }
    group = [];
  }
  for (const line of lines(v.source.posting)) {
    const previous = group.at(-1);
    if (previous && /[^\s*•·–-]/.test(v.source.posting.slice(previous.end,line.start))) flush();
    if (signal(line.quote)) group.push(line);
    else flush();
  }
  flush();
  return result.concat(interiors(v,known,result)).sort((a,b)=>a.start-b.start);
}
