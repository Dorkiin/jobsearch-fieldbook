const headings = {
  contact: /^(contact( information| details)?|personal details|kontakt)$/i,
  summary: /^(profile|professional (profile|summary)|personal statement|summary|about me|profil|kurzprofil)$/i,
  roles: /^((professional |relevant |work |employment |career |earlier )?(experience|history)|employment|berufserfahrung|beruflicher werdegang)$/i,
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
  const cv = { importSource: source };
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
    if (index <= skipThrough) continue;
    const heading = headingFor(line);
    const append = text => {
      if (!text) return line;
      if (!wraps.has(index) || bullet.test(line) || dateStart.test(line)) return text + '\n' + line;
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
      const header = entryHeader(line, employerFirst);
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
        if (plain(following) && plain(third) && !separator.test(following) && !separator.test(third)) {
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
      const datedTitle = header.title && dateStart.test(following);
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
  if (extra.length) notes.add('Unmapped text stays at the end unless you move it.');
  if (cv.roles || cv.education || cv.projects || cv.certifications || cv.community)
    notes.add('Check the suggested titles, employers and dates for each entry.');
  if (!cv.roles && !cv.projects) notes.add('No experience or project heading recognised. Check the original for missed sections.');
  return { cv, masterCv: extra.join('\n'), notes: [...notes] };
}
