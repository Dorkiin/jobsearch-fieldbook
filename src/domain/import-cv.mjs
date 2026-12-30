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
const bullet = /^[-•▪●*]\s*/;

// Keep uncertain text verbatim. Section headers and spacing remain in the comparison copy.
export function mapCv(source, makeId) {
  const cv = { importSource: source };
  const notes = new Set();
  const extra = [];
  let section = 'contact';
  let entry;
  let employerFirst = false;
  let group;
  let tenure;
  function contact(line) {
    if (bullet.test(line)) { extra.push(line); return; }
    for (const part of line.split(/\s*[|·•\t]\s*/).filter(Boolean)) {
      let key = '';
      if (/^[^\s@]+@[^\s@]+$/.test(part)) key = 'email';
      else if (/^\+?[\d ()/-]{7,}$/.test(part)) key = 'phone';
      else if (/^(https?:\/\/|www\.|linkedin\.com\/|github\.com\/)\S+$/i.test(part)) key = 'link';
      else if (/^(location|address|standort)\s*:/i.test(part) || /^[\p{L} .'-]+,\s*(Germany|Deutschland|DE)$/iu.test(part)) key = 'location';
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
    const heading = Object.keys(headings).find(key => headings[key].test(line.replace(/:$/, '')));
    if (heading) {
      section = heading;
      employerFirst = /^earlier experience/i.test(line) || section === 'education';
      group = tenure = undefined;
      entry = undefined;
    } else if (/^(languages|sprachen):\s+/i.test(line)) {
      section = 'skills';
      (cv.skills ??= []).push({ id: makeId(), title: line.split(':')[0], details: line.slice(line.indexOf(':') + 1).trim() });
    } else if (section === 'contact') contact(line);
    else if (/^(?:interests|references|hobbies|public speaking|additional information|personal interests|interessen|referenzen):?$/i.test(line)) {
      section = 'unmapped';
      extra.push(line);
    } else if (section === 'unmapped') extra.push(line);
    else if (section === 'summary') cv.summary = [cv.summary, line].filter(Boolean).join('\n');
    else if (section === 'skills') {
      const split = line.indexOf(': ');
      (cv.skills ??= []).push({ id: makeId(), title: split > 0 ? line.slice(0, split) : '',
        details: split > 0 ? line.slice(split + 2) : line });
    } else {
      const header = entryHeader(line, employerFirst);
      // A company heading may precede several dated positions. Preserve the
      // heading as a single unit rather than inferring a new employer per role.
      if (section === 'roles' && !entry && /^.+ — .+, .+$/.test(line) &&
          !header.dates && /^\d+ (?:yrs?|years?|mos?|months?)\b/i.test(following)) {
        group = line;
        tenure = following;
        notes.add('Check positions under the shared employer heading. Fill in any blank employer fields.');
        continue;
      }
      if (tenure && !entry && line === tenure && dateStart.test(lines[index + 2] || '')) continue;
      const datedTitle = header.title && dateStart.test(following);
      const shortHeading = line.length < 90 && !/[.!?]$/.test(line);
      const titleBeforeEmployer = header.title && shortHeading && !group && following.length < 85 && !bullet.test(following)
        && !/[.!?]$/.test(following) && dateStart.test(lines[index + 2] || '');
      const next = !bullet.test(line) && (datedTitle || titleBeforeEmployer ||
        header.title && header.dates ||
        shortHeading && header.organisation && (section !== 'roles' || line.includes('|') || /\sat\s/.test(line)) ||
        section !== 'roles' && entry?.details && shortHeading && !header.dates);
      if (!entry || next && (entry.dates || entry.details || entry.organisation && !datedTitle)) {
        const previous = entry;
        entry = { id: makeId(), title: '', organisation: '', dates: '', details: '' };
        (cv[section] ??= []).push(entry);
        if (!bullet.test(line)) {
          Object.assign(entry, header);
          if (group && !previous) {
            entry.organisation = group;
            if (line === tenure) entry.title = '';
            entry.details = tenure;
          } else if (group && datedTitle && !entry.organisation && tenure.includes(line)) entry.organisation = group;
          continue;
        }
      }
      if (!bullet.test(line) && !header.title && !entry.dates) entry.dates = line;
      else if (!bullet.test(line) && !entry.title) entry.title = line;
      else if (!bullet.test(line) && !entry.organisation && !entry.details && !entry.dates && line.length < 85)
        entry.organisation = line;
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
