// Small, local OOXML writer for a fixed report. No templates, links or macros.
// Only this module can construct formulas. Visitor strings always use inlineStr.
const bytes = new TextEncoder();
const table = Uint32Array.from({length:256}, (_, n) => {
  for (let k = 0; k < 8; k++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n >>> 0;
});

function zip(files) {
  // Store (no compression) keeps this bounded export portable without a dependency.
  const parts = [], directory = [];
  let offset = 0, size = 0;
  for (const [path, source] of Object.entries(files)) {
    const name = bytes.encode(path), data = bytes.encode(source);
    let crc = -1;
    for (const b of data) crc = (crc >>> 8) ^ table[(crc ^ b) & 255];
    const head = new Uint8Array(30), h = new DataView(head.buffer);
    h.setUint32(0,0x04034b50,true);
    h.setUint16(4,20,true);
    h.setUint16(12,33,true); // DOS date 1980-01-01
    h.setUint32(14,~crc,true);
    h.setUint32(18,data.length,true);
    h.setUint32(22,data.length,true);
    h.setUint16(26,name.length,true);
    const entry = new Uint8Array(46), e = new DataView(entry.buffer);
    e.setUint32(0,0x02014b50,true);
    e.setUint16(4,20,true);
    entry.set(head.subarray(4),6);
    e.setUint32(42,offset,true);
    parts.push(head,name,data);
    directory.push(entry,name);
    offset += 30 + name.length + data.length;
    size += 46 + name.length;
  }
  const end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);
  v.setUint16(8,directory.length/2,true);
  v.setUint16(10,directory.length/2,true);
  v.setUint32(12,size,true);
  v.setUint32(16,offset,true);
  const result = new Uint8Array(offset + size + 22);
  let start = 0;
  for (const p of [...parts,...directory,end]) { result.set(p,start); start += p.length; }
  return result;
}

const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const safe = value => String(value).replace(/_x([\da-f]{4})_/gi,'_x005F_x$1_')
  .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const fonts = ['17243A','FFFFFF','075343','833809'];
const fills = ['201735','E8F7F1','FFF0DD','F1ECFF'];
// Normal, header, hours, accepted hours, held hours, subhead, total hours.
const formats = [[0,0,0],[1,2,0],[0,0,2],[2,3,2],[3,4,2],[0,5,0],[0,5,2]];
const styles = xml + '<styleSheet xmlns="' + ns + '"><fonts count="4">' +
  fonts.map((c,i)=>'<font>'+(i?'<b/>':'')+'<sz val="11"/><color rgb="FF'+c+'"/><name val="Calibri"/></font>').join('') +
  '</fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  fills.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('') +
  '</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">' +
  formats.map(([f,b,n])=>'<xf xfId="0" fontId="'+f+'" fillId="'+b+'" borderId="0" numFmtId="'+n+
    '" applyFill="1" applyFont="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>').join('') +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function worksheet(widths, rows, filter = true) {
  const col = n => String.fromCharCode(65+n);
  let body = '';
  rows.forEach((row,i)=>{
    const content = row.map((value,k)=>{
      if (value == null) return '';
      const {v,s,f} = typeof value === 'object' ? value : {v:value,s:i === 0 ? 1 : 0};
      const ref = '<c r="'+col(k)+(i+1)+'" s="'+s+'"';
      if (typeof v === 'number') return ref+'>'+(f ? '<f>'+f+'</f>' : '')+'<v>'+v+'</v></c>';
      return ref+' t="inlineStr"><is><t xml:space="preserve">'+safe(v)+'</t></is></c>';
    }).join('');
    body += '<row r="'+(i+1)+'" ht="'+(i===0 ? 32 : filter ? 46 : 40)+'" customHeight="1">'+content+'</row>';
  });
  return xml+'<worksheet xmlns="'+ns+'"><sheetViews><sheetView workbookViewId="0" showGridLines="0">'+
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+
    widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+
    '</cols><sheetData>'+body+'</sheetData>'+(filter && rows.length>1 ?
      '<autoFilter ref="A1:'+col(widths.length-1)+rows.length+'"/>' : '')+'</worksheet>';
}

