const headings = {
  contact: /^(contact( information| details)?|personal details|kontakt)$/i,
  summary: /^(profile|professional (profile|summary)|personal statement|summary|about me|profil|kurzprofil)$/i,
  roles: /^((professional |relevant |work |employment |career |earlier )?(experience|history)|employment|work history|professional background|career path|where i worked|stationen|berufliche stationen|berufspraxis|berufserfahrung|beruflicher werdegang)$/i,
  education: /^(education|academic background|studium|bildung|ausbildung)$/i,
  skills: /^((technical |key |core )?skills( (and|&) languages)?|languages|technologies|kenntnisse|sprachen)$/i,
  projects: /^((selected |personal |key )?projects|projekte)$/i,
  certifications: /^(certificates|certifications( (and|&) awards)?|credentials|awards|zertifikate)$/i,
  community: /^(volunteering( and publications)?|publications|ehrenamt)$/i,
};
const dateStart = /^(?:(?:\d{1,2}[./-]|(?:jan|feb|mar|mär|apr|may|mai|jun|jul|aug|sep|oct|okt|nov|dec|dez)[a-zäöü]*\.?\s+)?(?:19|20)\d{2})(?=\s|$|[-–—])/i;
const separator = /\s+(?:at|@|[–—-])\s+|\s*[|\t]\s*/;

