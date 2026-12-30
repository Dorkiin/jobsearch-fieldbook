import { strToU8, zipSync } from 'fflate';

export const seed = 20261230;
export function corpus() {
  let state = seed;
  const pick = values => values[(state = (Math.imul(state, 1664525) + 1013904223) >>> 0) % values.length];
  const layouts = ['inline','stacked','dates','group','missing','early','broken','side','reverse','paired'];
  return Array.from({ length: 50 }, (_, index) => {
    const id = index + 1;
    const layout = layouts[index % 10];
    const held = index % 10 >= 8;
    const de = (Math.floor(index / 10) + index) % 2 === 1;
    const format = ['pdf','docx','odt'][index % 3];
    const name = pick(['Sam','Robin','Lina','Mina','Alex']) + ' ' + pick(['Keller','Ortiz','Dahl','Gomes','Novak','Santos','Chen']);
    const email = 'case' + id + '@example.invalid';
    const location = pick(['Lisbon, Portugal','London, UK','Lagos, Nigeria','Montréal, Canada','Warsaw, PL','Zürich, CH','Köln, Deutschland']);
    const employer = pick(['Pine Labs','Atlas Works','Faro Studio','Nordlicht GmbH','Kite Research']);
    const titles = de ? ['Projektleiterin','Analystin','Redakteurin'] : pick([
      ['Operations Lead','Planner','Coordinator'], ['Research Fellow','Lab Assistant','Tutor'],
      ['Brand Manager','Designer','Illustrator'], ['Senior Analyst','Analyst','Assistant']]);
    const date = pick(['2023 – ' + (de ? 'heute' : 'Present'), '04/2023 – 06/2026','2023–2026']);
    const missing = layout === 'missing';
    const group = layout === 'group';
    const roles = titles.map((title, i) => {
      const n = id + i * 7;
      const details = de ? ['Betreute ' + n + ' Projekte mit internationalen Partnern.', 'Schulte ' + (n+3) + ' Personen.'] :
        ['Coordinated ' + n + ' projects with international partners.', 'Trained ' + (n+3) + ' colleagues.'];
      if (layout === 'early') details.splice(0, 2, i ? 'InDesign, Excel' : 'Data analysis');
      const organisation = missing && i === 1 ? '' : i === 2 ? 'Elm Press' : group || !i ? employer : 'Vela AG';
      const dates = missing && i === 2 ? '' : [date, '2020 – 2022','2019'][i];
      return { title, organisation, dates, details };
    });
    const two = ['side','paired'].includes(layout) || index % 7 === 0;
    const header = index % 4 === 1;
    const marker = pick(['• ', '- ', '', '', '▪ ']);
    const skills = de ? 'Englisch, Deutsch' : 'English, German';
    const education = { title: de ? 'BA Geschichte' : 'BA History', organisation:'Orchid College', dates:'2018' };
    const summary = de ? 'Ich koordiniere internationale Forschungs-Projekte.' : 'I manage projects from end-to-end.';
    const contact = [name, location, email, de ? 'Kurzprofil' : 'Summary', ...summary.replace(/-(?=Projekte|to-end)/, '-\n').split('\n')];
    const body = [layout === 'early' ? 'Earlier experience' : layout === 'broken' ? (de ? 'Stationen' : 'Where I worked') :
      de ? pick(['Berufserfahrung','Beruflicher Werdegang','Berufspraxis']) : pick(['Experience','Employment history','Career experience'])];
    roles.forEach(({title, organisation, dates, details}, i) => {
      if (layout === 'early') {
        body.push(organisation + ' — ' + title + ' (' + details[0] + '), ' + dates);
        return;
      }
      if (group) {
        if (i !== 1) body.push(organisation + ' — ' + location, i ? '1 year' : '6 years');
        body.push(title, dates);
      } else if (layout === 'dates') body.push(dates, title, organisation);
      else if (layout === 'stacked') body.push(title, organisation, dates);
      else if (layout === 'reverse') body.push(dates + ' | ' + title + ' | ' + organisation);
      else if (layout === 'paired') body.push(title + ' @ ' + organisation, dates);
      else if (layout === 'broken') body.push([title, dates, organisation].join(' / '));
      else body.push([title, organisation, dates].filter(Boolean).join(' | '));
      for (const claim of details) {
        const split = marker && index % 3 !== 2 && claim.length > 35;
        body.push(marker + (split ? claim.replace(/ (international)/,'\n$1') : claim));
      }
    });
    body.push(de ? 'Ausbildung' : 'Education', [education.title, education.organisation, education.dates].join(' | '),
      de ? 'Sprachen' : 'Languages', skills);
    return { id, layout, held, format, de, two, header, font: pick([10,11,12]), contact, body,
      truth: {name, location, email, summary, roles, education, skills} };
  });
}

