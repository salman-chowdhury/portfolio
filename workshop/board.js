import { machines, clock, plan, policies, exportPlan } from './planner.js';

const get = id => document.getElementById(id);
const accents = ['#d1b8ff', '#7ee5d0', '#92bcff', '#ffd092', '#ffacc8'];
const svgNS = 'http://www.w3.org/2000/svg';

function node(parent, kind, attrs, text = '') {
  const el = document.createElementNS(svgNS, kind);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text) el.textContent = text;
  parent.append(el);
  return el;
}

function chart(result) {
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 708 174');
  svg.setAttribute('aria-hidden', 'true');
  const hatch = node(node(svg, 'defs', {}), 'pattern',
    { id: 'wait', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(35)' });
  node(hatch, 'rect', { width: 2, height: 7, fill: '#caaae4' });
  for (let hour = 0; hour <= 5; hour++) {
    const x = 76 + hour * 120;
    node(svg, 'line', { x1: x, x2: x, y1: 30, y2: 166, stroke: '#49405d' });
    node(svg, 'text', { x, y: 20, fill: '#d8d2ee', 'text-anchor': 'middle' }, clock(hour * 60));
  }
  machines.forEach((name, station) => {
    const y = 39 + station * 46;
    node(svg, 'text', { x: 0, y: y + 23, fill: '#f6f4ff' }, name);
    if (!station) node(svg, 'rect', { x: 76, y, height: 32, width: 2 * result.delay, fill: 'url(#wait)' });
    result.orders.forEach(({ job, steps }, i) => {
      const { start, end } = steps[station];
      const x = 76 + 2 * start, width = 2 * (end - start) - 2;
      node(svg, 'rect', { x, y, width, height: 32, rx: 4, fill: accents[i] });
      if (width >= 18) node(svg, 'text',
        { x: x + width / 2, y: y + 23, 'text-anchor': 'middle', fill: '#160f21' }, job.id);
    });
  });
  get('chart').replaceChildren(svg);
}

function cell(row, tag, text, cls) {
  const el = document.createElement(tag);
  if (tag === 'th') el.scope = 'row';
  el.textContent = text;
  if (cls) el.className = cls;
  row.append(el);
  return el;
}

function timing(row, time, due) {
  const el = cell(row, 'td', clock(time));
  const delta = time - due;
  if (delta > 0) {
    const label = document.createElement('small');
    label.textContent = delta + 'm late';
    el.append(label);
  }
}

function update() {
  const delay = get('delay').valueAsNumber;
  const original = plan(delay, 'fcfs');
  const next = plan(delay, get('rule').value);
  get('minutes').textContent = delay + ' min';
  get('delay').setAttribute('aria-valuetext', delay + ' minutes');
  for (const b of document.querySelectorAll('[data-delay]')) {
    b.setAttribute('aria-pressed', String(Number(b.dataset.delay) === delay));
  }
  get('return-time').textContent = delay ? 'Printer back at ' + clock(delay) : 'Printer ready at 08:00';
  get('strategy').textContent = policies[next.rule];
  get('original').textContent = original.onTime + ' of 5';
  get('alternative').textContent = next.onTime + ' of 5';
  const first = next.queue[0].job.name.toLowerCase();
  const flags = next.late.map(({ job }) => job.name.toLowerCase()).join(' and ');
  get('decision').textContent = 'Start with ' + first + '. ' + (flags
    ? 'Check pickup times for ' + flags + '.'
    : 'All five orders could be ready by pickup.');
  const final = next.queue.at(-1);
  const spare = final.job.due - final.ready;
  get('tradeoff').textContent = final.job.name + ' finish last at ' + clock(final.ready) + ', ' +
    (spare === 0 ? 'right at pickup.' : Math.abs(spare) + ' min ' + (spare > 0 ? 'before' : 'after') + ' pickup.');
  chart(next);
  get('orders').replaceChildren(...next.queue.map(({ job, ready }) => {
    const row = document.createElement('tr');
    cell(row, 'th', job.id + ' · ' + job.name, 'job-' + job.id);
    cell(row, 'td', clock(job.due));
    timing(row, original.orders.find(o => o.job.id === job.id).ready, job.due);
    timing(row, ready, job.due);
    return row;
  }));
}

function setDelay(value) {
  get('delay').value = value;
  update();
}
get('delay').addEventListener('input', update);
get('rule').addEventListener('change', update);
document.querySelectorAll('[data-delay]').forEach(btn =>
  btn.addEventListener('click', () => setDelay(btn.dataset.delay)));
get('reset').addEventListener('click', () => {
  get('rule').value = 'edd';
  setDelay(60);
});
get('download').addEventListener('click', () => {
  const delay = get('delay').valueAsNumber;
  const csv = exportPlan(plan(delay, 'fcfs'), plan(delay, get('rule').value));
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  link.href = url;
  link.download = 'print-shop-' + delay + 'min-' + get('rule').value + '.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
});

update();
get('work-fallback').hidden = true;
for (const el of document.querySelectorAll('[data-tools], #reset, #chart, #chart-hint, .work-actions')) {
  el.hidden = false;
}