function entryHeader(line, employerFirst) {
  const trailing = /(?:,\s+|\s+\()((?:[a-zäöü]{3,10}\.?\s+)?(?:19|20)\d{2}(?:\s*[-–—]\s*(?:[a-zäöü]{3,10}\.?\s+)?(?:19|20)\d{2})?)\)?$/i.exec(line);
  if (employerFirst) {
    const parts = /^(.+?)\s+—\s+(.+),\s+([^,]+)$/.exec(line);
    if (parts && dateOnly.test(parts[3])) return { organisation: parts[1], title: parts[2], dates: parts[3] };
  }
  if (trailing) {
    const [first, ...rest] = line.slice(0, trailing.index).split(/\s+—\s+/);
    if (rest.length) return employerFirst
      ? { title: rest.join(' — '), organisation: first, dates: trailing[1] }
      : { title: first, organisation: rest.join(' — '), dates: trailing[1] };
  }
  const match = separator.exec(line);
  if (!match || dateStart.test(line)) {
    return dateStart.test(line) ? { dates: line } : { title: line };
  }
  const title = line.slice(0, match.index);
  const rest = line.slice(match.index + match[0].length);
  if (dateStart.test(rest)) return { title, dates: rest };
  const split = separator.exec(rest);
  if (split) {
    const dates = rest.slice(split.index + split[0].length);
    if (dateStart.test(dates)) return { title, organisation: rest.slice(0, split.index), dates };
  }
  return { title, organisation: rest };
}
const cityCountry = /^[\p{L}\p{M} .’'-]+,\s*(?:UK|USA|UAE|United Kingdom|United States(?: of America)?|Germany|Deutschland|France|Spain|Italy|Portugal|Netherlands|Switzerland|Austria|Poland|Sweden|Norway|Finland|Denmark|Ireland|Belgium|Canada|Australia|New Zealand|Brazil|Mexico|Argentina|South Africa|Kenya|Nigeria|India|Pakistan|China|Singapore|Japan|South Korea|United Arab Emirates)$/iu;
const cityCode = /^[\p{L}\p{M} .’'-]+,\s*(?:DE|FR|GB|US|AU|CA|IN|BR|JP|ES|PT|IT|NL|CH|AT|PL|SE|NO|FI|DK|ZA|IE|BE|NZ|MX|AR|KE|NG|PK|CN|SG|KR|AE)$/iu;
const dateOnly = /^(?:(?:\d{1,2}[./-]|[a-zäöü]{3,10}\.?\s+)?(?:19|20)\d{2})(?:\s*[-–—]\s*(?:(?:\d{1,2}[./-]|[a-zäöü]{3,10}\.?\s+)?(?:19|20)\d{2}|present|current|today|heute|jetzt))?$/i;
const headingFor = line => Object.keys(headings).find(key => headings[key].test(line.replace(/:$/, '')));
const bullet = /^[-•▪●*]\s*/;

// Keep uncertain text verbatim. Section headers and spacing remain in the comparison copy.
export function mapCv(source, makeId, wraps = new Set()) {
  const cv = { importSource: source, importWraps: [...wraps] };
  const pending = [];
  const notes = new Set();
  const extra = [];
  let section = 'contact';
  let entry;
  let employerFirst = false;
  let group;
  let skipThrough = -1;
  function contact(line) {
    if (bullet.test(line)) { extra.push(line); return; }
    for (const part of line.split(/\s*[|·•\t]\s*/).filter(Boolean)) {
      let key = '';
      if (/^[^\s@]+@[^\s@]+$/.test(part)) key = 'email';
      else if (/^\+?[\d ()/-]{7,}$/.test(part)) key = 'phone';
      else if (/^(https?:\/\/|www\.|linkedin\.com\/|github\.com\/)\S+$/i.test(part)) key = 'link';
      else if (/^(location|address|standort)\s*:/i.test(part) || cityCountry.test(part) || cityCode.test(part)) key = 'location';
      else if (!cv.name && /^[\p{L}.'’-]+(?: [\p{L}.'’-]+){1,4}$/u.test(part)) {
        key = 'name';
        notes.add('Check the suggested contact details.');
      }
      if (!key && cv.name && !cv.target && /\b(?:engineer|analyst|manager|designer|developer|scientist|consultant|specialist|director)\b/i.test(part)) key = 'target';
      if (key && !cv[key] && part.length <= 240) cv[key] = part;
      else extra.push(part);
    }
  }

  const lines = source.split(/\r\n?|\n/).map(row => row.trim()).filter(Boolean);
  for (const [index, line] of lines.entries()) {
    const following = lines[index + 1] || '';
    if (/^(?:curriculum vitae|lebenslauf|page \d+ of \d+|seite \d+ von \d+)$/i.test(line)) continue;
    if (index <= skipThrough) continue;
    const heading = headingFor(line);
    const append = text => {
      if (!text) return line;
      const continuation = /\p{L}-$/u.test(text) && /^\p{L}/u.test(line) ||
        bullet.test(text.slice(text.lastIndexOf('\n') + 1)) && !/[.!?]$/.test(text) && /^\p{Ll}/u.test(line);
      if ((!wraps.has(index) && !continuation) || bullet.test(line) || dateStart.test(line)) return text + '\n' + line;
      return text + (/\p{L}-$/u.test(text) ? '' : ' ') + line;
    };
    if (heading) {
      section = heading;
      employerFirst = /^earlier experience/i.test(line) || section === 'education';
      group = undefined;
      entry = undefined;
    } else if (/^(languages|sprachen):\s+/i.test(line)) {
      section = 'skills';
      (cv.skills ??= []).push({ id: makeId(), title: line.split(':')[0], details: line.slice(line.indexOf(':') + 1).trim() });
    } else if (section === 'contact') contact(line);
    else if (/^(?:interests|references|hobbies|public speaking|additional information|personal interests|interessen|referenzen):?$/i.test(line)) {
      section = 'unmapped';
      extra.push(line);
    } else if (section === 'unmapped') extra.push(line);
    else if (section === 'summary') cv.summary = append(cv.summary);
    else if (section === 'skills') {
      const split = line.indexOf(': ');
      (cv.skills ??= []).push({ id: makeId(), title: split > 0 ? line.slice(0, split) : '',
        details: split > 0 ? line.slice(split + 2) : line });
    } else {
      // Do not publish a compound date as evidence of employment dates.
      // Keep unresolved records in review until each field has a source.
      if (section === 'roles' && dateStart.test(line) && !dateOnly.test(line) && line.includes('|')) {
        pending.push({index, line});
        entry = group = undefined;
        continue;
      }
      if (section === 'roles' && (line.includes(' / ') && line.split(/\s+\/\s+/).some(part => dateOnly.test(part)) ||
          pending.length && pending.at(-1).index === index - 1)) {
        pending.push({ index, line });
        entry = group = undefined;
        continue;
      }
      const header = entryHeader(line, employerFirst);
      if (section === 'roles' && employerFirst && header.organisation && header.title && header.dates) {
        const description = /^(.+?)\s+\(([^()]+)\)$/.exec(header.title);
        if (description && !/^(?:m\/w\/d|f\/m\/d|remote|contract|part.time|full.time)$/i.test(description[2])) {
          header.title = description[1];
          header['details'] = description[2];
          notes.add('Check parenthetical details separated from earlier job titles.');
        }
      }
      const third = lines[index + 2] || '';
      const tenure = /^\d+ (?:yrs?|years?|mos?|months?)\b/i.test(following);
      const employerHeading = /^(.+)\s+[—–-]\s+(.+, .+)$/.exec(line);
      if (section === 'roles' && !bullet.test(line) && employerHeading && !header.dates &&
          (tenure || group && !bullet.test(following) && dateStart.test(third))) {
        group = { employer: employerHeading[1], location: employerHeading[2] };
        entry = undefined;
        if (tenure) {
          skipThrough = index + 1;
          notes.add('Employer tenure is kept in the extracted text, separate from achievements.');
        }
        notes.add('Check positions under each shared employer heading.');
        continue;
      }
      // A standalone range starts a new block unless a preceding title needs its date.
      if (section === 'roles' && (!entry || entry.dates) && dateStart.test(line) && dateOnly.test(line)) {
        group = undefined;
        entry = { id: makeId(), title: '', organisation: '', dates: line, details: '' };
        (cv.roles ??= []).push(entry);
        const plain = text => text && text.length < 90 && !bullet.test(text) && !dateStart.test(text)
          && !headingFor(text) && !/[.!?:]$/.test(text);
        // A date on its own can precede an explicit "role at employer" header.
        const paired = plain(following) && /^(.+?)\s+(?:@|at)\s+(.+)$/i.exec(following);
        if (paired && !separator.test(paired[1]) && !separator.test(paired[2]) && !dateStart.test(paired[2])) {
          entry.title = paired[1];
          entry.organisation = paired[2];
          skipThrough = index + 1;
        } else if (plain(following) && plain(third) && !separator.test(following) && !separator.test(third)) {
          entry.title = following;
          entry.organisation = third;
          skipThrough = index + 2;
        } else {
          if (plain(following) && !separator.test(following)) {
            entry.title = following;
            skipThrough = index + 1;
          }
          notes.add('Check the date-first experience block. Its title or employer is unclear.');
        }
        continue;
      }
      const datedTitle = header.title && !/[.!?]$/.test(line) && dateStart.test(following);
      const shortHeading = line.length < 90 && !/[.!?]$/.test(line);
      const titleBeforeEmployer = header.title && shortHeading && !group && following.length < 85 && !bullet.test(following)
        && !/[.!?]$/.test(following) && dateStart.test(third);
      const next = !bullet.test(line) && (datedTitle || titleBeforeEmployer ||
        header.title && header.dates ||
        shortHeading && header.organisation && (section !== 'roles' || line.includes('|') || /\sat\s/.test(line)) ||
        section !== 'roles' && entry?.details && shortHeading && !header.dates);
      if (!entry || next && (entry.dates || entry.details || entry.organisation && !datedTitle)) {
        entry = { id: makeId(), title: '', organisation: '', dates: '', details: '' };
        (cv[section] ??= []).push(entry);
        if (!bullet.test(line)) {
          Object.assign(entry, header);
          if (header.organisation) group = undefined;
          if (group && (datedTitle || header.title && header.dates)) {
            entry.organisation = group.employer;
            entry.dates = (header.dates || following) + ' · ' + group.location;
            if (!header.dates) skipThrough = index + 1;
          }
          continue;
        }
      }
      if (!bullet.test(line) && !header.title && !entry.dates) entry.dates = line;
      else if (!bullet.test(line) && !entry.title) entry.title = line;
      else if (!bullet.test(line) && !entry.organisation && !entry.details && !entry.dates && line.length < 85)
        entry.organisation = line;
      else if (section === 'roles') entry.details = append(entry.details);
      else entry.details = [entry.details, line].filter(Boolean).join('\n');
    }
  }
  if (Object.values(cv).some(value => Array.isArray(value) && value.length > 200))
    throw Error('Too many entries to review. Paste a smaller section of the document.');
  if (pending.length) {
    extra.push(...pending.map(item => item.line));
    notes.add('Experience needs review. Some roles and dates could not be linked safely.');
  }
  if (cv.roles?.some(role => !role.dates || !role.organisation || !role.title || dateStart.test(role.title) || role.dates.includes('|')))
    notes.add('A role needs review. Check for missing or misplaced employers, titles and dates.');
  if (cv.roles?.some(role => role.details.split('\n').some(line => dateStart.test(line) || line.includes(' | '))))
    notes.add('A possible role heading in achievements needs review.');
  if (extra.length) notes.add('Unmapped text stays at the end unless you move it.');
  if (cv.roles || cv.education || cv.projects || cv.certifications || cv.community)
    notes.add('Check the suggested titles, employers and dates for each entry.');
  if (!pending.length && !cv.roles && !cv.projects) notes.add('No experience or project heading recognised. Check the original for missed sections.');
  return { cv, masterCv: extra.join('\n'), notes: [...notes], pending };
}

// Only the unresolved block qualifies. References always point back to original lines.
export function fragmentsFor(pending) {
  const fragments = pending.flatMap(({index, line}) => {
    const parts = line.split(/\s+\/\s+|\s*\|\s*/);
    const header = parts.length === 3 && parts.filter(p => dateOnly.test(p)).length === 1;
    return (header ? parts : [line]).map(text => ({index, text, header}));
  });
  if (pending.some((p,i)=>i && p.index !== pending[i-1].index+1) || !fragments[0]?.header || fragments.length > 80 || fragments.some(f => f.text.length > 600 || /@|https?:|www\.|(?:\d[ ()+-]*){9}/i.test(f.text))) return [];
  return fragments;
}

export function spanLabels(fragments, references) {
  if (!Array.isArray(references) || references.length !== fragments.length ||
      references.some((r,i) => !r || Object.keys(r).length !== 2 || r.span !== i || typeof r.label !== 'string'))
    throw Error('Missing or misplaced source span');
  return references.map(r => r.label);
}

export function groundedRoles(fragments, labels, makeId) {
  const fail = () => { throw Error('Unverified structure'); };
  if (!Array.isArray(labels) || !fragments.length || labels.length !== fragments.length) fail();
  const roles = [];
  // A repeated header layout must not silently swap the title and employer.
  const orders = new Map();
  let role;
  for (const [i, f] of fragments.entries()) {
    const label = labels[i];
    if (f.header) {
      if (!role || role.evidence.header !== f.index) {
        const order = labels.slice(i,i+3);
        const dateIndex = order.indexOf('date');
        if (orders.has(dateIndex) && orders.get(dateIndex) !== order.join()) fail();
        orders.set(dateIndex,order.join());
        role = {id:makeId(), title:'', organisation:'', dates:'', details:'', evidence:{header:f.index, claims:[]}};
        roles.push(role);
      }
      const key = {title:'title', employer:'organisation', date:'dates'}[label];
      if (!['title','employer','date'].includes(label) || role[key] || dateOnly.test(f.text) !== (label === 'date')) fail();
      if (label === 'title' && /\b(?:GmbH|AG|LLC|Ltd|Inc|PLC|eG)\.?$/i.test(f.text)) fail();
      role[key] = f.text;
    } else {
      if (!role || !['achievement','continuation'].includes(label) || dateOnly.test(f.text)) fail();
      if (label === 'continuation') {
        if (!role.details || bullet.test(f.text) || /[.!?]$/.test(role.details)) fail();
        role.details += (role.details.endsWith('-') ? '' : ' ') + f.text;
        role.evidence.claims.at(-1).push(f.index);
      } else {
        if (role.details && bullet.test(role.details.split('\n').at(-1)) && !/[.!?]$/.test(role.details)
            && /^\p{Ll}/u.test(f.text)) fail();
        role.details += (role.details ? '\n' : '') + f.text;
        role.evidence.claims.push([f.index]);
      }
    }
  }
  if (roles.some(r => !r.title || !r.organisation || !r.dates)) fail();
  return roles;
}