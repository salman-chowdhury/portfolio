// A fixed-route, single-shift demonstrator. All five orders are ready at 08:00.
// Every time is an integer number of minutes after opening. IDs encode booking order.
export const machines = ['Print', 'Trim', 'Pack'];
export const jobs = [
  { id: 'A', name: 'Banners', due: 285, priority: 1, minutes: [65, 20, 10] },
  { id: 'B', name: 'Menus',   due: 150, priority: 4, minutes: [25, 10, 10] },
  { id: 'C', name: 'Posters', due: 240, priority: 2, minutes: [45, 20, 15] },
  { id: 'D', name: 'Flyers',  due: 200, priority: 5, minutes: [15, 20,  5] },
  { id: 'E', name: 'Labels',  due: 230, priority: 3, minutes: [20, 10, 15] },
];
export const policies = {
  edd: 'Earliest pickup',
  spt: 'Shortest step',
  priority: 'Highest priority',
  fcfs: 'Booking order',
};

const two = n => String(n).padStart(2, '0');
export const clock = time => two(8 + Math.floor(time / 60)) + ':' + two(time % 60);

function rank(item, rule) {
  const { job, duration } = item;
  const key = [job.due, duration, job.id];
  if (rule === 'spt') return [duration, job.due, job.id];
  if (rule === 'priority') return [-job.priority, ...key];
  if (rule === 'fcfs') return [job.id];
  return key;
}

function compare(a, b, rule) {
  if (a.start !== b.start) return a.start - b.start;
  const one = rank(a, rule), two = rank(b, rule);
  const i = one.findIndex((value, index) => value !== two[index]);
  return i < 0 ? 0 : one[i] < two[i] ? -1 : 1;
}

export function plan(delay, rule) {
  if (!Number.isInteger(delay) || delay < 0 || delay > 90) throw new RangeError('Use 0 to 90 whole minutes.');
  if (!Object.hasOwn(policies, rule)) throw new RangeError('Unknown queue rule.');
  const available = [delay, 0, 0];
  const orders = jobs.map(job => ({ job, steps: [], ready: 0 }));
  // Only the next step of each unfinished order can compete for a machine.
  for (let i = 0; i < jobs.length * machines.length; i++) {
    const waiting = orders.filter(row => row.steps.length < machines.length).map(row => {
      const station = row.steps.length;
      return { row, job: row.job, station, start: Math.max(row.ready, available[station]),
        duration: row.job.minutes[station] };
    });
    const { row, station, start, duration } = waiting.sort((a, b) => compare(a, b, rule))[0];
    const end = start + duration;
    row.steps.push({ station, start, end });
    available[station] = end;
    row.ready = end;
  }
  const late = orders.filter(row => row.ready > row.job.due);
  const lateMinutes = late.reduce((total, row) => total + row.ready - row.job.due, 0);
  return { delay, rule, orders, late, lateMinutes, onTime: jobs.length - late.length,
    queue: [...orders].sort((a, b) => a.steps[0].start - b.steps[0].start) };
}

// Only enumerated data and validated integers are exported, never visitor text.
export function exportPlan(current, proposed) {
  if (current.delay !== proposed.delay) throw new Error('Compare plans with the same delay.');
  const rows = [['sample', 'printer_delay_min', 'plan', 'rule', 'id', 'order', 'priority',
    'pickup', 'station', 'start', 'finish', 'ready', 'late_min']];
  for (const [label, result] of [['Original', current], ['Comparison', proposed]]) {
    for (const { job, ready, steps } of result.queue) {
      for (const step of steps) {
        rows.push(['Fictional', result.delay, label, result.rule, job.id, job.name, job.priority,
          clock(job.due), machines[step.station], clock(step.start), clock(step.end), clock(ready),
          Math.max(0, ready - job.due)]);
      }
    }
  }
  return rows.map(fields => fields.join(',')).join('\r\n') + '\r\n';
}