function sheets(data, sample) {
  const last = data.rows.length + 1;
  const sum = (state,style) => ({s:style,v:data.sums[state]/100,
    f:'ROUND(SUMIF(Dockets!B2:B'+last+',"'+state+'",Dockets!I2:I'+last+'),2)'});
  const summary = [
    [sample ? 'Fictional week' : 'Docket check', 'Result', 'What to check'],
    ['Job',data.job,'Week starting ' + data.week + ' (Monday). One entry per docket, not person-hours.'],
    ['Included hours',sum('Included',3),data.counts.Included+' entries. Check all review decisions before using the figures.'],
    ['Held hours',sum('Held',4),data.counts.Held+' entries outside the included total. See reasons on Dockets.'],
    ['Duplicate hours',sum('Duplicate',4),data.counts.Duplicate+' repeats excluded. Compare the CSV line references.'],
    ['Known hours',{v:data.total/100,s:6,f:'ROUND(SUM(Dockets!I2:I'+last+'),2)'},'Every valid hours value, including repeats and held entries.'],
    ['Difference',{v:0,s:2,f:'ROUND(B6-SUM(B3:B5),2)'},'Should be 0.00. Recheck the source if the totals disagree.'],
    ['Unknown hours (rows)',data.unknown,'Blank or invalid hours stay out of all sums. See Raw hours.'],
    ['Roster gaps',data.comparing ? data.gaps.length : 'Off',data.comparing ? 'Check missing crew or plant records with site staff. No hours were estimated.' : 'No comparison. Missing entries cannot be inferred.'],
    ['Review status',data.flags.length ? 'See flags' : 'No flags','This is a review copy. Approval for payment is a separate decision.'],
    [{v:'Cost code',s:1},{v:'Included h',s:1},{v:'Snapshot at export',s:1}],
    ...data.codes.map(c=>[c.name,{s:2,v:c.units/100},'Included dockets only. Correct the CSV and recheck to update the report.'])
  ];
  const dockets = [['CSV line','Decision','Docket','Date','Job','Cost code','Crew or plant','Raw hours','Known hours','Reason','Source notes']];
  for (const r of data.rows) dockets.push([r.line,r.state,...r.cells.slice(0,6),
    r.units == null ? null : {s:r.state === 'Included'?3:4,v:r.units/100},r.reason,r.cells[6]]);
  const roster = [['CSV line','Check','Expected date','Job','Crew or plant','Docket lines','Reason','Source notes']];
  for (const r of data.roster) roster.push([r.line,r.state,r.cells[1],r.cells[2],r.cells[4],
    data.comparing ? r.peers.map(p=>p.line).join(', ') : '',r.reason,r.cells[6]]);
  if (!data.roster.length) roster.push([null,'Off',null,null,null,null,'No expected list supplied.']);
  return [worksheet([30,22,76],summary,false),
    worksheet([12,16,20,16,16,27,30,14,16,50,54],dockets),worksheet([12,16,19,16,30,20,46,46],roster)];
}

export function workbook(data, sample = false) {
  const names = ['Summary','Dockets','Roster'];
  const types = 'application/vnd.openxmlformats-officedocument.';
  function relationships(entries) {
    return xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      entries.map(([type,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
  }
  const parts = [['workbook.xml','sheet.main'],['styles.xml','styles'],
    ...names.map((_,i)=>['worksheets/sheet'+(i+1)+'.xml','worksheet'])];
  const files = {
    '[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'+
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'+
      '<Default Extension="xml" ContentType="application/xml"/>'+
      parts.map(([p,t])=>'<Override PartName="/xl/'+p+'" ContentType="'+types+'spreadsheetml.'+t+'+xml"/>').join('')+'</Types>',
    '_rels/.rels':relationships([['officeDocument','xl/workbook.xml']]),
    'xl/workbook.xml':xml+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets>'+
      names.map((s,i)=>'<sheet name="'+s+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+
      '</sheets><calcPr fullCalcOnLoad="1"/></workbook>',
    'xl/_rels/workbook.xml.rels':relationships([...parts.slice(2).map(([p])=>['worksheet',p]),['styles','styles.xml']]),
    'xl/styles.xml':styles
  };
  sheets(data,sample).forEach((sheet,i)=>{files['xl/worksheets/sheet'+(i+1)+'.xml']=sheet;});
  return zip(files);
}
