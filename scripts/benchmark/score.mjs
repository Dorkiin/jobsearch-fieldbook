export function score(t,a) {
  const tidy = s => (s || '').replace(/^[•▪●*-]\s*/, '').replace(/\s+/g,' ').trim();
  const fields = ['title','organisation','dates'];
  let correct = 0, expected = 0, errors = 0, roles = 0, claims = 0, extra = 0, missing = 0;
  function compare(value, truth) {
    if (truth) expected++;
    if (tidy(value) === tidy(truth)) {
      if (truth) correct++;
      return true;
    }
    if (value) errors++;
    else missing++;
    return false;
  }
  for (const k of ['name','email','location','summary']) compare(a[k], t[k]);
  compare(a.skills.map(s=>s.details).join(', '), t.skills);
  for (const k of fields) compare(a.education[0]?.[k],t.education[k]);
  const remaining = [...a.roles];
  let wrongAssociations = 0;
  for (const r of t.roles) {
    const idx = remaining.findIndex(e=>e.title === r.title);
    if (idx < 0 && r.organisation && remaining.some(other =>
      other.title === r.organisation && other.organisation === r.title)) wrongAssociations++;
    const e = idx < 0 ? {} : remaining.splice(idx,1)[0];
    const associated = fields.map(k=>compare(k==='dates' ? e[k]?.split(' · ')[0] : e[k],r[k])).every(Boolean);
    if (associated) roles++;
    else if (idx >= 0 && (e.organisation && e.organisation !== r.organisation || e.dates && e.dates.split(' · ')[0] !== r.dates)) wrongAssociations++;
    const lines = (e.details || '').split('\n').map(tidy).filter(Boolean);
    for (const claim of r.details) {
      const at = lines.indexOf(claim);
      if (at < 0) missing++;
      else { lines.splice(at,1); claims++; }
    }
    extra += lines.length;
  }
  extra += remaining.length + Math.max(0,a.education.length-1);
  const profile = {name:a.name, email:a.email, location:a.location, summary:a.summary, phone:a.phone, link:a.link, target:a.target};
  const unexpected = [a.phone,a.link,a.target,...a.education.map(r=>r.details)].filter(Boolean).length;
  extra += unexpected;
  const unsupported = [profile,...a.roles,...a.education,...a.skills].flatMap(e=>Object.values(e)).filter(v=>v &&
    !tidy(a.raw).replace(/- /g,'-').includes(tidy(v).replace(/- /g,'-')) &&
    !v.split(/\n| · /).every(s=>tidy(a.raw).replace(/- /g,'-').includes(tidy(s).replace(/- /g,'-')))).length;
  return {correct,expected,wrongAssociations,errors,roles,claims,totalClaims:t.roles.flatMap(r=>r.details).length,extra,missing,unsupported,
    fixes:missing+errors+extra, flagged:/unclear|unmapped|no experience|needs review/i.test(a.notes)};
}