import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fields,parseCSV,loadWeek,checkWeek,hours,maxBytes} from '../web/checker.js';
import {workbook} from '../web/xlsx.js';
const read = path=>readFileSync(new URL(path,import.meta.url),'utf8');
const sample = read('../web/JW-204.csv');
const fixture = read('fixtures/conflict.csv');
const header = fields.join(',');
const record = ['N1','2026-12-07','JW-204','CC-01','Crew A','8.5',''];
const row = (...parts) => [header,...parts].join('\n');
const check = (...parts)=>checkWeek(loadWeek(row(...parts)));
const line = (overrides={})=>Object.assign([...record],overrides).join(',');
const expected = (date='2026-12-07',crew='Crew A')=>'@expected,'+date+',JW-204,,'+crew+',,';

test('JW-204 reconciles hours, cost codes, line references and exact EX-14 dates',()=>{
  const d = checkWeek(loadWeek(sample));
  assert.equal(d.total,5200);
  assert.deepEqual(d.sums,{Included:3500,Held:800,Duplicate:900});
  assert.deepEqual(d.counts,{Included:4,Held:1,Duplicate:1});
  assert.deepEqual(d.flags.map(r=>r.line),[4,6,10,11]);
  assert.equal(d.flags[0].peers[0].line,3);
  assert.deepEqual(d.gaps.map(r=>r.date),['2026-12-09','2026-12-10']);
  assert.deepEqual(d.codes.map(c=>c.units),[1750,1750]);
});
test('without an expected list, job number or date holes imply nothing',()=>{
  const without = checkWeek(loadWeek(sample.split('@expected')[0]));
  assert.equal(without.comparing,false);
  assert.equal(without.gaps.length,0);
  assert.equal(without.flags.length,2);
  assert.equal(checkWeek(loadWeek(sample),false).flags.length,2);
});
test('matching a roster requires job, date and exact normalised resource',()=>{
  const d = check(line(),expected('2026-12-07',' crew  a '),expected('2026-12-07','Crew AA'));
  assert.deepEqual(d.roster.map(r=>r.state),['Found','Missing']);
  assert.equal(d.sums.Included,850);
  assert.equal(check(line({3:''}),expected()).roster[0].state,'Review');
});
test('invalid and repeated roster items fail the batch instead of inventing gaps',()=>{
  assert.throws(()=>check(line(),expected('2026-02-31')),/Roster line/);
  assert.throws(()=>check(line(),expected(),expected()),/Repeated roster/);
  assert.throws(()=>check(line(),expected().replace(',,Crew',',code,Crew')),/Roster/);
  assert.throws(()=>check(expected()),/at least one docket/);
});
test('equivalent IDs trim, collapse whitespace and fold case, notes may differ',()=>{
  const d=check(line(),line({0:' n1 ',4:'CREW  A',5:'8.50',6:'re-sent'}),line());
  assert.equal(d.counts.Included,1);
  assert.equal(d.sums.Duplicate,1700);
  assert.equal(d.rows[2].peers[0].line,2);
  assert.equal(check(line(),line({0:'N2'})).sums.Included,1700);
});
test('any conflicting version holds the entire group, including earlier repeats',()=>{
  for (const change of [{5:'7.5'},{3:'CC-02'},{4:'Crew B'},{1:'2026-12-10'},{5:''},{3:''}]) {
    const d = check(line(),line(),line(change));
    assert.deepEqual(d.counts,{Included:0,Held:3,Duplicate:0});
  }
});
test('select one complete version, change or undo the choice without mutating inputs',()=>{
  const original=loadWeek(fixture);
  const choice = n => checkWeek(original,true,new Map([['J-1',n]]));
  assert.equal(checkWeek(original).sums.Included,325);
  assert.equal(choice(3).sums.Included,1025);
  assert.equal(choice(3).sums.Held,500);
  assert.equal(choice(2).sums.Included,825);
  assert.equal(choice(999).sums.Included,325);
  assert.equal(checkWeek(original).sums.Included,325);
  assert.equal(choice(3).unknown,1);
  const missing=loadWeek(row(line(),line({3:''})));
  assert.equal(checkWeek(missing,true,new Map([['N1',3]])).sums.Included,0);
});
test('every mandatory field holds the row if empty, notes are optional',()=>{
  for (let n=0;n<6;n++) {
    const d=check(line({[n]:' '}));
    assert.equal(d.counts.Held,1);
    assert.match(d.flags[0].reason,/Missing/);
    assert.equal(d.sums.Held,n===5?0:850);
  }
  assert.equal(check(line()).counts.Included,1);
  assert.equal(check(line({0:''}),line({0:''})).counts.Held,2);
});
test('invalid hours stay unknown and never inflate known hours',()=>{
  for (const h of ['0','0.00','-2','24.01','4.125','1e1','Infinity','NaN','8 h','=2+2','']) {
    const d=check(line({5:h}));
    assert.equal(d.total,0);
    assert.equal(d.unknown,1);
    assert.equal(d.counts.Held,1);
  }
  assert.equal(check(line({5:'24.00'})).total,2400);
});
test('decimal hours are integer hundredths with exact control totals',()=>{
  const d=check(...['0.01','0.2','0.1','7.25'].map((h,i)=>line({0:'A'+i,5:h})));
  assert.equal(d.total,756);
  assert.equal(hours(d.total),'7.56');
  assert.equal(d.total,d.sums.Included+d.sums.Held+d.sums.Duplicate);
});
test('valid dates, year boundaries and single job/week scope',()=>{
  assert.match(check(line({1:'2026-02-29'})).rows[0].reason,/Invalid date/);
  assert.equal(check(line({1:'2024-02-29'})).counts.Included,1);
  assert.equal(check(line({1:'2027-01-01'})).week,'2026-12-28');
  assert.throws(()=>check(line(),line({1:'2026-12-14'})),/Monday/);
  assert.throws(()=>check(line(),line({2:'JW-205'})),/multiple jobs/);
});
test('BOM, quoted commas, escaped quotes, CRLF, embedded and blank lines preserve source line',()=>{
  const d=loadWeek('\uFEFF'+header+'\r\n'+line({6:'"cut, ""fill""\r\nload"'})+'\r\n\r\n'+line());
  assert.equal(d.records[0].cells[6],'cut, "fill"\nload');
  assert.equal(d.records[1].line,5);
});
test('malformed, empty and oversized inputs are rejected',()=>{
  for (const value of ['',header,row('only,two'),row(line()+','),row(line({6:'"missing'})), row(line({6:'no"'})),
    row(line({6:'"text"x'})),row(line({6:'\0'})),row(line({6:'a'.repeat(2001)})), 'a'.repeat(maxBytes+1),
    row(...Array(2001).fill(line()))]) assert.throws(()=>parseCSV(value));
});
test('data that looks like a formula is encoded as inert text in OOXML',()=>{
  const x = workbook(check(line({0:'=1+1',6:'<test>& _x0041_'})));
  assert.equal(x[0],80);
  const xml = new TextDecoder().decode(x);
  assert.ok(xml.includes('<t xml:space="preserve">=1+1</t>'));
  assert.ok(xml.includes('&lt;test&gt;&amp; _x005F_x0041_'));
  assert.doesNotMatch(xml,/<f>=1\+1|externalLink|vbaProject/);
  assert.ok(xml.includes('SUMIF(Dockets!B2:B2,"Included"'));
});
