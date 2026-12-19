// Pure, deterministic check. UI selections are a separate map, scoped to one file.
export const fields = ['docket_no', 'date', 'job_no', 'cost_code', 'crew_or_plant', 'hours', 'notes'];
export const maxBytes = 1048576;
const norm = value => value.trim().replace(/\s+/g, ' ').toUpperCase();
const fail = message => { throw new Error(message); };
export const hours = cents => cents == null ? 'Unknown' : String(cents / 100);

export function parseCSV(input) {
  if (new TextEncoder().encode(input).length > maxBytes) fail('Choose a file up to 1 MiB.');
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(text)) fail('Choose a UTF-8 CSV without control characters.');
  const out = [];
  let line = 1, start = 1, cells = [], part = '', quoted = false, closed = false;
  // A record can span physical lines. Keep the start line even across blank lines.
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n';
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { part += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else { part += c; if (c === '\n') line++; }
    } else if (c === ',' || c === '\n') {
      if (part.length > 2000) fail('Line ' + start + ' has a field over 2,000 characters.');
      if (cells.length || part || closed || c === ',') cells.push(part);
      if (cells.length > fields.length) fail('Too many columns on line ' + start + '. Quote any commas in notes.');
      part = ''; closed = false;
      if (c === '\n') {
        if (cells.length) out.push({ line: start, cells });
        if (out.length > 2001) fail('Use up to 2,000 rows including roster entries.');
        cells = []; start = ++line;
      }
    } else if (c === '"' && !part && !closed) quoted = true;
    else if (c === '"' || closed) fail('Check the quotation marks on line ' + start + '.');
    else part += c;
  }
  if (quoted) fail('Unclosed quotation mark on line ' + start + '.');
  const head = out.shift()?.cells;
  if (head?.length !== fields.length || fields.some((f, i) => head[i].trim() !== f)) {
    fail('Use the seven column headings in the sample order. See CSV format below.');
  }
  if (!out.length) fail('There are no records below the headings.');
  for (const row of out) {
    if (row.cells.length !== 7) fail('Line ' + row.line + ' needs seven columns. Use empty cells for missing values.');
  }
  return out;
}

function monday(date) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  const day = new Date(date + 'T00:00:00Z');
  if (Number.isNaN(+day) || day.toISOString().slice(0,10) !== date) return null;
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0,10);
}

function amount(raw) {
  if (!/^\d{1,2}(?:\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ''] = raw.split('.');
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return value >= 1 && value <= 2400 ? value : null;
}

function readRow({line, cells}) {
  const [id, date, job, code, crew, raw] = cells.map(s => s.trim());
  const week = monday(date), units = amount(raw);
  const match = job && week && crew ? JSON.stringify([norm(job), date, norm(crew)]) : null;
  const key = norm(id);
  if (key === '@EXPECTED') {
    if (!match || code || raw) fail('Roster line ' + line + ' needs date, job and crew. Leave hours and cost code empty.');
    return {line, cells, id, date, job, crew, week, match, expected: true};
  }
  const issues = [];
  for (const [value, name] of [[id,'docket number'],[date,'date'],[job,'job number'],[code,'cost code'],[crew,'crew or plant'],[raw,'hours']]) {
    if (!value) issues.push('Missing ' + name);
  }
  if (date && !week) issues.push('Invalid date');
  if (raw && units === null) issues.push('Invalid hours');
  const signature = JSON.stringify([match, norm(code), units]);
  return {line, cells, id, date, job, code, crew, week, units, key, match, signature, issues};
}

export function loadWeek(text) {
  const all = parseCSV(text).map(readRow);
  const roster = all.filter(r => r.expected);
  const records = all.filter(r => !r.expected);
  if (!records.length) fail('Include at least one docket row.');
  if (new Set(roster.map(r => r.match)).size !== roster.length) fail('Repeated roster entry. List each crew or plant once per date.');
  const jobs = new Set(all.map(r => norm(r.job)).filter(Boolean));
  const weeks = new Set(all.map(r => r.week).filter(Boolean));
  if (jobs.size > 1) fail('This file contains multiple jobs. Use one job per file.');
  if (weeks.size > 1) fail('Use one Monday to Sunday week per file, including the roster.');
  return {records, roster, job: all.find(r => r.job)?.job || 'Unknown job', week: [...weeks][0] || 'Unknown'};
}

// Only complete conflicting records can be explicitly selected. The remaining
// rows stay on hold. Missing data can only be corrected in the original export.
export function checkWeek(input, compare = true, choices = new Map()) {
  const rows = input.records.map(row => ({...row, state:'Held', reason:row.issues.join(' · '), peers:[]}));
  const groups = new Map();
  for (const r of rows) {
    if (!r.key) continue;
    if (!groups.has(r.key)) groups.set(r.key, []);
    groups.get(r.key).push(r);
  }
  for (const [key, versions] of groups) {
    const conflict = versions.length > 1 && (versions.some(v => v.issues.length) ||
      versions.some(v => v.signature !== versions[0].signature));
    const picked = conflict && versions.find(v => v.line === choices.get(key) && !v.issues.length);
    for (const r of versions) {
      if (conflict) {
        r.conflict = true;
        r.peers = versions;
        r.chosen = picked?.line;
        if (picked === r) r.state = 'Included';
        r.reason = [r.reason, picked ? (picked === r ? 'Selected by reviewer' : 'Reviewer selected line ' + picked.line)
          : 'Conflicting versions · choose one or leave held'].filter(Boolean).join(' · ');
      } else if (!r.issues.length) {
        const first = versions[0];
        r.state = r === first ? 'Included' : 'Duplicate';
        r.reason = r === first ? 'Complete record' : 'Repeat of line ' + first.line + ' · counted once';
        if (r !== first) r.peers = [first];
      }
    }
  }
  const counts = {Included:0,Held:0,Duplicate:0}, sums = {...counts};
  const byCode = new Map(), seen = new Map();
  let unknown = 0;
  for (const r of rows) {
    counts[r.state]++;
    if (r.units == null) unknown++;
    else sums[r.state] += r.units;
    if (r.state === 'Included') {
      const k = norm(r.code);
      const group = byCode.get(k) || {name:r.code, units:0};
      group.units += r.units;
      byCode.set(k, group);
    }
    if (r.match) {
      if (!seen.has(r.match)) seen.set(r.match, []);
      seen.get(r.match).push(r);
    }
  }
  const comparing = compare && input.roster.length > 0;
  const roster = input.roster.map(r => {
    const peers = seen.get(r.match) || [];
    const state = !comparing ? 'Skipped' : !peers.length ? 'Missing' :
      peers.some(p => p.state === 'Included') ? 'Found' : 'Review';
    const reason = {Skipped:'Roster check off',Missing:'No matching source row · confirm with site',
      Found:'Matching docket supplied',Review:'Matching row on hold · check before use'}[state];
    return {...r, peers, state, reason};
  });
  const gaps = roster.filter(r => r.state === 'Missing');
  const flags = rows.filter(r => r.state !== 'Included' || r.conflict).concat(gaps);
  return {job:input.job, week:input.week, rows, roster, comparing, gaps, flags, counts, sums, unknown,
    total:sums.Included+sums.Held+sums.Duplicate, codes:[...byCode.values()]};
}