const xml = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export async function renderFile(c, page) {
  const head = c.header ? ['Curriculum Vitae'] : [];
  const foot = c.header ? ['Page 1 of 1'] : [];
  const cols = c.two ? [c.contact,c.body] : [[...c.contact,...c.body]];
  if (c.format === 'pdf') {
    const html = rows => rows.map(s => '<div>' + xml(s).replaceAll('\n','<br>') + '</div>').join('');
    await page.setContent('<style>body{font:' + c.font + 'pt/1.2 Arial}div{margin:0 0 5px}main{display:grid;grid-template-columns:' +
      (c.two ? '32% 65%' : '100%') + ';gap:3%}</style>' + html(head) + '<main>' +
      cols.map(col => '<section>' + html(col) + '</section>').join('') + '</main>' + html(foot));
    return page.pdf({format:'A4',margin:{top:'12mm',bottom:'12mm',left:'12mm',right:'12mm'}});
  }
  const docx = c.format === 'docx';
  const para = s => docx ? '<w:p><w:r><w:t>' + xml(s).replaceAll('\n','</w:t><w:br/><w:t>') + '</w:t></w:r></w:p>' :
    '<text:p>' + xml(s).replaceAll('\n','<text:line-break/>') + '</text:p>';
  const columns = cols.map(col => col.map(para).join(''));
  const table = docx ? '<w:tbl><w:tblGrid><w:gridCol w:w="2900"/><w:gridCol w:w="6200"/></w:tblGrid><w:tr>' +
    columns.map(col => '<w:tc>'+col+'</w:tc>').join('') + '</w:tr></w:tbl>' :
    '<table:table table:name="Columns"><table:table-column table:number-columns-repeated="2"/><table:table-row>' +
    columns.map(col => '<table:table-cell>'+col+'</table:table-cell>').join('') + '</table:table-row></table:table>';
  const content = head.map(para).join('') + (c.two ? table : columns[0]) + foot.map(para).join('');
  const mime = 'application/vnd.oasis.opendocument.text';
  const files = docx ? {
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml':'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+content+'</w:body></w:document>'
  } : {
    mimetype:mime,
    'META-INF/manifest.xml':'<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="'+mime+'"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>',
    'content.xml':'<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" office:version="1.2"><office:body><office:text>'+content+'</office:text></office:body></office:document-content>'
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,strToU8(v)])), {level:0,mtime:new Date(2020,0,1)}));
}

// Keep this panel out of routine tests. Rotate the seed and layouts after evaluation.
export function reserve(seed) {
  return corpus().filter(c=>c.layout==='inline' || c.layout==='dates').map((c,i)=>{
    const roles = c.truth.roles.map((r,j)=>({...r,
      organisation:['Woven Archive','Berg & Tal eG','Orion Collective'][(seed+i+j)%3],
      title:(c.de ? ['Kuratorin','Lehrkraft','Autorin'] : ['Curator','Lecturer','Writer'])[j],
      details:[c.de ? 'Dokumentierte Ausstellungen.' : 'Documented exhibitions.'],
    }));
    const layout = i%2 ? 'employer-first' : 'split-date';
    const body = [c.body[0], ...roles.flatMap(r=>[
      ...(i%2 ? [[r.organisation,r.title,r.dates].join(' / ')] : [r.dates,r.title+' @ '+r.organisation]),
      ...r.details,
    ]), ...c.body.slice(-4)];
    return {...c,held:true,layout,body,truth:{...c.truth,roles}};
  });
}
