import { checkWeek, loadWeek, hours, fields, maxBytes } from './checker.js';
import { workbook } from './xlsx.js';

const get = id => document.getElementById(id);
const text = (id, value) => { get(id).textContent = value; };
const fmt = value => hours(value) + ' h';
const nodes = (tag, value, parent) => {
  const el = document.createElement(tag);
  el.textContent = value;
  parent.append(el);
  return el;
};
const names = ['Docket','Date','Job','Cost code','Crew or plant','Hours','Notes'];
const dateFmt = new Intl.DateTimeFormat('en-AU', {weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const dateLabel = day => dateFmt.format(new Date(day + 'T00:00:00Z'));
const btn = (parent, title, action) => {
  const b = nodes('button',title,parent);
  b.type = 'button';
  b.addEventListener('click',action);
  return b;
};
let input, data, sample, revision = 0;
const choices = new Map();
const entries = new Map();

function inspect(r, jump = true) {
  const source = get('trace');
  source.hidden = false;
  for (const [line, b] of entries) b.setAttribute('aria-pressed', String(line === r.line));
  text('source-type',r.expected ? 'Expected roster entry' : 'Original docket');
  text('source-line','CSV line ' + r.line);
  text('source-title', r.expected ? dateLabel(r.date) + ' · No matching docket' : r.id || 'No docket number');
  text('reason',r.expected ? 'The roster lists this plant or crew, but no matching docket arrived. Confirm whether work went ahead.' : r.reason);
  const dl = get('fields');
  dl.replaceChildren();
  fields.forEach((_,i) => {
    if (r.expected && [0,3,5].includes(i)) return;
    nodes('dt',names[i],dl);
    const item = nodes('dd',r.cells[i].trim() ? r.cells[i] : (i === 6 ? '—' : 'Missing'),dl);
    if (!r.cells[i].trim() && i !== 6) item.className = 'dc-missing';
  });
  const related = get('related'), review = get('review');
  related.replaceChildren();
  review.replaceChildren();
  for (const peer of r.peers) {
    if (r.line !== peer.line) btn(related,'See line ' + peer.line + ' · ' + hours(peer.units) +
      (peer.units == null ? '' : ' h'),()=>inspect(peer));
  }
  if (r.conflict) {
    nodes('p','Check the original with site staff. A selection includes just one complete version and stays in this browser session.',review);
    if (!r.issues.length && r.line !== r.chosen) {
      btn(review,'Use line ' + r.line + ' only',()=>{choices.set(r.key,r.line); render(r.line);});
    }
    if (r.chosen) btn(review,'Undo selection',()=>{choices.delete(r.key); render(r.line);});
  }
  if (r.state === 'Held' && !r.conflict) nodes('p','Held outside the total. Supply the missing or corrected details in your CSV, then check it again.',review);
  if (jump) {
    source.focus({preventScroll:true});
    source.scrollIntoView({block:'start'});
  }
}

function render(selected) {
  data = checkWeek(input,get('compare').checked,choices);
  get('dc-results').hidden = false;
  text('kind',sample ? 'Fictional sample' : 'Your CSV · Local check');
  const reference = data.week === 'Unknown' ? 'Week unknown' : 'Week of ' + new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(data.week + 'T00:00:00Z'));
  text('job',data.job + ' · ' + reference);
  text('included',fmt(data.sums.Included));
  text('held',fmt(data.sums.Held));
  text('duplicates',fmt(data.sums.Duplicate));
  let x = 0;
  const rects = get('split-bar').querySelectorAll('rect');
  [data.sums.Included,data.sums.Held,data.sums.Duplicate].forEach((v,i)=>{
    const w = data.total ? 1000*v/data.total : 0;
    rects[i+1].setAttribute('x',x);
    rects[i+1].setAttribute('width',w);
    x += w;
  });
  const count = data.rows.length;
  text('reconcile',fmt(data.total) + ' recorded · ' + count + (count===1?' docket row':' docket rows') +
    (data.unknown ? ' · ' + data.unknown + ' with unknown hours' : ''));
  get('switch').hidden = !data.roster.length;
  text('roster-result', !data.roster.length ? 'No roster supplied. Missing records were not checked.' :
    !data.comparing ? 'Roster check off. Only supplied dockets are counted.' :
      data.roster.length + ' expected entries · ' + data.gaps.length + ' without a matching docket.');
  const flags = get('flags'), records = get('records');
  flags.replaceChildren();
  records.replaceChildren();
  entries.clear();
  text('flag-count',String(data.flags.length));
  if (!data.flags.length) nodes('p','No exceptions in the checks performed. Inspect any original docket below.',flags);
  for (const r of data.flags) {
    const b = btn(flags,'',()=>inspect(r));
    entries.set(r.line,b);
    const category = r.expected ? 'Roster gap' : r.conflict ? 'Version check' : r.state === 'Duplicate' ? 'Duplicate' : 'Incomplete';
    const row = nodes('span',category,b);
    row.className = 'dc-tag dc-' + r.state.toLowerCase();
    nodes('span','Line ' + r.line,b);
    nodes('strong',r.expected ? dateLabel(r.date) + ' · ' + r.crew : (r.id || 'Missing ID') +
      (r.units == null ? ' · Unknown hours' : ' · ' + fmt(r.units)),b);
    nodes('span',r.reason,b);
  }
  for (const r of data.rows) {
    const b = btn(records,'',()=>inspect(r));
    for (const t of ['Line ' + r.line, r.id || 'Missing ID', r.date || 'No date',r.units == null?'Unknown':fmt(r.units),r.state]) nodes('span',t,b);
  }
  const match = data.flags.find(r=>r.line===selected);
  inspect(match || data.flags[0] || data.rows[0],!!match);
  text('status',fmt(data.sums.Included) + ' included. ' + data.flags.length + ' flagged entries.');
}

function sampleText() {
  return fetch(new URL('./JW-204.csv',import.meta.url)).then(response=>{
    if (!response.ok) throw new Error('Sample unavailable. Try loading a CSV.');
    return response.text();
  });
}

async function load(file) {
  const id = ++revision;
  get('dc-results').hidden = get('dc-error').hidden = true;
  input = data = null;
  choices.clear();
  try {
    if (file && file.size > maxBytes) throw new Error('Choose a CSV up to 1 MiB.');
    const raw = file ? new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()) : await sampleText();
    if (revision !== id) return;
    input = loadWeek(raw);
    sample = !file;
    get('compare').checked = !!input.roster.length;
    get('all').open = false;
    render();
  } catch (e) {
    if (revision !== id) return;
    text('dc-error',e instanceof TypeError ? 'Could not read this file. Check the sample or select a UTF-8 CSV.' : e.message);
    get('dc-error').hidden = false;
  }
}

document.querySelector('.dc a[href="#csv-format"]').addEventListener('click',()=>{
  get('csv-format').open = true;
});
get('choose').addEventListener('click',()=>get('csv').click());
get('csv').addEventListener('change',event=>{
  const file = event.target.files[0];
  event.target.value = '';
  if (file) load(file);
});
get('load').addEventListener('click',()=>load(null));
get('compare').addEventListener('change',()=>render());
get('excel').addEventListener('click',()=>{
  if (!data) return;
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const url = URL.createObjectURL(new Blob([workbook(data,sample)],{type:mime}));
  const link = document.createElement('a');
  link.download = (sample ? 'JW-204-sample-' : 'checked-dockets-') + data.week + '.xlsx';
  link.href = url;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
  text('status','Excel report prepared. Check held rows before using the figures.');
});
get('dc-app').hidden = false;
load(null);
