import { SaxesParser } from 'saxes';

export function parseXml(text) {
  const rows = [];
  const stack = [];
  let row, section, value;
  const parser = new SaxesParser();
  parser.on('doctype', () => { throw Error('Unexpected XML doctype'); });
  parser.on('opentag', ({ name }) => {
    if (!stack.length && name !== 'workzag-jobs') throw Error('Unexpected Personio root');
    if (stack.length === 1 && name !== 'position') throw Error('Unexpected Personio record');
    stack.push(name);
    value = '';
    if (name === 'position') row = { offices: [], sections: [] };
    if (name === 'jobDescription') section = {};
  });
  const append = chunk => { value += chunk; };
  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('closetag', ({ name }) => {
    stack.pop();
    if (name === 'position') rows.push(row);
    else if (name === 'office') row.offices.push(value.trim());
    else if (name === 'jobDescription') row.sections.push(section);
    else if (stack.at(-1) === 'jobDescription' && ['name', 'value'].includes(name)) section[name] = value.trim();
    else if (stack.at(-1) === 'position' && ['id', 'name', 'createdAt', 'schedule', 'employmentType'].includes(name)) row[name] = value.trim();
  });
  parser.write(text).close();
  return rows;
}
