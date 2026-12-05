// Read-only client-side XLSX import. No formulas are executed; only cached values are read.
export async function readWorkbookRows(buffer){
 const bytes=new Uint8Array(buffer),view=new DataView(buffer);if(bytes.length>5*1024*1024||bytes.length<22)throw Error('Excel 檔案為空或超過 5 MB。');
 const u16=p=>view.getUint16(p,true),u32=p=>view.getUint32(p,true);let e=bytes.length-22;while(e>=Math.max(0,bytes.length-65557)&&u32(e)!==0x06054b50)e--;
 if(e<0||u32(e)!==0x06054b50)throw Error('請使用 Excel .xlsx 格式。');
 const files=new Map();let p=u32(e+16);for(let i=0;i<u16(e+10);i++){if(p+46>bytes.length||u32(p)!==0x02014b50)throw Error('Excel 壓縮目錄無效。');const n=u16(p+28),next=p+46+n+u16(p+30)+u16(p+32);if(next>bytes.length)throw Error('Excel 壓縮檔損毀。');files.set(new TextDecoder().decode(bytes.subarray(p+46,p+46+n)),{at:u32(p+42),size:u32(p+20),length:u32(p+24),method:u16(p+10)});p=next;}
 async function xml(name,optional=false){const f=files.get(name);if(!f){if(optional)return null;throw Error('Excel 缺少必要資料。');}if(f.length>8*1024*1024||f.at+30>bytes.length||u32(f.at)!==0x04034b50)throw Error('Excel 內容超過限制或損毀。');const at=f.at+30+u16(f.at+26)+u16(f.at+28);if(at+f.size>bytes.length)throw Error('Excel 內容損毀。');let raw;if(f.method===0)raw=bytes.subarray(at,at+f.size);else if(f.method===8){const reader=new Blob([bytes.subarray(at,at+f.size)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();let size=0,parts=[];for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>8*1024*1024){await reader.cancel();throw Error('Excel 解壓內容過大。');}parts.push(r.value);}raw=new Uint8Array(await new Blob(parts).arrayBuffer());}else throw Error('不支援此壓縮格式。');const body=new TextDecoder().decode(raw);if(/<!DOCTYPE|<!ENTITY/i.test(body))throw Error('不支援含外部實體的 Excel。');const doc=new DOMParser().parseFromString(body,'application/xml');if(doc.querySelector('parsererror'))throw Error('Excel XML 格式無效。');return doc;}
 const nodes=(doc,tag)=>Array.from(doc?.getElementsByTagNameNS('*',tag)||[]);
 const book=await xml('xl/workbook.xml'),rels=await xml('xl/_rels/workbook.xml.rels'),sheet=nodes(book,'sheet')[0];if(!sheet)throw Error('Excel 沒有工作表。');const rid=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');const target=nodes(rels,'Relationship').find(n=>n.getAttribute('Id')===rid)?.getAttribute('Target')||'';const path=target.startsWith('/')?target.slice(1):'xl/'+target;if(!/^xl\/worksheets\/[\w.-]+\.xml$/.test(path))throw Error('不支援此工作表路徑。');
 const shared=nodes(await xml('xl/sharedStrings.xml',true),'si').map(n=>nodes(n,'t').map(t=>t.textContent).join(''));
 const doc=await xml(path),rows=[];for(const row of nodes(doc,'row')){const out=[];for(const c of nodes(row,'c')){const ref=c.getAttribute('r')||'',a=ref.match(/^([A-Z]+)\d+$/);if(!a)continue;let col=0;for(const ch of a[1])col=col*26+ch.charCodeAt(0)-64;if(col>100)continue;const v=nodes(c,'v')[0]?.textContent||'',type=c.getAttribute('t');let value=type==='s'?shared[Number(v)]||'':type==='inlineStr'?nodes(c,'t').map(t=>t.textContent).join(''):type==='b'?(v==='1'?'是':'否'):v;out[col-1]=String(value).trim();}if(out.some(Boolean)){rows.push(Array.from({length:out.length},(_,i)=>out[i]||''));if(rows.length>1201)throw Error('單一工作表最多 1,200 筆及標題。');}}
 if(!rows.length)throw Error('Excel 第一張工作表沒有資料。');const width=rows[0].length;return rows.map(row=>Array.from({length:Math.max(row.length,width)},(_,i)=>row[i]||''));
}
export function rowsToTsv(rows){return rows.map(row=>row.map(value=>{const s=String(value??'');if(/[\r\n]/.test(s))throw Error('匯入資料欄內不可有換行。');return '"'+s.replaceAll('"','""')+'"';}).join('\t')).join('\n');}

