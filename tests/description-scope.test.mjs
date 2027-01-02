import test from 'node:test';
import assert from 'node:assert/strict';
import { descriptionPilot, descriptionScope } from '../src/server/description-scope.mjs';

test('title controls description selection across employers, in German and English', () => {
  const examples = {
    tech:['Data Analyst', 'Business Intelligence Engineer', 'Werkstudent Datenanalyse',
      'Data Engineer', 'Softwareentwickler', 'Front-End Developer', 'Site Reliability Engineer'],
    store:['Aushilfe im Verkauf', 'Verkäuferin', 'Sales Assistant', 'Store Manager','Kassierer','Filialleiter'],
    hotel:['Guest Relations Agent','Housekeeping Manager', 'Night Auditor','Hotelfachfrau','Front desk agent'],
    food:['Barista','Bartender','Commis de Rang','Sous-Chef','Küchenhilfe','Kellnerin','Restaurant Supervisor'],
  };
  for (const [family,titles] of Object.entries(examples)) {
    for (const role of titles) assert.equal(descriptionScope({role,company:'Example'}),family,role);
  }
  assert.equal(descriptionScope({role:'Data Engineer',company:'AccorHotel'}),'tech');
  assert.equal(descriptionScope({role:'Front Office Agent',company:'Example Hotel'}),'hotel');
  assert.equal(descriptionScope({role:'Front Office Agent',company:'Business Advisory'}),null);
});

test('exclude academic work and incidental industry references', () => {
  for (const role of ['PhD position in Data Analytics','Postdoctoral Researcher in Machine Learning',
    'Wissenschaftlicher Mitarbeiter Softwareentwicklung','Abschlussarbeit in Data Engineering',
    'Professor of Software Engineering','Duales Studium Informatik','Thesis – Data Management',
    'Warehouse Sales Assistant','Online Store Manager','Category Manager IT & Software','Cloud Sales Executive','Filialleitung Autovermietung','Store Development Manager','Kitchen Planner',
    'District Manager','Vertriebsmitarbeiter im Außendienst für die Gastronomie','Online Marketing',
    'Servicekraft in der Pflege','Sales Manager für Restaurants','Architect for Hotels','Director of Finance',
    'Sales Executive – Cloud Software', 'Customer Success Manager, Hotel Software','Schülerpraktikum im Verkauf']) {
    assert.equal(descriptionScope({role,company:'Example Hotel'}),null,role);
  }
});

test('pilot caps split the budget fairly across employers and ignore duplicates, stale and complete postings', () => {
  const tech = { role:'Data Analyst', company:'One', ats:'SmartRecruiters', summaryOnly:true, url:'https://example.net/1' };
  const roles = [
    tech, {...tech,role:'DATA ANALYST',url:'https://example.net/2'},
    {...tech,role:'BI Analyst'}, {...tech,role:'Analyst',company:'Two',url:'https://example.net/3'},
    {...tech,role:'Barista',posting:'Existing',url:'https://example.net/4'},
    {...tech,role:'Bartender',stale:true,url:'https://example.net/5'},
    {...tech,role:'Housekeeping',ats:'Personio',url:'https://example.net/6'},
    {...tech,role:'Sales Assistant',summaryOnly:false,url:'https://example.net/7'},
    {...tech,role:'Store Manager',company:'Three',url:'https://example.net/8'},
    ...Array.from({length:60},(_,i)=>({...tech,role:'Software Engineer '+i,url:'https://example.net/role/'+i})),
    {...tech,company:'Two',role:'BI Analyst',url:'https://example.net/9'},
  ];
  const sample = descriptionPilot(roles);
  assert.equal(sample.length,41);
  assert.deepEqual(sample.slice(0,2).map(item=>item.job.company),['One','Two']);
  assert.equal(sample.at(-1).family,'store');
  assert.equal(new Set(sample.map(item=>item.job.url)).size,41);
  assert.equal(sample.filter(item=>item.family==='tech').length,40);
});

test('a large retail board cannot displace the data, hotel and food samples', () => {
  const ad = { role:'Software Engineer', company:'One', ats:'SmartRecruiters', summaryOnly:true };
  const roles = [
    { ...ad, role:'Ausbildung Fachinformatik', url:'https://example.net/training' },
    { ...ad, role:'Data Engineer', url:'https://example.net/de' },
    { ...ad, role:'ML Engineer', url:'https://example.net/ml' },
    ...Array.from({length:350},(_,i)=>({...ad, role:'Verkäufer '+i, url:'https://example.net/store/'+i})),
    { ...ad, role:'Barista', url:'https://example.net/food' },
    { ...ad, role:'Hotel Porter', url:'https://example.net/hotel' },
    { ...ad, role:'Professor of Data Engineering', url:'https://example.net/academic' },
  ];
  const sample = descriptionPilot(roles);
  assert.equal(sample[0].job.role,'Data Engineer');
  assert.equal(sample.filter(item=>item.family==='store').length,30);
  assert.equal(sample.filter(item=>item.family==='food').length,1);
  assert.equal(sample.filter(item=>item.family==='hotel').length,1);
  assert.equal(sample.length,35);
});

test('pickup missed functions while avoiding incidental product and sector names',()=>{
  const examples = {
    tech:['AnwendungsbetreuerIn ERP-System','SAP Inhouse Consultant', 'IT - Solution Architect Banking',
      'Lead Cyber Defense Analyst','Senior IT Risk & Controls Analyst', 'Senior AI Automation Engineer',
      'Senior Pricing Analyst', 'Forward Deployed Engineer','Werkstudent mit Schwerpunkt IT'],
    store:['Warenverräumer im Supermarkt', 'Regalbetreuung / Warenpräsentation', 'Mitarbeiter Warenverräumung'],
    food:['Stellvertretende/r Barchef/in', 'Frühstücksköchin', 'Pizzabäcker', 'Sommelier Champagnerbar'],
    hotel:['Resort Reservations Agent','Hotel Empfangsmitarbeiterin', 'Rooms Division Manager im Hotel'],
  };
  for (const [family,titles] of Object.entries(examples)) {
    for (const role of titles) assert.equal(descriptionScope({role,company:'Example'}),family,role);
  }
  for(const role of ['Werkstudent Marketing mit KI','SAP Sales Executive','Marketing Trainee - E-Commerce & AI',
    'Laborant Abfallentsorgung & Spülküche','Warenverräumer Lager','Store Manager Online Store Development',
    'PhD – Data Science', 'Legal Counsel IT & Privacy','Data Center Construction Manager',
    'Physical Security Analyst','Empfangsmitarbeiterin','Head of Field Sales','Verkaufsberater Autovermietung',
    'Sales Engineer AI', 'Mitarbeiter SAP Key User','Application for future employment']) {
    assert.equal(descriptionScope({role,company:'Example'}),null,role);
  }
  assert.equal(descriptionScope({company:'TMS',role:'Inditex Abteilungsleiter / Department Manager (m/w/d) Köln'}),'store');
  assert.equal(descriptionScope({company:'Consulting',role:'Abteilungsleiter / Department Manager (m/w/d) Köln'}),null);
  assert.equal(descriptionScope({company:'dean&david Köln',role:'Minijob - Service (m/w/d)'}),'food');
});
