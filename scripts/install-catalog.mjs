import { readFile,writeFile } from 'node:fs/promises';
import { embedVersion } from '../src/domain/pilot.mjs';

const {model,jobs,goals,vectors}=JSON.parse(await readFile(process.env.MATCHMAPPE_EMBED_INDEX || 'catalog/occupations.json','utf8'));
const labels=new Set([...goals,...Object.values(jobs)]);
if(model!==embedVersion||goals.length!==8||new Set(goals).size!==8||!Object.keys(jobs).length||
  Object.keys(jobs).some(k=>!/^[a-f0-9]{64}$/.test(k))||
  [...labels].some(t=>typeof t!=='string'||t.length>120||!t.trim()||/[@:/]|\d{5}|www\.|https/i.test(t)||
    !Array.isArray(vectors[t])||vectors[t].length!==1024||!vectors[t].every(Number.isFinite)))throw Error('Invalid public catalog');
const publicVectors=Object.fromEntries([...labels].map(k=>[k,vectors[k]]));
await writeFile('dist/web/pilot-index.json',JSON.stringify({model,jobs,goals,vectors:publicVectors}));
const index='dist/web/index.html';
await writeFile(index,(await readFile(index,'utf8')).replace('<head>','<head><meta name="managed-index" content="enabled">'));