// 澎湖校務系統的 .xls 是以 UTF-8 HTML 為內容的 multipart/related MHTML。
// Parse text only. Never insert the uploaded HTML into the DOM or load external resources.
export function schoolTimetableRows(source){
 let html=String(source);
 if(/Content-Transfer-Encoding:\s*quoted-printable/i.test(html.slice(0,5000))){
  const encoded=html.replace(/=\r?\n/g,'');
  const bytes=Uint8Array.from([...encoded.matchAll(/=([0-9a-f]{2})|([\s\S])/gi)],m=>m[1]?parseInt(m[1],16):m[2].charCodeAt(0));
  html=new TextDecoder('utf-8').decode(bytes);
 }
 const decode=s=>s.replace(/&(#x[\da-f]+|#\d+|nbsp|amp|lt|gt|quot|apos);/gi,(m,k)=>{
  if(k[0]==='#'){const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1));return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';}
  return {nbsp:' ',amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[k.toLowerCase()]??m;
 });
 if(!/<table\b/i.test(html))throw Error('此 .xls 不是校務系統匯出的 HTML 總課表。');
 return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)].map(r=>[...r[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)].map(c=>decode(c[1].replace(/<br\b[^>]*>/gi,'\n').replace(/<[^>]*>/g,'')).trim()));
}
export function parseTimetableRows(rows){
 const start=rows.findIndex(r=>String(r[0]||'').trim()==='教師'&&r.slice(2).some(v=>/星期一/.test(v)));
 if(start<0)throw Error('找不到「教師、節次、星期一」表頭，請使用全校教師總課表。');
 const width=rows[start].length-2,dayMap=rows[start].slice(2).map(x=>'一二三四五六日'.indexOf(String(x).trim().at(-1))+1);
 if(dayMap.some(d=>!d)||new Set(dayMap).size!==width)throw Error('星期欄位重複或無法辨識。');
 let teacher='',position='';const lessons=[],homerooms=new Map(),people=new Map();
 for(const line of rows.slice(start+1)){
  const cells=[...line];
  if(cells.length===width+2){
   const raw=String(cells.shift()||'');const person=(raw.includes('\n')?raw.split('\n'):raw.split(/\s+(?=\d{3}導師|科任教師|.{1,5}主任|.{1,5}組長)/)).map(x=>x.trim()).filter(Boolean);
   if(person[0]){[teacher,position='']=person;people.set(teacher,position);}
  }
  const slot=String(cells.shift()||'').normalize('NFKC').replace(/[\s第節]/g,''),period=/^\d+$/.test(slot)?Number(slot):'零一二三四五六七'.indexOf(slot);
  if(!teacher||period<1||period>7||cells.length!==width){if(cells.some(Boolean))throw Error('無法辨識課表節次或欄位。');continue;}
  for(const [i,cell] of cells.entries()){
   if(!String(cell||'').trim())continue;
   const match=String(cell).trim().match(/^(\S+?班)\s+(.+)$/s)||String(cell).trim().match(/^(\S+?班)\s*(.+)$/s);
   if(!match)throw Error('課表格無法拆出班級與科目，請核對來源。');
   lessons.push({teacher,className:match[1],title:match[2].trim(),weekday:dayMap[i],period});
   const grade=position.match(/^([1-6])\d{2}導師/);if(grade&&match[1].startsWith('一二三四五六'[Number(grade[1])-1]+'年'))homerooms.set(teacher,match[1]);
  }
 }
 if(!lessons.length)throw Error('來源沒有可匯入的授課資料。');
 return {lessons,homerooms,people};
}
