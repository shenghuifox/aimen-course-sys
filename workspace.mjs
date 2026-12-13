import {courseCall,isDemo,hasPasswordSetup,invalidPasswordCallback} from "./client.mjs?v=2.7.0";
import {readWorkbookRows,schoolTimetableRows,parseTimetableRows} from './tabular.mjs?v=2.2.0';
// Receipt templates are large and are not needed for everyday teacher work.
const voucherModule=()=>import('./voucher.mjs?v=2.9.1');
const $ = id => document.getElementById(id);
const requestedView=new URLSearchParams(location.search).get('view');
const view=['class','teacher'].includes(requestedView)?requestedView:'app';
const appUrl=location.origin+location.pathname;
if(isDemo)document.body.prepend(Object.assign(document.createElement('div'),{className:'demo-note',textContent:'本機假資料預覽｜請勿輸入真實人員資料；資料重新啟動即重設。'}));
const app = view === 'app';
if (!app) document.body.classList.add('embedded');
const S = {term:'',tab:view === 'teacher'?'teacher':'class',date:'',target:{},edit:null,prepared:null,
  pay:null,draft:'',picked:[],payStart:'',payEnd:'',payScope:'all',query:0,loading:false,recordId:'',recordReturn:'leaves'};
const shortLabels={home:'首頁',class:'班級',teacher:'教師',newleave:'差勤',leaves:'交接',available:'空堂',manual:'手冊',plans:'計畫',pay:'核銷',receipts:'憑證',import:'匯入',admin:'設定'};
const labels = {regular:'一般課程',pending:'待安排',cover:'代課／級務代理',move:'調課'};
const weekdays=['星期一','星期二','星期三','星期四','星期五','星期六','星期日'];
const dayModeLabel=mode=>mode==='NORMAL'?'恢復正常課表':mode==='OFF'?'停課':weekdays[Number(mode)-1]?'補'+weekdays[Number(mode)-1]+'的課':'未設定';
const roles = {teacher:'教師',academic:'教務',director:'教導',hr:'人事',principal:'校長',cashier:'出納',substitute:'代課'};
const denied = '請重新登入或確認操作權限。';
const missing=v=>v==null||(typeof v==='string'&&/^(null|undefined)$/i.test(v.trim()));
const isManual=i=>!!(i?.manualAgent||i?.manualDuty);
const display=v=>missing(v)?'':v;
const childrenOf=children=>children.flat(Infinity).filter(v=>!missing(v)&&v!==false);
const replace=(node,...children)=>node.replaceChildren(...childrenOf(children));
function el(tag,props={},...children){
  const node=document.createElement(tag);
  for(const [key,value] of Object.entries(props)){
    if(missing(value))continue;
    if(key==='class') node.className=value;
    else if(key.startsWith('on')) node.addEventListener(key.slice(2),value);
    else if(value!==undefined && key in node) node[key]=value;
    else if(value!==undefined) node.setAttribute(key,value);
  }
  node.append(...childrenOf(children));
  return node;
}
const btn=(text,fn,primary=false)=>el('button',{type:'button',class:primary?'primary':'',onclick:fn},text);
const iconPaths={home:'M3 10l9-7 9 7v11h-6v-7H9v7H3z',calendar:'M5 3v4m14-4v4M3 9h18M5 5h14a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a2 2 0 0 1 2-2z',people:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm9-7a4 4 0 0 1 0 7m4 10v-2a4 4 0 0 0-3-4',change:'M3 7h18m-5-5 5 5-5 5M21 17H3m5-5-5 5 5 5',search:'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zm6-2 5 5',wallet:'M3 5h17a1 1 0 0 1 1 1v14H3zM21 10h-7a3 3 0 0 0 0 6h7m-6-3h.1',file:'M6 3h8l5 5v13H6zM14 3v6h5M9 13h7m-7 4h7',upload:'M12 16V3m-5 5 5-5 5 5M3 16v5h18v-5',settings:'M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4',book:'M3 5h7l2 3 2-3h7v15h-7l-2 2-2-2H3zM12 8v14'};
function lineIcon(name){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');for(const [k,v] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.6','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v);path.setAttribute('d',iconPaths[name]||iconPaths.file);svg.append(path);return svg;}
function tabButton(label,icon,tone,fn){
  const button=btn(label,fn);
  button.prepend(el('span',{class:'tab-glyph','aria-hidden':'true'},lineIcon(icon)));
  button.dataset.tone=tone;
  return button;
}
const input=(type,value='',props={})=>el('input',{type,value:display(value),...props});
const area=(value='',props={})=>el('textarea',{value:display(value),...props});
const field=(label,node)=>el('label',{},label,node);
const check=(label,checked=false)=>{const box=input('checkbox','',{checked});return [box,el('label',{class:'inline'},box,label)];};
const msg=(text='',error=false)=>{
  $('status').className=error?'error':'';$('status').textContent=text;
  const dialog=$('dialog'),old=dialog.querySelector('.dialog-feedback');
  if(old)old.remove();
  if(dialog.open&&text)dialog.prepend(el('p',{class:'dialog-feedback handoff '+(error?'cover':'regular'),role:error?'alert':'status'},text));
};
async function courseExport(data,title){
  // Open synchronously from the tap so Safari/Chrome do not block the popup.
  const win=window.open('','_blank');
  if(!win){msg('請允許開啟憑證預覽視窗。',true);return;}
  win.opener=null;win.document.title=title;win.document.body.textContent='載入課務明細預覽中…';
  try{const v=await voucherModule();if(!win.closed)v.openFormPreview(v.courseDetailForms(data,{demo:isDemo}),title,win);}
  catch(error){win.close();msg(error.message||'無法開啟課務明細預覽。',true);}
}
const box=(...nodes)=>el('section',{class:'card'},...nodes);
const bar=(...nodes)=>el('div',{class:'bar'},...nodes);
const opt=(value,label)=>el('option',{value:display(value)},display(label));
const pick=(options,value='',placeholder)=>{
  const select=el('select',{},missing(placeholder)?null:opt('',placeholder),options.filter(x=>Array.isArray(x)&&!missing(x[0])&&!missing(x[1])).map(x=>opt(x[0],x[1])));
  if([...select.options].some(o=>o.value===value))select.value=value;
  return select;
};
const empty=text=>el('p',{class:'empty'},text);
const dateShift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const time=t=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
const money=x=>Number(x).toLocaleString('zh-TW');
const term=()=>S.data.semesters.find(x=>x.code===S.term);
function table(headers,rows){
  return el('div',{class:'scroll'},el('table',{},
    el('thead',{},el('tr',{},headers.map(x=>el('th',{},x)))),
    el('tbody',{},rows.map(row=>el('tr',{},row.map(x=>el('td',{},x??'')))))));
}
function adminCard(title,control,...children){
  return el('section',{class:'card setting-card'},bar(el('h3',{},title),control?el('div',{class:'right'},control):null),children);
}
function uploadPanel(label,extensions,hint,load,extra){
  const file=input('file','',{accept:extensions});
  const host=el('div',{class:'stack mt-3'});
  const read=btn('讀取與預覽',()=>work(async()=>{
    host.replaceChildren();
    if(!file.files[0])throw new Error('請先選擇檔案。');
    if(file.files[0].size>5*1024*1024)throw new Error('單一匯入檔上限為 5 MB。');
    await load(file.files[0],host);
  }),true);
  file.onchange=()=>host.replaceChildren();
  return el('div',{class:'import-box rounded-xl p-4'},el('p',{class:'panel-note'},hint),
    bar(field(label,file),read),extra,host);
}
function plainTable(raw){
  const rows=[];
  const sep=raw.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
  let row=[],cell='',quoted=false;
  for(let i=0;i<raw.length;i++){
    const ch=raw[i];
    if(ch==='"'){
      if(quoted&&raw[i+1]==='"'){cell+='"';i++;}
      else if(quoted||!cell)quoted=!quoted;
      else cell+=ch;
    }else if(!quoted&&(ch===sep||ch==='\n'||ch==='\r')){
      row.push(cell.trim());cell='';
      if(ch!==sep){
        if(row.some(Boolean))rows.push(row);
        row=[];
        if(ch==='\r'&&raw[i+1]==='\n')i++;
      }
    }else cell+=ch;
  }
  if(quoted)throw new Error('匯入檔有未成對的引號。');
  if(cell||row.length){row.push(cell.trim());if(row.some(Boolean))rows.push(row);}
  return rows;
}
function decoded(bytes){
  const utf=new TextDecoder('utf-8').decode(bytes);
  return utf.includes('\uFFFD')?new TextDecoder('big5').decode(bytes):utf;
}
async function readTabular(file){const b=await file.arrayBuffer();return /\.xlsx$/i.test(file.name)?readWorkbookRows(b):plainTable(decoded(new Uint8Array(b)));}
function importInput(title,headers,load,extensions='.csv,.tsv,.xlsx'){
  const file=input('file','',{accept:extensions}),paste=area('',{placeholder:'可直接從 Excel／Google 試算表貼上含表頭的資料'}),out=el('div',{class:'stack'});
  function invalidate(){out.replaceChildren();}file.onchange=invalidate;paste.oninput=invalidate;
  return el('div',{class:'import-box rounded-xl p-4'},el('p',{class:'panel-note'},'可下載範本、上傳檔案或貼上資料。識別碼請使用文字格式，保留前導零。'),bar(field('上傳檔案',file),btn('下載 CSV 範本',()=>downloadCsv(title+'-範本.csv',[headers]))),field('貼上資料（含標題）',paste),bar(btn('讀取與預覽',()=>work(async()=>{out.replaceChildren();if(file.files[0]&&paste.value.trim())throw Error('請擇一使用上傳檔案或貼上資料。');if(file.files[0]?.size>5*1024*1024)throw Error('單一匯入檔最大 5 MB。');const rows=file.files[0]?await readTabular(file.files[0]):plainTable(paste.value);await load(rows,out,file.files[0]);}),true)),out);
}
const wordNumber=x=>{
  const s=String(x||'').normalize('NFKC').replace(/[\s第級節]/g,'');
  if(/^\d+$/.test(s))return Number(s);
  const digits='零一二三四五六七八九';
  if(s==='十')return 10;
  const [a,b]=s.split('十');
  if(s.includes('十'))return (a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0);
  return s.length===1?digits.indexOf(s):NaN;
};
function salaryRows(rows){
  const heading=rows.findIndex(row=>row.some(v=>/^(薪點|俸點)$/.test(v.replace(/\s/g,''))));
  const headers=heading<0?[]:rows[heading].map(x=>x.replace(/\s/g,''));
  const column=re=>headers.findIndex(x=>re.test(x));
  const point=column(/^(薪點|俸點)$/);
  const grade=column(/^薪級$/);
  const base=column(/^(本俸|本薪)(薪額|金額|（元）|\(元\))?$/);
  const research=column(/^學術研究費(（元）|\(元\))?$/);
  const amount=v=>String(v??'').replace(/[,，\s元]/g,'');
  const values=(heading<0?rows:rows.slice(heading+1)).map(row=>({
    point:String(row[point<0?1:point]||'').trim(),grade:wordNumber(grade<0&&heading>=0?'':row[grade<0?0:grade]),
    base:base<0?'':amount(row[base]),research:research<0?'':amount(row[research])
  })).filter(x=>x.point);
  if(!values.length||values.some(x=>!/^[1-9]\d{1,3}$/.test(x.point)||
    [x.base,x.research].some(v=>v&&!/^\d{1,9}$/.test(v))))throw new Error('無法讀取薪級表。請確認包含「薪點」欄及有效的整數資料。');
  return uniqueSalaries(values);
}
function uniqueSalaries(rows){
  const seen=new Set();
  return rows.map(x=>{
    if(seen.has(x.point))throw new Error('薪點 '+x.point+' 重複，請先檢查來源。');
    seen.add(x.point);
    return {...x,grade:x.grade>0?String(x.grade):'',base:x.base||'',research:x.research||''};
  });
}
function binaryWord(buffer){
  const file=new DataView(buffer), data=new Uint8Array(buffer);
  if(data.length<512||file.getUint32(0,true)!==0xE011CFD0||file.getUint32(4,true)!==0xE11AB1A1)
    throw new Error('這個 .doc 檔無法辨識。請以 Word 開啟後另存成 .docx 再上傳。');
  const u16=(v,p)=>v.getUint16(p,true),u32=(v,p)=>v.getUint32(p,true);
  const sectorSize=2**u16(file,30),miniSize=2**u16(file,32),limit=0xfffffffa;
  if(![512,4096].includes(sectorSize)||miniSize!==64)throw new Error('無法辨識 Word 檔案結構。');
  const sector=id=>{
    const start=(id+1)*sectorSize;
    if(start+sectorSize>data.length)throw new Error('Word 檔案內容不完整。');
    return data.subarray(start,start+sectorSize);
  };
  const view=bytes=>new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const numbers=bytes=>Array.from({length:bytes.length/4},(_,i)=>u32(view(bytes),i*4));
  const difat=Array.from({length:109},(_,i)=>u32(file,76+i*4));
  let more=u32(file,68);
  for(let i=0;i<u32(file,72)&&more<limit&&i<32;i++){
    const list=numbers(sector(more));more=list.pop();difat.push(...list);
  }
  const fat=difat.filter(i=>i<limit).slice(0,u32(file,44)).flatMap(i=>numbers(sector(i)));
  function chain(start,unit,next,read,size=data.length){
    if(size>data.length)throw new Error('Word 資料流超出檔案長度。');
    const parts=[];
    const visited=new Set();
    for(let i=start;i<limit&&parts.length*unit<size;i=next[i]){
      if(!Number.isInteger(i)||i>=next.length||visited.has(i))throw new Error('Word 檔案結構有誤。');
      visited.add(i);
      parts.push(read(i));
    }
    const bytes=new Uint8Array(Math.min(size,parts.reduce((n,b)=>n+b.length,0)));
    let offset=0;
    for(const b of parts){bytes.set(b.subarray(0,bytes.length-offset),offset);offset+=Math.min(b.length,bytes.length-offset);}
    return bytes;
  }
  const directory=chain(u32(file,48),sectorSize,fat,sector);
  const dir=view(directory), streams=new Map();
  for(let p=0;p+128<=directory.length;p+=128){
    const len=u16(dir,p+64);
    if(len<2||len>64)continue;
    const name=new TextDecoder('utf-16le').decode(directory.subarray(p,p+len-2));
    streams.set(name,{start:u32(dir,p+116),size:u32(dir,p+120)});
  }
  const root=streams.get('Root Entry');
  const stream=name=>{
    const x=streams.get(name);
    if(!x)throw new Error('Word 資料流缺失，請另存成 .docx。');
    if(x.size>=u32(file,56))return chain(x.start,sectorSize,fat,sector,x.size);
    const mini=chain(root.start,sectorSize,fat,sector,root.size);
    const miniFat=numbers(chain(u32(file,60),sectorSize,fat,sector,u32(file,64)*sectorSize));
    return chain(x.start,miniSize,miniFat,i=>mini.subarray(i*miniSize,(i+1)*miniSize),x.size);
  };
  const word=stream('WordDocument'), fib=view(word);
  const flags=u16(fib,10);
  if(flags&0x100)throw new Error('無法匯入加密的 Word 檔。');
  const tbl=stream(flags&0x200?'1Table':'0Table');
  let cursor=32;
  cursor+=2+2*u16(fib,cursor);
  cursor+=2+4*u16(fib,cursor);
  const clxBegin=u32(fib,cursor+2+33*8),clxLength=u32(fib,cursor+6+33*8);
  const clx=tbl.subarray(clxBegin,clxBegin+clxLength), cview=view(clx);
  let p=0;
  while(clx[p]===1)p+=3+u16(cview,p+1);
  if(clx[p]!==2)throw new Error('這個 Word 檔沒有可讀取的表格文字，請另存成 .docx。');
  const length=u32(cview,p+1),count=(length-4)/12,cp=p+5;
  if(!Number.isInteger(count)||count<1||cp+length>clx.length)throw new Error('Word 文字索引不完整。');
  let result='';
  for(let i=0;i<count;i++){
    const n=u32(cview,cp+4*i+4)-u32(cview,cp+4*i);
    const fc=u32(cview,cp+4*(count+1)+8*i+2);
    const ascii=!!(fc&0x40000000), start=(fc&0x3fffffff)/(ascii?2:1);
    result+=new TextDecoder(ascii?'windows-1252':'utf-16le').decode(word.subarray(start,start+n*(ascii?1:2)));
  }
  return result;
}
async function zipPart(buffer,name){
  const bytes=new Uint8Array(buffer),v=new DataView(buffer);
  let e=bytes.length-22;
  while(e>=Math.max(0,bytes.length-65557)&&v.getUint32(e,true)!==0x06054b50)e--;
  if(e<0||v.getUint32(e,true)!==0x06054b50)throw new Error('無法讀取文件壓縮格式。');
  let p=v.getUint32(e+16,true);
  for(let i=0;i<v.getUint16(e+10,true);i++){
    if(v.getUint32(p,true)!==0x02014b50)break;
    const len=v.getUint16(p+28,true);
    const path=decoded(bytes.subarray(p+46,p+46+len));
    if(path===name){
      const at=v.getUint32(p+42,true),method=v.getUint16(p+10,true);
      const start=at+30+v.getUint16(at+26,true)+v.getUint16(at+28,true);
      if(v.getUint32(p+24,true)>5000000)throw new Error('文件表格資料超過匯入上限。');
      const chunk=bytes.subarray(start,start+v.getUint32(p+20,true));
      if(method===0)return decoded(chunk);
      if(method!==8)throw new Error('文件採用不支援的壓縮方式。');
      const stream=new Blob([chunk]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return await new Response(stream).text();
    }
    p+=46+len+v.getUint16(p+30,true)+v.getUint16(p+32,true);
  }
  throw new Error('文件沒有可讀取的表格。');
}
function wordPayPoints(raw){
  const text=raw.replace(/\u0007|\t|\r/g,'\n').replace(/ +/g,' ');
  const points=[];
  const regex=/([一二三四五六七八九十\d](?:[ 一二三四五六七八九十\d]*?)\s*級)[\s\u0000-\u001f]*(\d{2,4})(?!\d)/g;
  for(const [,grade,point] of text.matchAll(regex)){
    const n=wordNumber(grade);
    if(n>0&&n<=99)points.push({grade:n,point});
  }
  if(points.length<5||points.some((x,i)=>i>0&&x.grade!==points[i-1].grade+1))
    throw new Error('Word 表格的薪級欄無法完整辨識。請另存為 .docx，或使用「薪級、薪點、本俸、學術研究費」四欄 CSV。');
  return uniqueSalaries(points);
}
const salaryGuide=[
  [680,57220],[650,55690],[625,54160],[600,52630],[575,51100],[550,49560],[525,48030],[500,46500],
  [475,44970],[450,41900],[430,40760],[410,39610],[390,38460],[370,37310],[350,36160],[330,35010],
  [310,33860],[290,32710],[275,31560],[260,30410],[245,29270],[230,28120],[220,27350],[210,26580],
  [200,25820],[190,25050],[180,24290],[170,23520],[160,22750],[150,21990],[140,21220],[130,20460],[120,19690]
];
const research114=point=>point>=475?35780:point>=350?30140:point>=245?26560:23080;
const rosterHead=['個人ID','姓名','手機','角色','校內教師','教師證','進用身分','職務','導師','啟用'];
function downloadCsv(name,rows){
  const csv='\uFEFF'+rows.map(row=>row.map(v=>{let text=String(v??'');if(/^[\s\u0000-\u001f]*[=+@\-=＋－＠＝]/u.test(text))text="'"+text;return '"'+text.replaceAll('"','""')+'"';}).join(',')).join('\r\n')+'\r\n';
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link=el('a',{href:url,download:name});
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function rosterUpload(role){
  const canRoles=['director','principal'].includes(role);
  return el('div',{},el('p',{class:'muted'},'使用校內識別碼，不可使用身分證字號。手機欄留空；校內人員進用身分留空。'+(canRoles?'角色：教師、教務、教導、人事、校長、出納或代課。':'角色：教師或代課。')),importInput('隘門國小-人員名冊匯入',rosterHead,async(values,host)=>{
    const [head,...rows]=values;
    if(!head||head.join('|').replace(/俸點|薪點/,'進用身分')!==rosterHead.join('|'))throw new Error('請保留下載範本的十個欄位及順序。');
    const p=await call('previewPeople',{rows});
    const added=p.rows.filter(x=>!x.update).length;
    host.replaceChildren(el('p',{},'新增 '+added+' 筆，更新 '+(p.rows.length-added)+' 筆。'),
      el('div',{class:'import-preview'},table(['個人 ID','姓名','角色','進用身分','啟用','處理'],
        p.rows.map(x=>[x.id,x.name,x.role,x.grade,x.active,x.update?'更新':'新增']))),
      btn('確認匯入 '+p.rows.length+' 筆',()=>work(async()=>{
        const n=await call('importPeople',{rows,stamp:p.stamp});await init();msg('已儲存 '+n+' 筆人員資料。');
      }),true));
  }));
}
function accountUpload(){const head=['校內識別碼','電子郵件'];return importInput('行政 Email 帳號綁定',head,async(values,host)=>{const [title,...rows]=values;if(title?.join('|')!==head.join('|')||!rows.length||rows.some(x=>x.length!==2))throw Error('請使用兩欄行政帳號綁定範本。');const entries=rows.map(([id,email])=>({id,email}));const result=await call('previewAccounts',{rows:entries});host.replaceChildren(el('p',{},'預覽 '+result.length+' 筆。既有對應不覆寫。'),table(['校內識別碼','電子郵件','狀態'],result.map(x=>[x.id,x.email,x.status])),btn('確認建立／綁定 '+result.length+' 筆',()=>work(async()=>{await call('importAccounts',{rows:entries});await init();msg('行政帳號對應已儲存，請由本人從登入頁首次啟用。');}),true));});}
function schoolAccountPanel(){
  if(isDemo)return el('p',{class:'muted'},'本機假資料模式不建立真實校內帳號；正式系統由教導或校長建立。');
  const output=el('div',{class:'stack'});
  const issue=async(row,username,reset)=>{
    const result=await call('schoolAccountIssue',{id:row.id,username,reset});
    return [row.name,result.username,result.initialPassword];
  };
  async function load(){
    const rows=await call('schoolAccounts'),selected=[];
    const reveal=async(chosen,reset=false)=>{
      const results=[],errors=[];
      for(const {row,username} of chosen){try{results.push(await issue(row,username.value.trim(),reset));}catch(e){errors.push(row.name+'：'+e.message);}}
      try{await load();}catch(e){errors.push('重新載入名冊失敗，請先安全交付已發行密碼。');}
      modal('校內帳號建置結果',el('p',{class:'warning'},'初始密碼只在此顯示，請個別交付本人，勿於群組或公開資料分享。首次登入必須更改。'),results.length?table(['姓名','校內帳號','一次性初始密碼'],results):null,...errors.map(e=>el('p',{class:'error'},e)));
      $('dialog').addEventListener('close',()=>{$('dialog').replaceChildren();results.length=0;},{once:true});
    };
    const body=rows.map(row=>{
      const username=input('text',row.username||(/^[a-z0-9][a-z0-9_-]{1,39}$/i.test(row.id)?row.id.toLowerCase():''),{placeholder:'英數帳號',maxLength:40,disabled:row.status!=='未建立'});
      const [checked,label]=check('選取',false);
      if(row.status==='未建立')selected.push({row,username,checked});
      else checked.disabled=true;
      const command=row.status==='未建立'?btn('建立',()=>work(()=>reveal([{row,username}]))):row.username&&row.status!=='已停權'?btn('重設密碼',()=>modal('確認重設 '+row.name,el('p',{},'舊密碼及舊登入將失效，新初始密碼只會顯示一次。'),btn('確認重設',()=>work(()=>reveal([{row,username}],true)),true))):null;
      return [label,row.name,row.id,username,row.status,command];
    });
    output.replaceChildren(rows.length?el('div',{class:'import-preview'},table(['選擇','姓名','校內識別碼','登入帳號','狀態','操作'],body)):empty('尚未建置啟用中的普通教師／代課教師名冊。'),btn('批次建立所選未建置帳號',()=>work(async()=>{const chosen=selected.filter(x=>x.checked.checked);if(!chosen.length)throw Error('請先勾選需要建立的教師。');if(chosen.some(x=>! /^[a-z0-9][a-z0-9_-]{1,39}$/i.test(x.username.value.trim())))throw Error('請確認每位教師的英數帳號。');if(new Set(chosen.map(x=>x.username.value.trim().toLowerCase())).size!==chosen.length)throw Error('所選帳號重複。');await reveal(chosen);}),true));
  }
  return el('div',{class:'stack'},el('p',{class:'muted'},'一般教師及代課教師不需 Email。先建立人員名冊，再以唯一英數帳號發行隨機初始密碼；教師首次登入強制更改。只有教導或校長可發行及重設。'),btn('載入校內教師帳號',()=>work(load)),output);
}
async function salaryFile(file){
  const buffer=await file.arrayBuffer(), suffix=file.name.split('.').at(-1).toLowerCase();
  if(suffix==='docx'){
    const xml=await zipPart(buffer,'word/document.xml');
    const doc=new DOMParser().parseFromString(xml,'application/xml');
    const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const rows=[...doc.getElementsByTagNameNS(ns,'tr')].map(tr=>Array.from(tr.children).filter(x=>x.localName==='tc')
      .map(tc=>[...tc.getElementsByTagNameNS(ns,'t')].map(t=>t.textContent).join('').trim()));
    return salaryRows(rows);
  }
  const utf=decoded(new Uint8Array(buffer));
  if(suffix!=='doc')return salaryRows(plainTable(utf));
  if(/<table\b/i.test(utf.slice(0,1000)))return salaryRows(htmlRows(utf));
  return wordPayPoints(binaryWord(buffer));
}
function htmlRows(source){
  let html=source;
  if(/Content-Transfer-Encoding:\s*quoted-printable/i.test(source.slice(0,4000))){
    const encoded=html.replace(/=\r?\n/g,'');
    const bytes=Uint8Array.from([...encoded.matchAll(/=([0-9a-f]{2})|([\s\S])/gi)],
      m=>m[1]?parseInt(m[1],16):m[2].charCodeAt(0));
    html=decoded(bytes);
  }
  html=html.slice(html.search(/<(?:!doctype|html|table)\b/i));
  // 只解析表格文字；原檔的 HTML 不會插入頁面。
  const neutral=html.replace(/<(\/?)(?!table\b|thead\b|tbody\b|tr\b|th\b|td\b|span\b|br\b)[a-z][\w:-]*(?:[^>]*?)>/gi,'')
    .replace(/<(\/?)(table|thead|tbody|tr|th|td|span|br)\b[^>]*>/gi,'<$1$2>');
  return [...new DOMParser().parseFromString(neutral,'text/html').querySelectorAll('tr')]
    .map(row=>[...row.cells].map(cell=>[...cell.childNodes].map(n=>n.nodeName==='BR'?'\n':n.textContent.trim()).join(' ').trim()));
}
function timetableRows(rows){
  const start=rows.findIndex(x=>x[0]?.trim()==='教師'&&x.slice(2).some(v=>/星期一/.test(v)));
  if(start<0)throw new Error('找不到「教師、節次、星期一」表頭。請使用校務系統的全校教師總課表。');
  const width=rows[start].length-2;
  const dayMap=rows[start].slice(2).map(x=>'一二三四五六日'.indexOf(x.replace(/\s/g,'').at(-1))+1);
  let teacher='',position='';
  const lessons=[];
  const homerooms=new Map();
  for(const line of rows.slice(start+1)){
    const cells=[...line];
    if(cells.length===width+2){
      const raw=cells.shift();
      const person=(raw.includes('\n')?raw.split('\n'):raw.split(/\s+(?=\d{3}導師|科任教師|.{1,5}主任|.{1,5}組長)/)).map(x=>x.trim()).filter(Boolean);
      if(person[0]){[teacher,position='']=person;}
    }
    const slot=cells.shift(), period=wordNumber(slot);
    if(!teacher||!period||period>7||cells.length!==width){
      if(cells.some(Boolean))throw new Error('無法辨識課表欄位或節次「'+(slot||'空白')+'」。');
      continue;
    }
    for(const [index,cell] of cells.entries()){
      if(!cell)continue;
      const match=cell.trim().match(/^(\S+?班)\s*(.+)$/s);
      if(!match||!dayMap[index])throw new Error('「'+cell+'」無法拆出班級、科目或星期。');
      lessons.push({teacher,className:match[1],title:match[2].trim(),period,weekday:dayMap[index]});
      const grade=position.match(/^([1-6])\d{2}導師/);
      if(grade&&match[1].startsWith('一二三四五六'[Number(grade[1])-1]+'年'))homerooms.set(teacher,match[1]);
    }
  }
  if(!lessons.length)throw new Error('來源沒有可匯入的授課資料。');
  return {lessons,homerooms};
}
async function timetableFile(file){
  if(file.size>5*1024*1024)throw Error('單一匯入檔不得超過 5 MB。');
  if(/\.xlsx$/i.test(file.name))return parseTimetableRows(await readWorkbookRows(await file.arrayBuffer()));
  const source=decoded(new Uint8Array(await file.arrayBuffer()));
  if(/<table\b/i.test(source)||/Mime-Version:/i.test(source.slice(0,200)))return parseTimetableRows(schoolTimetableRows(source));
  if(/\.(csv|tsv)$/i.test(file.name))return parseTimetableRows(plainTable(source));
  throw new Error('請上傳校務系統匯出的全校教師總課表（.xls），或同版型的 CSV／TSV。');
}
function baseUpload(data,periods){
  return uploadPanel('匯入全校教師總課表','.xls,.xlsx,.html,.htm,.mht,.mhtml,.csv,.tsv',
    '支援校務系統全校教師總課表 .xls（MHTML）。自動對應教師姓名、節次、星期、班級、科目；節次時間由學校確認。',async(file,host)=>{
    const parsed=await timetableFile(file);
  const source=[...new Set(parsed.lessons.map(x=>x.teacher))];
    const staff=data.people.filter(x=>/^(true|1|是|y)$/i.test(x.active));
    const personnel=staff.map(x=>[x.id,x.name+'（'+x.id+'）']);
    const mapping=new Map(source.map(x=>{
      const matches=staff.filter(p=>p.name.replace(/\s/g,'')===x.replace(/\s/g,''));
      return [x,pick(personnel,matches.length===1?matches[0].id:'','請選擇對應人員')];
    }));
    const need=[...new Set(parsed.lessons.map(x=>x.period))].sort((a,b)=>a-b);
    const times=new Map(need.map(n=>{
      const old=periods.find(x=>Number(x.code)===n);
      return [n,[input('time',old?.a||'',{min:'07:50',max:'16:00'}),input('time',old?.b||'',{min:'07:50',max:'16:00'})]];
    }));
    const [duties,duty]=check('加入導師早自習及午餐午休級務',parsed.homerooms.size>0);
    const [remember,rememberLabel]=check('將節次時間一併存為本學期設定',true);
    const plans=data.settings.filter(x=>x.type==='PLAN'&&x.code!=='DEFAULT').map(x=>[x.code,x.label]);
    const subjects=[...new Set(parsed.lessons.map(x=>x.title))].sort((a,b)=>a.localeCompare(b,'zh-Hant'));
    const funding=new Map(plans.length?subjects.map(x=>[x,pick([['','預設經費'],...plans])]):[]);
    const targets=el('div',{class:'stack'});
    const checked=btn('檢核匯入資料',()=>work(async()=>{
      targets.replaceChildren();
      const lacks=source.filter(n=>!mapping.get(n).value);
      if(lacks.length)throw new Error('請先對應這些教師：'+lacks.join('、')+'。可到「人員」新增名冊。');
      const missing=need.filter(n=>{
        const [a,b]=times.get(n);
        return !a.value||!b.value||!a.checkValidity()||!b.checkValidity()||a.value>=b.value;
      });
      if(missing.length)throw new Error('請確認第 '+missing.join('、')+' 節的開始與結束時間。');
      const courseRows=parsed.lessons.map(x=>{
        const [a,b]=times.get(x.period);
        return ['',S.term,String(x.weekday),x.className,'第'+x.period+'節',a.value,b.value,x.title,mapping.get(x.teacher).value,
          'LESSON',funding.get(x.title)?.value||''];
      });
      if(duties.checked)for(const [teacher,className] of parsed.homerooms){
        for(let day=1;day<=5;day++){
          const prefix=['',S.term,String(day),className];
          const suffix=[mapping.get(teacher).value,'DUTY',''];
          courseRows.push([...prefix,'早自習','07:50','08:20','早自習',...suffix],
            [...prefix,'午餐與午休','11:50','13:20','午餐與午休',...suffix]);
        }
      }
      const periodsToSave=need.map(n=>{
        const [a,b]=times.get(n);
        return {type:'PERIOD',term:S.term,code:String(n),label:'第'+n+'節',a:a.value,b:b.value};
      });
      const result=await call('previewBase',{rows:courseRows});
      const confirm=btn('確認匯入 '+result.count+' 筆',()=>work(async()=>{
        const count=await call('importBase',{rows:courseRows,periods:remember.checked?periodsToSave:[]});
        await init();msg('已匯入 '+count+' 筆課表與級務。');
      }),true);
      targets.replaceChildren(el('p',{class:'panel-note'},'檢核通過。以下列出匯入資料前 12 筆供核對。'),
        el('div',{class:'import-preview'},table(['星期','班級','節次','時間','課名','教師'],courseRows.slice(0,12).map(x=>[
          '一二三四五六日'[Number(x[2])-1],x[3],x[4],x[5]+'–'+x[6],x[7],staff.find(p=>p.id===x[8])?.name||''
        ]))),confirm);
    }),true);
    host.oninput=()=>targets.replaceChildren();
    const unmatched=source.filter(x=>!mapping.get(x).value);
    replace(host,
      el('div',{class:'flex flex-wrap gap-2'},el('span',{class:'pill'},parsed.lessons.length+' 筆授課'),
        el('span',{class:'pill'},source.length+' 位有授課資料的教師'),el('span',{class:'pill'},new Set(parsed.lessons.map(x=>x.className)).size+' 個班級'),el('span',{class:'pill'},parsed.homerooms.size+' 位導師')),
      el('details',{open:[...mapping.values()].some(x=>!x.value)},el('summary',{},'確認教師對應'),
        el('div',{class:'grid gap-4 setting-fields'},source.map(x=>field(x,mapping.get(x))))),
      unmatched.length?el('div',{class:'stack'},el('p',{class:'muted'},'尚未對應的教師可下載名冊草稿，補填校內識別碼及實際職務／角色後匯入人員名冊；不自動建立或賦予行政權限。'),
        btn('下載未對應教師名冊草稿（CSV）',()=>downloadCsv('課表-教師名冊草稿.csv',[rosterHead,...unmatched.map(name=>['',name,'','教師','是','','',parsed.people.get(name)||'',parsed.homerooms.has(name)?'是':'否','是'])]))):null,
      el('details',{open:[...times.values()].some(([a,b])=>!a.value||!b.value)},el('summary',{},'確認節次起訖時間'),
        table(['節次','開始','結束'],need.map(n=>['第 '+n+' 節',...times.get(n)]))),
      funding.size?el('details',{},el('summary',{},'依科目指定經費計畫（選填）'),
        el('div',{class:'grid gap-4 setting-fields'},subjects.map(x=>field(x,funding.get(x))))):null,
      bar(parsed.homerooms.size?duty:null,rememberLabel),checked,targets);
  });
}
function baseDirect(){const head=['星期','班級','節次','開始時間','結束時間','科目或級務','校內識別碼','類型','經費計畫'];return importInput('原始課表',head,async(values,host)=>{const [title,...rows]=values;if(title?.join('|')!==head.join('|')||!rows.length||rows.some(r=>r.length!==head.length))throw Error('請依九欄課表範本填寫。');const clock=v=>/^\d{1,2}:\d{2}$/.test(v)?v.padStart(5,'0'):/^0\.\d+$/.test(v)?(String(Math.floor(Math.round(Number(v)*1440)/60)).padStart(2,'0')+':'+String(Math.round(Number(v)*1440)%60).padStart(2,'0')):v;const courseRows=rows.map(([day,cls,period,start,end,label,id,kind,plan])=>['',S.term,String(day),cls,period,clock(start),clock(end),label,id,kind==='級務'?'DUTY':kind==='授課'||!kind?'LESSON':kind,plan]);const p=await call('previewBase',{rows:courseRows});host.replaceChildren(el('p',{},'檢核通過 '+p.count+' 筆；星期用 1–7、類型用授課／級務或 LESSON／DUTY。只新增，不覆蓋既有課表。'),el('div',{class:'import-preview'},table(head,rows)),btn('確認匯入 '+p.count+' 筆',()=>work(async()=>{const n=await call('importBase',{rows:courseRows});await init();msg('已新增 '+n+' 筆課表。');}),true));});}
const payChanges=new Set(['save','review','ack','cancel','notify','setLeavePlan','saveSettings','importSettings','importSalary','setBasePlans','importBase','savePerson','importPeople']);
async function call(action,data={}){
  const result=await courseCall(action,{term:S.term,view,...data});
  if(payChanges.has(action)){S.pay=null;S.draft='';S.picked=[];}
  return result;
}
let calendarLayout;
function resetSessionUI(){
  calendarLayout?.abort();
  S.term='';S.tab=view==='teacher'?'teacher':'class';S.edit=null;S.prepared=null;S.pay=null;S.data=null;
  S.draft='';S.picked=[];S.payStart='';S.payEnd='';S.payScope='all';S.target={};S.filter='all';S.recordId='';S.recordReturn='leaves';S.query++;
  $('dialog').close();$('dialog').replaceChildren();$('print').replaceChildren();
  $('account').replaceChildren();$('tabs').replaceChildren();$('main').replaceChildren();
  document.body.classList.remove('signed-in','office','nav-open');
}
async function handleFailure(error){
  if(error?.code==='SESSION_EXPIRED'){
    try{await returnToEntry();}catch{}
    msg('登入已失效，請重新登入。未確認儲存的資料請先查看紀錄。',true);
  }else if(error?.code!=='REQUEST_SUPERSEDED')msg(String(error?.message||denied).replace(/^Exception: /,''),true);
}
async function work(fn,button){
  if(S.loading) return;
  S.loading=true;
  if(button) button.disabled=true;
  msg('處理中…');
  try {await fn();if($('status').textContent==='處理中…')msg();}
  catch(error){await handleFailure(error);}
  finally{S.loading=false;if(button)button.disabled=false;}
}
function modal(title,...nodes){
  const d=$('dialog');
  d.setAttribute('aria-label',title);
  d.classList.remove('drawer','receipt-dialog');
  d.replaceChildren(el('div',{class:'stack'},el('h2',{},title),...nodes,bar(btn('關閉',()=>d.close()))));
  if(!d.open)d.showModal();
}
async function init(data){
  S.data=data||await call('init');
  S.term=S.data.term;
  if(!S.date||S.date<term().start||S.date>term().end)S.date=[term().start,S.data.today,term().end].sort()[1];
  await render();
}
async function returnToEntry(){
  resetSessionUI();
  try{await init();}catch(error){entryFallback();throw error;}
}
function entryFallback(){
  $('main').replaceChildren(box(el('h2',{},'暫時無法載入系統'),btn('重新載入系統',()=>work(init),true),view!=='class'?loginForm():null));
}
function fullLink(text){return el('a',{href:appUrl,target:'_blank',rel:'noopener',class:'button'},text);}
function loginForm(){
  const email=input('text','',{autocomplete:'username',required:true,placeholder:'請輸入帳號'});
  const password=input('password','',{autocomplete:'current-password',required:true,maxLength:128});
  const submit=el('button',{class:'primary',type:'submit'},'登入');
  return el('form',{class:'stack login-fields',onsubmit:e=>{
    e.preventDefault();
    work(async()=>{
      await call('login',{email:email.value,password:password.value,view});
      password.value='';
      S.term='';S.date='';S.target={};S.tab=app?'home':'teacher';
      try{await init();}catch(error){await call('logout');try{await returnToEntry();}catch{}throw error;}
    },submit);
  }},field('校內帳號／行政 Email',email),field('密碼',password),submit,
  el('p',{class:'muted'},'教師請使用校內帳號，首次登入須更改密碼。忘記密碼請洽教導處。'),
  el('div',{class:'login-links'},btn('行政 Email 忘記密碼',()=>work(async()=>{if(!email.reportValidity())return;msg(await call('recover',{email:email.value}));})),
  btn('行政 Email 首次啟用',()=>work(async()=>{if(!email.reportValidity())return;msg(await call('invite',{email:email.value}));})),
  hasPasswordSetup?btn('繼續設定密碼',showPasswordSetup):null));
}
function passwordForm(initial){
  const old=input('password','',{required:true,autocomplete:'current-password',maxLength:128});
  const password=input('password','',{required:true,minLength:12,maxLength:128,autocomplete:'new-password'});
  const submit=el('button',{type:'submit',class:'primary'},'更新密碼');
  return box(el('h2',{},initial?'首次登入請更新密碼':'變更密碼'),
    el('p',{class:'muted'},'新密碼至少 12 個字元；校內帳號另須包含英文字母與數字，不使用預設密碼。'),
    el('form',{class:'fields sep',onsubmit:e=>{
      e.preventDefault();
      work(async()=>{
        await call('password',{old:old.value,password:password.value});
        $('dialog').close();
        await returnToEntry();
        msg('密碼已更新，請重新登入。');
      },submit);
    }},field('目前密碼',old),field('新密碼',password),submit));
}
function account(){
  const user=S.data.user;
  const account=$('account');
  account.replaceChildren();
  if(!user)return;
  if(user.team&&!user.initial){
    const select=pick(S.data.semesters.map(x=>[x.code,x.label]),S.term);
    select.onchange=()=>{
      if(S.loading){select.value=S.term;return;}
      work(async()=>{
        const code=select.value;
        select.value=S.term;
        // Keep the current term and editor intact until the server accepts the switch.
        const next=await call('init',{term:code});
        if(next.term!==code)throw Error('學期無法切換，請重新整理後再試。');
        $('dialog').close();$('dialog').replaceChildren();$('print').replaceChildren();
        S.query++;S.target={};S.filter='all';S.date='';
        S.edit=null;S.prepared=null;S.recordId='';S.recordReturn='leaves';
        if(S.tab==='record')S.tab='leaves';
        S.pay=null;S.draft='';S.picked=[];S.payStart='';S.payEnd='';S.payScope='all';
        await init(next);
      },select);
    };
    account.append(field('學期',select));
  }
  account.append(el('span',{},user.name+' · '+user.roleName+(user.team?'':' · '+S.term)));
  if(app&&!user.initial)account.append(btn('變更密碼',()=>modal('帳號設定',passwordForm(false))));
  account.append(btn('登出',()=>work(async()=>{
    try {await call('logout');}finally{
      await returnToEntry();
    }
  })));
}
async function render(){
  calendarLayout?.abort();
  const user=S.data.user, tab=$('tabs'), main=$('main');
  document.body.classList.toggle('signed-in',!!user&&app);document.body.classList.toggle('office',!!user?.team&&app);document.body.classList.remove('nav-open');$('nav-toggle').setAttribute('aria-expanded','false');
  account();tab.replaceChildren();main.replaceChildren();
  if(/test$/i.test(S.term))main.append(box(el('strong',{class:'warning-text'},'⚠ 測試學期 '+S.term+'：所有課務異動及核算均與正式學期隔離。')));
  if(user?.initial){main.append(app?passwordForm(true):box(el('p',{},'首次登入請先到完整系統設定新密碼。'),fullLink('開啟完整系統')));return;}
  if(app){
    const pages=[...(user?[['home','首頁總覽','home','blue']]:[]),['class','班級週課表','calendar','blue']];
    if(user)pages.push(['teacher','教師週課表','people','blue']);
    if(user?.update)pages.push(['newleave','新增差勤與課務調整','change','blue']);
    if(user)pages.push(['leaves','課務與交接紀錄','file','blue']);
    if(user?.update)pages.push(['available','空堂檢索','search','blue']);
    if(user?.maintain)pages.push(['plans','分計畫課務設定','settings','blue']);
    if(user?.team)pages.push(['pay','分計畫核銷','wallet','blue'],['receipts','憑證與核銷紀錄','file','blue']);
    if(user&&(user.maintain||user.role==='hr'))pages.push(['import','資料匯入','upload','blue'],['admin','人員與系統設定','settings','blue']);
    pages.push(['manual','使用手冊','book','blue']);
    if(!(user&&S.tab==='record')&&!pages.some(x=>x[0]===S.tab))S.tab='class';
    for(const [id,label,icon,tone] of pages){
      const b=tabButton(label,icon,tone,()=>work(async()=>{if(id==='newleave'&&S.tab!==id){S.edit=null;S.prepared=null;}if(id==='plans')S.adminTab='plans';if(id==='home')S.date=[term().start,S.data.today,term().end].sort()[1];S.tab=id;await render();$('main').focus({preventScroll:true});window.scrollTo(0,0);}));
      if(user&&!user.team){
        b.lastChild.replaceWith(el('span',{class:'tab-full'},label),el('span',{class:'tab-short'},shortLabels[id]||label));
        b.setAttribute('aria-label',label);
      }
      b.setAttribute('aria-current',id===(S.tab==='record'?'leaves':S.tab));
      tab.append(b);
    }
  }
  if(!user&&app){const entryAuth=box(el('h2',{},'教師與行政登入'),loginForm());entryAuth.classList.add('entry-auth');const entrySchedule=el('div',{class:'entry-schedule'});main.append(el('div',{class:'login-layout'},entryAuth,entrySchedule));if(S.tab==='manual')manual(entrySchedule);else await calendar(entrySchedule,'class');return;}
  if(!user&&view!=='class')main.append(box(el('h2',{},'教師與行政登入'),loginForm(),el('p',{class:'sep'},fullLink('開啟完整系統'))));
  if(app&&user&&['class','teacher'].includes(S.tab)){
    const records=await call('inbox');
    let awaiting=0,needsReview=0;
    for(const record of records){
      const flags=recordFlags(record,user);
      awaiting+=flags.mineAck;
      if(user.review&&flags.review)needsReview++;
    }
    if(awaiting||needsReview)main.append(box(bar(awaiting?el('strong',{},'待確認接手 '+awaiting+' 筆'):null,
      needsReview?el('span',{},'待教務檢核 '+needsReview+' 張異動單'):null,btn('查看課務異動',()=>work(async()=>{
        S.tab='leaves';S.filter=awaiting?'mineAck':'review';await render();
      })))));
  }
  if(S.tab==='home'&&user)await dashboard(main);
  if(S.tab==='class'||(S.tab==='teacher'&&user))await calendar(main,S.tab);
  if(S.tab==='leaves')await leaves(main);
  if(S.tab==='record'&&user)await recordEditor(main);
  if(S.tab==='newleave'&&user?.update)main.append(leaveForm());
  if(S.tab==='plans'&&user?.maintain)await admin(main,false,true);
  if(S.tab==='pay')await payroll(main);
  if(S.tab==='receipts')await payroll(main,true);
  if(S.tab==='available')availablePage(main);
  if(S.tab==='admin')await admin(main);
  if(S.tab==='import')await admin(main,true);
  if(S.tab==='manual')manual(main);
}
$('nav-toggle').onclick=()=>{const open=document.body.classList.toggle('nav-open');$('nav-toggle').setAttribute('aria-expanded',String(open));};
document.addEventListener('keydown',e=>{if(e.key==='Escape'){document.body.classList.remove('nav-open');$('nav-toggle').setAttribute('aria-expanded','false');}});
document.addEventListener('click',e=>{if(document.body.classList.contains('nav-open')&&!$('tabs').contains(e.target)&&!$('nav-toggle').contains(e.target)){document.body.classList.remove('nav-open');$('nav-toggle').setAttribute('aria-expanded','false');}});
function manual(main){
  const user=S.data.user;
  const section=(title,items)=>box(el('h3',{},title),el('ol',{class:'stack sep'},items.map(x=>el('li',{},x))));
  main.append(box(el('h2',{},'課務系統使用手冊'),el('p',{class:'muted'},'依登入身分顯示操作說明。正式差勤仍在差勤系統申請；本系統僅管理課務及級務交接。')),
    section('登入與學期',['教師使用教導處發行的校內帳號及初始密碼，首次登入強制更改，不需 Email；忘記密碼洽教導處。行政保留 Email 啟用與重設。共用電腦離開前登出。','右上角顯示目前學期。僅行政依權限切換舊學期；115test 為隔離測試學期，正式學期仍是 115-1。測試資料不會顯示於正式公開課表。','使用手機、平板看逐日課務；電腦適合匯入、檢核、核銷及清冊。']));
  if(!user)return;
  main.append(section('課表與行事曆',['首頁總覽固定顯示登入者的教師週課表；如需檢索其他教師或班級，使用對應模組。','「課務與交接紀錄」可查看本學期補停課日期與事由；教務／教導／校長可新增或編修行事曆調整。已存在有效課務異動的日期須先妥善處理異動與核銷，再變更課表。']));
  main.append(section('教師：差勤與課務交接',['在「新增差勤與課務調整」選假別及差勤起訖，直接按「查找受影響課表」。逐節選擇代課或調課，無需設定通用處理方式。','代課：逐節指定教師及代課事項，可檢索空堂；調課：固定原班級，選日期後查找同班可交換課程或空白節次。雙向調課同步更新兩筆課務並檢查時段衝突。','代課、級務代理均可選「其他（手動輸入）」登錄未建帳號人員，由教務代登線下接手確認。手動代課可依經費計畫核算鐘點費；日薪須先建於名冊及設定進用身分。','依序安排級務、特殊註記（一般鐘點、計畫支應或日薪）、通知責任，勾選檢核並送出。選其他計畫可先填名稱，由教務確認後核銷。課務明細未填可送出並保留虛線。接手確認不是正式請假核准。']));
  if(user.team)main.append(section('教務、人事、出納：檢核與薪津',['查詢所選學期的課務異動及待確認事項，教務依權限檢核；人事核對假別、時數及給薪身分。','「分計畫核銷」選起訖日、單一經費計畫或日薪，也可選全部計畫。每個計畫可以獨立暫存及鎖定。指定計畫的原始授課節次依實際授課日期試算兼課，核對未授課節次後才確認核銷；代調課依實際授課者與計畫歸屬處理。鐘點費依本次特殊註記指定的計畫及生效期間；未對應的其他計畫不計金額，由教務於異動單整單或逐節確認；日薪依已核定本俸、學術研究費及當月實際日數，每日四捨五入。','核對明細、預覽或暫存；無缺漏後鎖定。匯出分計畫鐘點費憑證及印領清冊（包含兼課與代課）、日薪清冊及本機查找明細。已鎖定更正由教務填原因解鎖，保留歷程。','機敏資料留在本機 Excel，不上傳至本系統或共用雲端。A4 直式憑證預覽提供 PDF／可修改 Excel，網站使用教育部標準楷書，另可由本機 PDF 服務嵌入字型。']));
  if(user.maintain||user.role==='hr')main.append(section('行政：基本設定',['建立學期與日期；「資料匯入」支援 CSV、XLSX 及貼上資料，名冊完成後由教導或校長批次建立校內帳號，再匯入原始課表；行政另可綁定 Email。只有目前正式學期可建立帳號。以唯一校內識別碼區別人員，勿將身分證字號當識別碼。','「分計畫課務設定」可篩選教師、班級、科目或星期，批次指定授課經費。既有未鎖定代課在課務與交接紀錄單獨調整。設定鐘點費與日薪進用身分，有效日期須經核定。校內教師不必設定給薪級距。','測試學期只能編修本學期課表與學期限定的設定；共用人員及正式設定不受測試操作影響。學期切換會清除未送出的表單及核算預覽。']));
  main.append(section('遇到問題',['資料未顯示時先檢查學期及權限。送出失敗請依畫面提示更正或重新整理。','登入或資料更正請聯絡教導處。']));
}
const recordOwner=(r,user)=>r.teacher===user.id||user.review||user.role==='hr';
function recordFlags(r,user){
  const submitted=r.stage!=='draft',items=r.items,daily=r.dailyAgents;
  const pending=r.readiness?.arrangement??items.filter(i=>i.action==='pending'||i.action==='assign'&&!i.teacher&&!i.externalName).length+daily.filter(i=>!i.teacher).length;
  const missing=r.readiness?.details??items.filter(i=>i.action==='assign'&&!i.content).length;
  const review=r.readiness?.review??items.filter(i=>i.action!=='pending'&&!i.checked).length+daily.filter(i=>i.teacher&&!i.checked).length;
  const awaiting=[...items.filter(i=>(i.action==='assign'||i.swap)&&!i.ack),...daily.filter(i=>i.teacher&&!i.ack)];
  const ack=r.readiness?.ack??awaiting.length;
  return {draft:!submitted,pending,missing,review:submitted?review:0,ack:submitted?ack:0,
    mineAck:submitted?awaiting.filter(i=>i.teacher===user.id).length:0,
    incomplete:!submitted||pending>0||missing>0,waiting:submitted&&!pending&&!missing&&(review>0||ack>0),
    notify:r.stage==='submitted'&&r.notification?.by==='office'&&!r.notification.done};
}
async function dashboard(main){
  const user=S.data.user,[records,ownWeek]=await Promise.all([call('inbox'),call('week',{mode:'teacher',target:user.id,date:S.date})]);
  const todo=[];
  let pending=0,incoming=0,waiting=0;
  for(const record of records){
    const flags=recordFlags(record,user),owner=recordOwner(record,user);
    if(owner&&flags.incomplete)pending++;
    if(owner&&flags.waiting)waiting++;
    if(flags.mineAck)incoming++;
    if(owner||flags.mineAck||record.items.some(i=>i.teacher===user.id)||record.dailyAgents.some(i=>i.teacher===user.id)){
      todo.push({record,done:recordHandled(record,user,flags)});
    }
  }
  todo.sort((a,b)=>Number(a.done)-Number(b.done)||b.record.start.localeCompare(a.record.start));
  const goto=(id,filter)=>work(async()=>{
    S.tab=id;
    if(id==='teacher'){
      S.target.teacher=user.id;
      S.date=[term().start,S.data.today,term().end].sort()[1];
    }
    if(filter)S.filter=filter;
    await render();window.scrollTo(0,0);
  });
  const metrics=[
    [ownWeek.items.filter(i=>i.date===S.data.today).length,'今日課務','regular','teacher'],
    [incoming,'待我接手','cover','leaves','mineAck'],
    [pending,'待安排／補明細','pending','leaves','pending'],
    [waiting,'待檢核或接手','move','leaves','waiting']
  ];
  const cal=el('div'),tasks=el('div');
  main.append(el('section',{class:'dashboard-counts','aria-label':'課務總覽'},metrics.map(([n,label,tone,page,filter])=>
    el('button',{type:'button',class:'metric '+tone,onclick:()=>goto(page,filter)},el('span',{},label),el('strong',{},n)))),
    el('div',{class:'dashboard-layout'},cal,tasks));
  tasks.append(box(bar(el('h2',{},'課務通知'),el('span',{class:'pill'},todo.length+' 筆')),
    todo.slice(0,8).map(({record,done})=>recordCard(record,done)),
    todo.length>8?btn('查看全部通知',()=>goto('leaves','all')):todo.length?null:empty('目前沒有課務通知。')));
  await calendar(cal,'teacher',true,ownWeek);
}
function agenda(items){return el('div',{class:'agenda'},...(items.length?items.map(x=>el('div',{class:'agenda-item '+x.state+(!x.checked||x.detailPending?' dashed':'')},el('strong',{},x.date.slice(5)+' · '+x.start+'–'+x.end),el('span',{},x.title+' ／ '+x.className),x.teacher?el('small',{},x.teacher):null,x.detailPending?el('small',{},'待補課務明細'):null,btn('查看內容',()=>openEvent(x)))):[empty('目前沒有安排。')]));}
function openEvent(item){
  const user=S.data.user;
  modal(item.title,el('p',{},item.date+' '+item.start+'–'+item.end+'　'+item.className+' '+item.slot),item.teacher?el('p',{},'授課／代理教師：'+item.teacher):null,user?el('p',{},labels[item.state]+(item.state==='regular'?'':item.checked?' · 教務已檢核':' · 教務待檢核')+(item.detailPending?' · 待補課務明細（虛線）':'')):null,item.ack?el('p',{},'接手已確認'):null,item.content?el('pre',{},item.content):null,
    user&&item.state!=='regular'?btn('前往相關交接',()=>work(async()=>{const rs=await call('inbox');const found=rs.find(r=>r.items.some(i=>i.slot.className===item.className&&((i.slot.date===item.date&&i.slot.start===item.start||i.targetDate===item.date&&i.targetStart===item.start)&&i.slot.title===item.title||i.swap&&i.slot.date===item.date&&i.slot.start===item.start&&i.swap.title===item.title)));$('dialog').close();if(found)await goRecord(found.id);else msg('此節次沒有可查看的交接紀錄。');}),true):null);
  $('dialog').classList.add('drawer');
}
function availablePage(main){const date=input('date',S.date,{min:term().start,max:term().end,required:true}),start=input('time','08:00',{required:true}),end=input('time','08:40',{required:true}),out=el('div',{class:'stack'});main.append(box(el('h2',{},'空堂檢索'),el('p',{class:'muted'},'依學期、差勤及異動後的課表查找可接手教師。實際代課仍需在交接單安排。'),el('form',{class:'fields sep',onsubmit:e=>{e.preventDefault();work(async()=>{if(start.value>=end.value)throw Error('結束時間必須晚於開始。');const rows=await call('available',{date:date.value,start:start.value,end:end.value});out.replaceChildren(rows.length?table(['可接手教師'],rows.map(x=>[x.name])):empty('沒有符合時段的教師。'));});}},field('日期',date),field('開始',start),field('結束',end),el('button',{type:'submit',class:'primary'},'檢索空堂')),out));}
async function calendar(main,mode,ownOnly=false,initial=null){
  const title=ownOnly?'我的教師週課表':mode==='class'?'班級週課表':'教師週課表';
  const data=S.data;
  const gradeIndex=x=>{const i='一二三四五六'.indexOf(x[0]);return /^.[年]$/.test(x.slice(0,2))&&i>=0?i:99;};
  const candidates=mode==='class'?[...data.classes].sort((a,b)=>gradeIndex(a)-gradeIndex(b)||a.localeCompare(b,'zh-TW')).map(x=>[x,x]):data.teachers.map(x=>[x.id,x.name]);
  const select=pick(candidates,ownOnly?data.user.id:S.target[mode]||(mode==='teacher'?data.user.id:''));
  const date=input('date',S.date,{min:term().start,max:term().end,required:true});
  const panel=box(el('h2',{},title));
  const grid=el('div',{class:'scroll','aria-live':'polite'});
  // A tablet can rotate without another request or a second hidden timetable.
  const compact=matchMedia(ownOnly?'(max-width:1100px)':'(max-width:900px)');
  calendarLayout=new AbortController();
  let visibleWeek;
  function draw(){
    if(!visibleWeek||!grid.isConnected)return;
    const changes=visibleWeek.adjustments||[];
    replace(grid,changes.length?el('div',{class:'calendar-notice'},changes.map(x=>
      el('span',{class:'pill'},x.date.slice(5)+' '+dayModeLabel(x.mode)+(x.label?'｜'+x.label:'')))):null,
      compact.matches?agenda(visibleWeek.items):drawWeek(visibleWeek,date.value));
  }
  compact.addEventListener('change',draw,{signal:calendarLayout.signal});
  const filter=bar(ownOnly?null:field(mode==='class'?'班級':'教師',select),field('查詢日期',date),
    el('div',{class:'week-nav'},btn('上一週',()=>navigate(-7)),btn('本週',()=>navigate(0)),btn('下一週',()=>navigate(7))));
  panel.append(el('div',{class:'filters'},filter),
    el('div',{class:'tags'},Object.entries(labels).map(([k,v])=>el('span',{class:'tag '+k},v)),
      data.user?el('span',{class:'tag dashed'},'待補明細／教務待檢核'):null,data.user?el('span',{class:'tag'},'明細齊全且教務已檢核'):null),grid);
  main.append(panel);
  async function load(){
    const serial=++S.query;
    visibleWeek=null;
    grid.removeAttribute('aria-busy');
    if(!select.value){grid.replaceChildren(empty('本學期尚無課表資料。'));return;}
    if(!date.value||!date.checkValidity()){grid.replaceChildren(empty('請選擇所選學期內的日期。'));return;}
    if(!ownOnly)S.target[mode]=select.value;S.date=date.value;
    grid.setAttribute('aria-busy','true');
    grid.replaceChildren(empty('載入課表中…'));
    let result;
    try{result=initial||await call('week',{mode,target:select.value,date:date.value});initial=null;}
    catch(error){if(serial===S.query&&grid.isConnected){grid.removeAttribute('aria-busy');grid.replaceChildren(empty('課表載入失敗，請重新選擇班級或日期。'));await handleFailure(error);}return;}
    if(serial!==S.query||!grid.isConnected)return;
    grid.removeAttribute('aria-busy');
    visibleWeek=result;
    draw();
  }
  function navigate(n){
    const next=n?dateShift(date.value||S.date,n):S.data.today;
    date.value=[term().start,next,term().end].sort()[1];
    void load();
  }
  // Calendar requests have their own serial guard; do not drop later selections
  // while the global form operation lock is set by an earlier request.
  select.onchange=()=>{void load();};date.onchange=()=>{void load();};
  await load();
}
function drawWeek(data,selected){
  const changes=new Map((data.adjustments||[]).map(x=>[x.date,x]));
  const byDay=new Map();
  for(const item of data.items){
    if(!byDay.has(item.date))byDay.set(item.date,[]);
    byDay.get(item.date).push(item);
  }
  const weekend=[...data.items,...(data.adjustments||[])].some(x=>data.dates.indexOf(x.date)>4)||data.dates.indexOf(selected)>4;
  const dates=weekend?data.dates:data.dates.slice(0,5);
  const grid=el('div',{class:'calendar'});
  grid.style.setProperty('--days',dates.length);
  grid.append(el('div',{class:'datehead'},'時間'),...dates.map((d,i)=>{
    const change=changes.get(d);return el('div',{class:'datehead'+(change?.mode==='OFF'?' offday':d===S.data.today?' today':''),'aria-current':d===S.data.today?'date':null},'週'+'一二三四五六日'[i]+' '+d.slice(5).replace('-','/'),change?el('span',{class:'day-adjustment'},dayModeLabel(change.mode)):null);
  }));
  const ruler=el('div',{class:'time'});
  for(const t of ['07:50','08:50','09:50','10:50','11:50','12:50','13:50','14:50','15:50']){
    const label=el('span',{},t);
    label.style.top=((time(t)-470)*1.4)+'px';ruler.append(label);
  }
  grid.append(ruler);
  for(const date of dates){
    const track=el('div',{class:'track'+(changes.get(date)?.mode==='OFF'?' offday':date===S.data.today?' today':'')});
    for(const item of byDay.get(date)||[]){
      const name=item.title+(item.teacher?'（'+item.teacher+'）':'');
      const block=btn('',()=>openEvent(item));
      block.className='event '+item.state+(!item.checked||item.detailPending?' dashed':'');
      block.title=name+' '+item.start+'–'+item.end;
      block.style.top=((time(item.start)-470)*1.4)+'px';
      block.style.height=Math.max(14,(time(item.end)-time(item.start))*1.4-2)+'px';
      block.setAttribute('aria-label',name+' '+item.start+'–'+item.end+' '+item.className+'；'+labels[item.state]);
      replace(block,el('span',{class:'event-title'},item.title),item.teacher?el('span',{class:'event-meta'},item.teacher):null,!item.teacher||S.data.user?el('span',{class:'event-meta'},item.start+' '+item.className+(item.detailPending?' · 待補明細':'')):null);
      track.append(block);
    }
    grid.append(track);
  }
  return grid;
}
function calendarAdjustmentCard(rows){
  const user=S.data.user;
  const edit=x=>{
    const date=input('date',x?.date||S.date,{min:term().start,max:term().end,required:true,readOnly:!!x?.date});
    const mode=pick([['OFF','停課'],...weekdays.map((day,i)=>[String(i+1),'補'+day+'的課']),['NORMAL','恢復正常課表']],x?.mode||'OFF');
    const reason=input('text',x?.label||'',{required:true,maxLength:120,placeholder:'例如：校慶補假、補星期五課程'});
    const submit=el('button',{type:'submit',class:'primary'},'儲存行事曆調整');
    modal(x?'編修行事曆調整':'新增行事曆調整',el('p',{class:'muted'},'套用至本學期所有班級及教師課表、空堂檢索、差勤與核銷。已有異動的日期不可直接覆蓋。'),el('form',{class:'stack',onsubmit:e=>{
      e.preventDefault();work(async()=>{
        if(!reason.value.trim())throw Error('請填寫行事曆調整事由。');
        await call('saveSettings',{rows:[{type:'DAY',term:S.term,code:date.value,label:reason.value.trim(),a:mode.value}]});
        $('dialog').close();S.pay=null;S.draft='';S.picked=[];S.edit=null;S.prepared=null;await init();msg('已儲存行事曆調整，課表及查核同步更新。');
      },submit);
    }},field('調整日期',date),field('當日課表',mode),field('調整事由',reason),submit));
  };
  return box(bar(el('h2',{},'行事曆調整／補停課'),user.maintain?btn('新增行事曆調整',()=>edit(null),true):null),el('p',{class:'muted'},'依學校實際行事曆設定補課、停課或恢復正常；例如週六補星期五課程。供差勤及核銷日期查核。'),
    rows.length?table(['日期','事由','當日課表',...(user.team?['最後更新']:[]),...(user.maintain?['操作']:[])],rows.map(x=>[x.date,x.label,dayModeLabel(x.mode),...(user.team?[x.note||'']:[]),...(user.maintain?[btn('編修',()=>edit(x))]:[])])):empty('本學期尚無行事曆調整。'));
}
async function leaves(main){
  const user=S.data.user;
  const [records,dayChanges]=await Promise.all([call('inbox'),call('calendarDays')]);
  const tools=el('div',{class:'handoff-tools'});
  const utility=(title,content)=>el('details',{class:'card utility-card'},el('summary',{},title),content);
  tools.append(utility('行事曆調整／補停課',calendarAdjustmentCard(dayChanges)));
  if(user.review){
    const start=input('date',S.date.slice(0,7)+'-01',{min:term().start,max:term().end}),end=input('date',S.date,{min:term().start,max:term().end}),result=el('div',{class:'stack'});
    const plan=pick([['','差勤與調課單（全部）'],...S.data.plans.filter(p=>p.code!=='DEFAULT').map(p=>[p.code,p.label+'（計畫課務）'])],'');
    if(start.value<term().start)start.value=term().start;
    tools.append(utility('批次匯出課務明細／調課單',box(el('h2',{},'匯出課務明細／調課單'),el('p',{class:'muted'},'選擇計畫課務可查詢兼課、代課、調課及核銷狀態，預覽計畫鐘點費印領清冊；正式印領清冊須在分計畫核銷確認實際授課後鎖定。'),
      bar(field('課務範圍',plan),field('起日',start),field('迄日',end),btn('查詢可匯出紀錄',()=>work(async()=>{
        const params={start:start.value,end:end.value,plan:plan.value};
        const data=await call('courseDetails',params);
        if(params.start!==start.value||params.end!==end.value||params.plan!==plan.value)return;
        if(data.planDetails){
          const rows=data.planDetails,lines=data.payroll.lines;
          replace(result,el('p',{class:'summary'},data.planName+'｜'+rows.length+' 筆課務明細；尚未核銷試算 '+lines.length+' 節／'+money(lines.reduce((n,x)=>n+x.amount,0))+' 元。'),
            rows.length?table(['實際日期／時間','班級／課程','授課教師','類型','核銷狀態'],rows.map(x=>[x.date+' '+x.start+'–'+x.end,x.className+' '+x.title,x.teacher,x.category,x.status])):empty('此區間沒有符合的計畫課務。'),
            rows.length?bar(btn('預覽／下載計畫課務明細及印領清冊',()=>courseExport(data,data.planName+' 課務明細 '+params.start+'–'+params.end),true),btn('前往正式核銷',()=>work(async()=>{S.payStart=params.start;S.payEnd=params.end;S.payScope='hour:'+params.plan;S.pay=null;S.draft='';S.picked=[];S.tab='pay';await render();}))):null);
        }else replace(result,el('p',{},'符合 '+data.records.length+' 筆完整異動單。'),data.records.length?btn('預覽／下載課務明細',()=>courseExport(data,'課務明細 '+params.start+'–'+params.end),true):null);
      }),true)),result)));
    start.onchange=end.onchange=plan.onchange=()=>result.replaceChildren();
  }
  const filter=pick([['all','全部'],['draft','草稿'],['pending','草稿／待安排／待補明細'],['review','待教務檢核'],['ack','待接手確認'],['mineAck','待我接手'],['waiting','待檢核或接手'],...(user.review?[['notify','待教務通知']]:[])],S.filter||'all');
  const cards=el('div',{},'');
  main.append(box(el('h2',{},'課務與交接紀錄'),el('p',{class:'muted'},'先找出需要處理的異動，再點選編輯課務；檢核、接手、通知及逐節修改皆於單筆課務處理。'),bar(field('狀態',filter),btn('重新整理',()=>work(render)),user.update?btn('新增差勤與課務調整',()=>work(async()=>{S.edit=null;S.prepared=null;S.tab='newleave';await render();}),true):null),cards),tools);
  function list(){
    S.filter=filter.value;
    const chosen=records.filter(r=>filter.value==='all'||(!['pending','waiting'].includes(filter.value)||recordOwner(r,user))&&!!recordFlags(r,user)[filter.value==='pending'?'incomplete':filter.value]);
    cards.replaceChildren(...(chosen.length?chosen.map(r=>recordCard(r)):[empty('此狀態沒有課務異動。')]));
  }
  filter.onchange=list;list();
}
function recordBadges(r,user){
  const f=recordFlags(r,user),tags=[];
  if(f.draft)tags.push(['草稿','quiet']);
  if(f.pending)tags.push(['待安排 '+f.pending,'pending']);
  if(f.missing)tags.push(['待補明細 '+f.missing,'cover']);
  if(f.review)tags.push(['待檢核 '+f.review,'move']);
  if(f.mineAck)tags.push(['待我接手 '+f.mineAck,'cover']);else if(f.ack)tags.push(['待接手 '+f.ack,'cover']);
  if(f.notify)tags.push(['待教務通知','cover']);
  if(!tags.length)tags.push([r.readiness?.readyToLeave?'交接完成':'安排已檢核','regular']);
  return el('div',{class:'record-badges'},...tags.map(([label,tone])=>el('span',{class:'tag '+tone},label)));
}
function recordHandled(r,user,f=recordFlags(r,user)){
  return r.stage==='submitted'&&(r.readiness?.readyToLeave??(!f.incomplete&&!f.review&&!f.ack))&&!f.notify;
}
function recordCard(r,done=recordHandled(r,S.data.user)){
  const user=S.data.user,status=done?'已處理':'未處理',title=r.name||'課務異動';
  const link=el('button',{type:'button',class:'notice-link','aria-label':title+' '+status+'，查看課務細項',onclick:()=>work(()=>goRecord(r.id))},el('div',{class:'record-main'},el('strong',{},title),el('small',{},r.start.replace('T',' ')+' ～ '+r.end.replace('T',' ')+(r.kind?' · '+r.kind:'')),el('span',{class:'notice-state'},status)),el('span',{'aria-hidden':'true',class:'notice-chevron'},'›'));
  const canExport=r.stage==='submitted'&&(user.review||r.teacher===user.id);
  const exportButton=canExport?el('button',{type:'button',class:'notice-export','aria-label':'匯出 '+title+' 課務單',onclick:()=>courseExport({records:[r],term:S.term},'課務異動單 '+r.name+' '+r.start.slice(0,10))},'匯出'):null;
  return el('article',{class:'record-list-row '+(done?'notice-done':'notice-pending'),'data-record-summary':r.id,'data-status':done?'done':'pending'},link,exportButton);
}
async function goRecord(id){
  if(S.tab!=='record'&&S.tab!=='newleave')S.recordReturn=S.tab;
  S.recordId=id;S.tab='record';await render();window.scrollTo(0,0);
}
async function recordEditor(main){
  const user=S.data.user,records=await call('inbox'),r=records.find(x=>x.id===S.recordId);
  const back=btn('返回'+(S.recordReturn==='home'?'首頁':'清單'),()=>work(async()=>{const to=S.recordReturn||'leaves';S.recordId='';S.recordReturn='leaves';S.edit=null;S.prepared=null;S.tab=to;await render();}));
  if(!r){main.append(box(back,empty('這筆課務已不存在或沒有查看權限。')));return;}
  const heading=box(bar(back,el('h2',{},user.review||r.editable?'編輯課務':'查看課務')),el('p',{class:'summary'},r.name+' · '+(r.kind||'課務異動')),el('p',{class:'muted'},r.start.replace('T',' ')+' ～ '+r.end.replace('T',' ')),recordBadges(r,user),r.editable?btn('修改課務安排',()=>work(async()=>{const prepared=await call('prepare',{teacher:r.teacher,kind:r.kindCode,start:r.start,end:r.end});S.edit=r;S.prepared=prepared;S.tab='newleave';await render();window.scrollTo(0,0);}),true):null);
  main.append(heading,recordDetails(r));
}
function recordDetails(r){
  const user=S.data.user;
  const special=r.special||{mode:r.daily?'daily':'hour'};
  const owner=user.review||r.teacher===user.id;
  const checks=[];
  const details=box(el('h3',{},'交接檢核與課務細項'));
  if(r.readiness)details.append(el('p',{class:'handoff '+(r.readiness.readyToLeave?'regular':'cover')},r.readiness.readyToLeave?'✓ 所有課務、級務已完成安排、接手及檢核。':'尚待：安排 '+(r.readiness.arrangement??r.readiness.pending)+'、補課務明細 '+(r.readiness.details||0)+'、教務檢核 '+r.readiness.review+'、接手確認 '+r.readiness.ack+'。'));
  if(r.notification?.by)details.append(el('p',{class:'handoff '+(r.notification.done?'regular':'cover')},r.notification.by==='self'?'通知責任：請假教師已通知相關老師。':r.notification.done?'通知責任：教務組已完成通知。':'通知責任：委由教務組通知（待處理）。'));
  else if((user.review||r.teacher===user.id)&&r.items.some(i=>i.action==='assign'))details.append(el('p',{class:'muted'},'通知責任：尚未指定（舊紀錄）。'));
  if(r.source)details.append(el('p',{class:'muted'},'差勤單號 '+r.source));
  if(owner){
    const unresolved=r.items.filter(i=>i.fundingPending).length;
    const label=special.mode==='daily'?'本次為日薪代課':special.mode==='plan'?'本次代課鐘點費由計畫支應：'+special.name+(unresolved?'（'+unresolved+' 節待教務對應）':special.plan?'':'（原手動登錄）'):'本次為一般鐘點費代調課';
    details.append(el('p',{class:unresolved?'warning':'muted'},'特殊註記：'+label));
    if(user.review&&special.mode==='plan'&&r.items.some(i=>i.slot.kind==='LESSON'&&i.action!=='move')){
      details.append(btn('整單確認經費計畫',()=>{
        const plans=S.data.plans.filter(p=>p.code!=='DEFAULT');
        const plan=pick(plans.map(p=>[p.code,p.label]),special.plan||'','選擇已建置的補助計畫');
        modal('整單確認經費計畫',el('p',{class:'muted'},'原註記：'+special.name+'。只套用本單的代課鐘點費，不更改原始課表、級務或調課。請先於分計畫課務設定建置計畫與有效鐘點費率。'),field('正式經費計畫',plan),btn('確認整單計畫',()=>work(async()=>{if(!plan.value)throw Error('請先選擇已建置的計畫。');await call('setLeavePlan',{id:r.id,version:r.version,all:true,plan:plan.value});$('dialog').close();await render();msg('已確認整單經費計畫。');}),true));
      }));
    }
  }
  for(const i of r.items){
    const checked=i.checked?'已檢核':'待檢核';
    const description=i.action==='move'?'調課至 '+i.targetDate+' '+i.targetStart+(i.targetSlot?' '+i.targetSlot:'')+(i.swap?'；與 '+i.swap.title+'（'+i.agent+'）對調，該課改至原節次':''):
      i.action==='assign'?(i.slot.kind==='DUTY'?'級務代理':'代課')+' '+(i.agent||'待指定')+(isManual(i)&&i.externalName?'（手動登錄）':''):'待安排';
    const controls=[];
    if(user.review&&i.action==='assign'&&i.slot.kind==='LESSON'){
      const planLabel=i.fundingPending?'其他：'+i.fundingPending+'（待確認）':S.data.plans.find(p=>p.code===(i.slot.plan||'DEFAULT'))?.label||i.slot.plan||'預設經費';
      controls.push(el('span',{class:'pill'},'經費：'+planLabel),btn('更改經費計畫',()=>{
        const plan=pick(S.data.plans.map(p=>[p.code,p.label]),i.fundingPending?'':i.slot.plan||'DEFAULT','請選擇計畫');
        modal('調整代課經費計畫',el('p',{class:'muted'},'只更改該未鎖定節次的核銷計畫，不改變授課交接；日薪不按鐘點計畫核算。'),field('經費計畫',plan),btn('儲存計畫',()=>work(async()=>{if(!plan.value)throw Error('請選擇經費計畫。');await call('setLeavePlan',{id:r.id,version:r.version,key:i.key,plan:plan.value});$('dialog').close();S.pay=null;await render();msg('已調整該代課節次經費計畫。');}),true));
      }));
    }
    if(user.review&&r.stage!=='draft'&&i.action!=='pending'&&!i.checked){
      const [c,l]=check('確認安排');
      checks.push([c,i.key]);controls.push(l);
    }
    if(r.stage!=='draft'&&(i.action==='assign'||i.swap)&&!i.ack&&(i.teacher===user.id||user.review)){
      controls.push(btn(i.teacher===user.id?'確認接手':isManual(i)?'代登線下接手確認':'代登確認',()=>work(async()=>{
        await call('ack',{id:r.id,version:r.version,key:i.key});await render();msg('已記錄接手確認。');
      })));
    }
    details.append(el('div',{class:'item'+(i.action==='assign'&&!i.content?' pending-detail':'')},
      el('p',{class:'summary'},i.slot.date+' '+i.slot.start+' '+i.slot.className+' '+i.slot.slot+' '+i.slot.title),
      el('p',{},description+' · '+checked+((i.action==='assign'||i.swap)?(i.ack?' · 已接手確認':' · 待接手確認'):'')),
      i.content?el('pre',{},i.content):i.action==='assign'?el('p',{class:'muted'},'課務明細待補填；保留虛線。'):null,bar(controls)));
  }
  for(const i of r.dailyAgents){
    const [c,l]=check('確認日薪代理');
    const canCheck=user.review&&r.stage!=='draft'&&i.teacher&&!i.checked;
    const ackControl=r.stage!=='draft'&&i.teacher&&!i.ack&&(i.teacher===user.id||user.review)?btn('確認日薪代理接手',()=>work(async()=>{await call('ack',{id:r.id,version:r.version,key:i.key});await render();msg('已記錄接手確認。');})):null;
    if(canCheck)checks.push([c,i.key]);
    details.append(el('div',{class:'item'},el('p',{class:'summary'},i.date+'　無節次日薪代理'),
      el('p',{},i.agent?(i.agent+' · '+(i.checked?'已檢核':'待檢核')):'待安排'),canCheck?l:null,ackControl));
  }
  const actions=[];
  if(r.stage==='submitted'&&(user.review||r.teacher===user.id))actions.push(btn('匯出課務明細／調課單',()=>courseExport({records:[r],term:S.term},'課務異動單 '+r.name+' '+r.start.slice(0,10))));
  if(user.review&&r.stage==='submitted'&&r.notification?.by==='office'&&!r.notification.done)actions.push(btn('教務組已通知',()=>work(async()=>{await call('notify',{id:r.id,version:r.version});await render();msg('已記錄教務組完成通知。');}),true));
   if(checks.length){
     const reviewBtn=btn('儲存教務檢核',()=>work(async()=>{
       const keys=checks.filter(x=>x[0].checked).map(x=>x[1]);
       if(!keys.length)throw Error('請至少勾選一筆待檢核課務。');
       await call('review',{id:r.id,version:r.version,keys});await render();msg('已儲存教務檢核。');
     }),true);
     reviewBtn.disabled=true;
     const [all,label]=check('勾選全部待檢核項目');
     const update=()=>{const count=checks.filter(x=>x[0].checked).length;reviewBtn.disabled=!count;all.checked=count===checks.length;all.indeterminate=count>0&&count<checks.length;};
     for(const [c]of checks)c.addEventListener('change',update);
     all.addEventListener('change',()=>{for(const [c]of checks)c.checked=all.checked;update();});
     details.append(el('div',{class:'handoff-review-bar'},label,reviewBtn));
   }
   if(r.editable)actions.push(btn('取消異動',()=>modal('取消這筆課務異動',el('p',{},'取消後，原課務回到週課表。'),btn('確認取消',()=>work(async()=>{
     await call('cancel',{id:r.id,version:r.version});$('dialog').close();S.edit=null;S.prepared=null;S.recordId='';S.recordReturn='leaves';S.tab='leaves';await render();msg('已取消異動。');
   }),true))));
  if(actions.length)details.append(el('div',{class:'sep handoff-actions'},el('h3',{},'其他操作'),bar(actions))); 
  return details;
}
function leaveForm(){
  const user=S.data.user, edit=S.edit, prepared=S.prepared;
  const now=S.date;
  const teacher=pick(S.data.teachers.filter(x=>x.internal&&x.active).map(x=>[x.id,x.name]),edit?.teacher||prepared?.teacher||user.id);
  const kind=pick(S.data.kinds.map(x=>[x.code,x.label]),edit?.kindCode||prepared?.kind||'','請選擇假別');
  const start=input('datetime-local',prepared?.start||edit?.start||now+'T08:00',{required:true});
  const end=input('datetime-local',prepared?.end||edit?.end||now+'T16:00',{required:true});
  const source=input('text',prepared?.source||edit?.source||'',{maxLength:80});
  kind.required=true;
  const notification=pick([['self','我已自行通知代課／調課／級務相關老師'],['office','委由教務組通知相關老師']],edit?.notification?.by||'','請選擇通知方式');
  const out=el('div',{class:'stack'});
  const panel=box(el('h2',{},edit?'編修課務與級務交接':'新增差勤與課務調整'),el('p',{class:'panel-note'},'依序完成差勤、課務、級務、特殊註記及通知設定。課務明細可事後補填；未補齊保留虛線，不能列入正式核銷。'));
  const fill=(data)=>{
    const people=S.data.teachers.filter(x=>x.active&&x.id!==data.teacher).map(x=>[x.id,x.name]);
    const fields=[];
    const [confirm,confirmLabel]=check('我已核對差勤日期、受影響課務與級務、接手／對調人員、特殊註記及通知方式，確認送出');
    const resetCheck=()=>{confirm.checked=false;};
    const oldSpecial=edit?.special||{mode:edit?.daily?'daily':'hour'};
    const mode=pick([['hour','本次為一般鐘點費代調課'],['plan','本次代課鐘點費由計畫支應'],['daily','本次為日薪代課']],oldSpecial.mode,'請選擇特殊註記');
    mode.querySelector('option[value="plan"]').disabled=data.pay!=='PUBLIC_HOUR';
    mode.querySelector('option[value="daily"]').disabled=!data.eligible.length;
    if(mode.selectedOptions[0]?.disabled)mode.value='';
    const plan=pick([...S.data.plans.filter(p=>p.code!=='DEFAULT').map(p=>[p.code,p.label]),['__other__','其他（手動填寫）']],oldSpecial.mode==='plan'?(oldSpecial.plan||'__other__'):'','選擇支應計畫');
    const otherPlan=input('text',oldSpecial.mode==='plan'&&!oldSpecial.plan?oldSpecial.name||'':'',{maxLength:120,placeholder:'如：500169-數位學習'});
    const otherField=el('div',{hidden:plan.value!=='__other__'},field('其他計畫名稱',otherPlan),el('p',{class:'muted'},'可先送出課務；教務確認正式計畫及費率後才能核銷。'));
    const planFields=el('div',{class:'stack',hidden:mode.value!=='plan'},field('支應計畫',plan),otherField,el('p',{class:'muted'},'只套用本次代課授課節次；不影響調課、級務及原始課表。'));
    const dailyAgents=data.eligible.filter(x=>x.empty).map(x=>({key:x.key,date:x.date,
      select:pick(people,edit?.dailyAgents.find(i=>i.key===x.key)?.teacher||'','選擇代理人員')}));
    const dailyFields=el('div',{class:'stack',hidden:mode.value!=='daily'},
      el('p',{class:'muted'},'符合 '+data.eligible.length+' 日的時數條件；歸屬日期 '+data.eligible.map(x=>x.date).join('、')+'。日薪涵蓋節次須一致安排名冊代理人，不可同時調課。'),
      el('div',{class:'fields sep'},dailyAgents.map(x=>field(x.date+' 無節次日薪代理',x.select))));
    mode.onchange=()=>{planFields.hidden=mode.value!=='plan';dailyFields.hidden=mode.value!=='daily';resetCheck();};
    plan.onchange=()=>{otherField.hidden=plan.value!=='__other__';resetCheck();};
    const shared=area('',{placeholder:'填寫後可套用到已選擇代課或級務代理的項目',maxLength:6000});
    const attach=el('div',{class:'item'},field('共用代課事項（選填）',shared),btn('套用至已安排代課',()=>{resetCheck();fields.forEach(f=>{
      if(f.action.value==='assign')f.content.value=shared.value;
    });}));
    function moveEditor(slot,old){
      const targetDate=input('date',old?.targetDate||'',{min:term().start,max:term().end});
      const target=pick([],old?.swap?.key||'','請先查找課程');
      const choices=new Map();
      const note=el('p',{class:'muted'},'選擇日期後查找 '+slot.className+' 可調課的課程。');
      let lookupVersion=0;
      const targetLabel=c=>c.slot+' '+c.start+'–'+c.end+'｜'+c.title+(c.teacher?'（'+c.teacher+'）':'')+(c.swap?'・對調':'');
      function setChoice(c){choices.set(c.key,c);target.append(opt(c.key,targetLabel(c)));}
      if(old?.action==='move'&&old.targetDate&&old.targetStart){const legacy={key:old.swap?.key||'legacy',date:old.targetDate,start:old.targetStart,end:old.targetEnd,slot:old.targetSlot||'既有節次',title:old.swap?.title||'既有調課',teacher:old.agent||'',swap:!!old.swap};setChoice(legacy);target.value=legacy.key;note.textContent='既有調課：'+targetLabel(legacy);}
      const lookup=async()=>{
        const sequence=++lookupVersion,date=targetDate.value;
        try{
          if(!date||!targetDate.reportValidity())throw Error('請先選擇調課日期。');
          target.replaceChildren(opt('','選擇可調整課程'));choices.clear();resetCheck();note.textContent='正在查找 '+slot.className+' 課程…';
          const list=await call('moveOptions',{id:edit?.id||'',teacher:data.teacher,kind:data.kind,start:data.start,end:data.end,key:slot.key,date});
          if(sequence!==lookupVersion||date!==targetDate.value)return;
          for(const c of list){if(c.available)setChoice(c);else target.append(el('option',{value:'',disabled:true},targetLabel(c)+'（不可調課：'+c.reason+'）'));}
          note.textContent=choices.size?'找到 '+choices.size+' 個可選課程，選擇後檢視對調結果。':'該日沒有可調課課程，請改選日期。';
        }catch(e){if(sequence===lookupVersion){if(e.code==='SESSION_EXPIRED')await handleFailure(e);else note.textContent=String(e.message||e);}}
      };
      targetDate.onchange=()=>{lookupVersion++;target.replaceChildren(opt('','請查找課程'));choices.clear();note.textContent='日期已變更，請重新查找課程。';resetCheck();if(targetDate.value)lookup();};
      target.onchange=()=>{resetCheck();const c=choices.get(target.value);note.textContent=c?c.swap?'原課程移至 '+c.date+' '+c.start+'；'+c.title+'（'+c.teacher+'）移至 '+slot.date+' '+slot.start+'。':'原課程移至 '+c.date+' '+c.start+'，該節原無課程。':'請選擇可調課課程。';};
      return {element:el('div',{class:'stack'},el('p',{class:'pill'},'固定班級：'+slot.className),bar(field('預計調課日期',targetDate),btn('查找同班課程',lookup)),field('選擇預計調整課程',target),note),selected:()=>choices.get(target.value)};
    }
    function item(slot){
      const old=edit?.items.find(x=>x.key===slot.key),duty=slot.kind==='DUTY';
      const action=pick([['pending','待安排'],['assign',duty?'級務代理':'代課'],...(duty?[]:[['move','調課']])],old?.action||(duty?'assign':'pending'));
      const assigned=old?.action==='assign'?old:null;
      const agent=pick([...people,['__other__','其他（手動輸入）']],isManual(assigned)?'__other__':assigned?.teacher||'','選擇接手人員');
      const externalName=input('text',assigned?.externalName||'',{maxLength:80,placeholder:'輸入代理人員姓名'});
      const externalField=el('div',{class:'stack',hidden:agent.value!=='__other__'},field(duty?'其他級務代理人姓名':'其他代課教師姓名',externalName),el('small',{class:'muted'},duty?'僅登錄級務代理姓名，不建立帳號；由教務代登線下接手確認。':'不必建立帳號；由教務代登線下接手確認，鐘點費依經費計畫計算；日薪須先建立名冊及進用身分。'));
      agent.onchange=()=>{externalField.hidden=agent.value!=='__other__';resetCheck();};
      const move=duty?null:moveEditor(slot,old);
      const content=area(assigned?.content||'',{maxLength:6000,placeholder:'可稍後補填；請交代進度、活動或教材位置'});
      const sub=el('div',{class:'stack'},bar(field(duty?'級務代理教師':'預計代課教師',agent),btn('檢索空堂',()=>work(async()=>{
        const free=await call('available',{id:edit?.id||'',teacher:data.teacher,date:slot.date,start:slot.start,end:slot.end});
        const selected=new Set(fields.filter(f=>f.slot.key!==slot.key&&f.action.value==='assign'&&f.slot.date===slot.date&&
          f.slot.start<slot.end&&slot.start<f.slot.end).map(f=>f.agent.value));
        const options=free.filter(x=>!selected.has(x.id)).map(x=>el('div',{class:'item'},btn(x.name,()=>{agent.value=x.id;agent.onchange();$('dialog').close();})));
        modal('可接手人員',options.length?options:empty('此時段沒有查到可接手的人員。'));
      }))),externalField,field(duty?'級務交代事項':'代課事項',content));
      action.onchange=()=>{sub.hidden=action.value!=='assign';if(move)move.element.hidden=action.value!=='move';attach.hidden=!fields.some(f=>f.slot.kind==='LESSON'&&f.action.value==='assign');resetCheck();};
      fields.push({slot,action,agent,externalName,move,content});
      action.onchange();
      return el('div',{class:'item'},el('p',{class:'summary'},slot.date+' '+slot.start+'–'+slot.end+'　'+slot.className+' '+slot.slot+' '+slot.title),
        bar(field(duty?'級務處理方式':'本節課務處理方式',action)),sub,move?.element);
    }
    const lessonItems=data.slots.filter(x=>x.kind==='LESSON').map(item);
    const dutyItems=data.slots.filter(x=>x.kind==='DUTY').map(item);
    const selection=f=>{
      const key=f.slot.key,action=f.action.value;
      if(action==='assign')return {key,action,teacher:f.agent.value,externalName:f.agent.value==='__other__'?f.externalName.value.trim():'',content:f.content.value};
      const c=f.move?.selected();
      if(action==='move'&&c)return {key,action,targetDate:c.date,targetStart:c.start,targetChoice:c.key==='legacy'?'':c.key};
      return {key,action:'pending'};
    };
    const save=(intent)=>work(async()=>{
      if(data.start!==start.value||data.end!==end.value||data.kind!==kind.value||
        (user.review&&data.teacher!==teacher.value))throw new Error('差假時間、假別或教師已變更，請重新查找受影響課表。');
      if(!mode.value)throw Error('請選擇特殊註記。');
      if(mode.value==='plan'&&(!plan.value||(plan.value==='__other__'&&!otherPlan.value.trim())))throw Error('請選擇支應計畫或填寫其他計畫名稱。');
      if(intent==='submit'){
        if(!notification.value)throw Error('請選擇通知方式。');
        if(fields.some(f=>f.action.value==='pending'))throw Error('請逐節選擇代課、調課或級務代理方式。');
        if(fields.some(f=>f.action.value==='assign'&&f.agent.value==='__other__'&&!f.externalName.value.trim()))throw Error('請輸入其他代理人姓名。');
        if(fields.some(f=>f.action.value==='assign'&&!f.agent.value))throw Error('請選擇每一筆代課或級務代理人員。');
        if(fields.some(f=>f.action.value==='move'&&!f.move?.selected()))throw Error('請先選擇每一筆調課的日期及課程。');
        if(!confirm.checked)throw Error('請勾選送出前檢核。');
      }
      const result=await call('save',{intent,workflow:'guided',confirmed:confirm.checked,id:edit?.id||'',version:edit?.version||0,teacher:data.teacher,kind:data.kind,
        start:data.start,end:data.end,daily:mode.value==='daily',special:{mode:mode.value,...(mode.value==='plan'?{plan:plan.value==='__other__'?'':plan.value,name:plan.value==='__other__'?otherPlan.value.trim():''}:{})},source:source.value,notification:notification.value,
        dailyAgents:dailyAgents.map(x=>({key:x.key,teacher:x.select.value})),
        items:fields.map(selection)});
      S.edit=null;S.prepared=null;if(edit){S.recordId=edit.id;S.tab='record';}else{S.tab='leaves';S.filter='all';}await render();msg(intent==='draft'?'已暫存，尚未正式送出。待完整安排 '+result.readiness.pending+' 筆。':result.readiness.details?'已送出，'+result.readiness.details+' 筆課務明細待補（虛線）。':'已送出，請確認接手人員及教務檢核狀態。');
    });
    const saveActions=bar(btn('暫存草稿',()=>save('draft')),btn('送出課務安排',()=>save('submit'),true));
    const step=(n,title,...content)=>el('section',{class:'stack sep'},el('h3',{},n+'. '+title),...content);
    out.replaceChildren(step(2,'逐節課務安排',lessonItems.length?el('p',{class:'muted'},'共 '+lessonItems.length+' 節受影響課務，請逐節選擇代課或調課。'):empty('這段差勤沒有受影響的授課節次。'),lessonItems.length?attach:null,...lessonItems),
      step(3,'級務處理方式',dutyItems.length?dutyItems:empty('這段差勤沒有受影響的級務。')),
      step(4,'特殊註記',field('特殊註記',mode),data.pay!=='PUBLIC_HOUR'?el('p',{class:'muted'},'此假別依自理規則處理，不納入公費鐘點或日薪。'):!data.eligible.length?el('p',{class:'muted'},'此差勤時數不符合日薪條件，可選一般鐘點或計畫支應。'):null,planFields,dailyFields),
      step(5,'通知方式',field('通知責任',notification)),step(6,'送出前檢核',confirmLabel,saveActions));
    out.oninput=e=>{if(e.target!==confirm)resetCheck();};
    out.onchange=e=>{if(e.target!==confirm)resetCheck();};
  };
  const form=el('form',{class:'fields sep',onsubmit:event=>{
    event.preventDefault();work(async()=>{
      const params=()=>({teacher:user.review?teacher.value:user.id,kind:kind.value,start:start.value,end:end.value});
      const request=params();const data=await call('prepare',request);
      if(JSON.stringify(request)!==JSON.stringify(params()))throw Error('查找期間已變更差勤資料，請重新查找課表。');
      S.prepared={...data,start:request.start,end:request.end,source:source.value};
      fill(S.prepared);
    });
  }},el('h3',{},'1. 選擇假別與差勤時間'),field('假別',kind),user.review?field('請假教師',teacher):null,field('差勤開始',start),field('差勤結束',end),
    field('差勤單號（選填）',source),el('button',{type:'submit',class:'primary'},'查找受影響課表'),
    edit?btn('返回課務檢核',()=>work(async()=>{S.recordId=edit.id;S.edit=null;S.prepared=null;S.tab='record';await render();})):null);
  panel.append(form,out);
  if(prepared){
    const data={...prepared,start:prepared.start||edit?.start,end:prepared.end||edit?.end};
    fill(data);
  }
  return panel;
}
async function payroll(main,historyOnly=false){
  const user=S.data.user;
  const list=await call('batches');
  const start=input('date',S.payStart||S.date.slice(0,7)+'-01',{min:term().start,max:term().end,required:true});
  const end=input('date',S.payEnd||S.date,{min:term().start,max:term().end,required:true});
  const scope=pick([['all','全部計畫及日薪'],...(S.data.plans||[]).map(p=>['hour:'+p.code,p.label]),['daily','日薪代課（獨立核算）']],S.payScope||'all');
  if(start.value<term().start)start.value=term().start;
  const results=el('div',{class:'stack'});
  let generation=0;
  async function preview(fresh=false,teachingSelection){
    if(!start.reportValidity()||!end.reportValidity())return;
    const sequence=++generation;
    fresh=fresh||scope.value!==S.payScope||!S.pay;
    if(fresh){S.picked=[];S.draft='';}
    S.payStart=start.value;S.payEnd=end.value;S.payScope=scope.value;
    const params={start:S.payStart,end:S.payEnd,scope:S.payScope,...(teachingSelection!==undefined?{selectedTeaching:teachingSelection}:!fresh&&S.pay?.selectedTeaching?{selectedTeaching:S.pay.selectedTeaching}:{})};
    let data=await call('preview',{...params,selectedDays:S.picked});
    if(sequence!==generation)return;
    if(fresh){S.picked=data.options.filter(x=>x.ready).map(x=>x.key);if(S.picked.length)data=await call('preview',{...params,selectedDays:S.picked,selectedTeaching:data.selectedTeaching});}
    if(sequence!==generation)return;S.pay=data;
    show();
  }
  const invalidate=()=>{generation++;S.pay=null;S.draft='';S.picked=[];results.replaceChildren();};
  start.onchange=end.onchange=scope.onchange=invalidate;
  function show(){
    const p=S.pay;
    if(!p){results.replaceChildren();return;}
    const checks=p.options.map(o=>{
      const [c,l]=check('納入 '+o.date+' 日薪　'+o.origin+' → '+(o.agent||'待指定'),S.picked.includes(o.key));
      c.disabled=!o.ready;
      c.onchange=()=>{
        if(S.loading){c.checked=S.picked.includes(o.key);return;}
        const previous=[...S.picked],sequence=generation;
        work(async()=>{
          S.picked=c.checked?[...new Set([...S.picked,o.key])]:S.picked.filter(x=>x!==o.key);
          try{await preview();}catch(error){if(generation===sequence+1){S.picked=previous;show();}throw error;}
        });
      };
      return el('div',{class:'item'},l,el('small',{},o.days.map(x=>x.date+' '+x.start+'–'+x.end).join(' ＋ ')));
    });
    const teachingChecks=(p.teachingOptions||[]).map(o=>{
      const [c,l]=check(o.date+' '+o.start+'–'+o.end+'｜'+o.className+' '+o.title+'｜'+o.teacher+'（'+o.category+'）',p.selectedTeaching?.includes(o.key));
      c.disabled=!o.ready||!user.review;
      c.onchange=()=>{
        if(S.loading){c.checked=p.selectedTeaching.includes(o.key);return;}
        const selected=new Set(p.selectedTeaching);if(c.checked)selected.add(o.key);else selected.delete(o.key);
        work(async()=>{try{await preview(false,[...selected]);}catch(error){c.checked=p.selectedTeaching.includes(o.key);throw error;}});
      };
      return el('div',{class:'item'},l,el('small',{class:'muted'},o.planName+'｜'+o.status+(o.rate!==undefined?'｜'+money(o.rate)+' 元／節':'')));
    });
    const lines=[...p.lines];
    const sort=pick([['date','日期'],['agent','代課教師'],['origin','請假教師'],['reason','假別'],['plan','經費計畫']],S.sortPay||'date');
    const tableHost=el('div');
    function draw(){
      S.sortPay=sort.value;
      const sorted=[...lines].sort((a,b)=>String(a[sort.value]||'').localeCompare(String(b[sort.value]||''),'zh-Hant'));
      tableHost.replaceChildren(sorted.length?table(['實際授課／歸屬日','類型／假別','原教師','實際授課／代理教師','支給方式','經費計畫','數量','單價','應支'],
        sorted.map(x=>[x.date,x.reason,x.origin,x.agent+(x.manual?'（手動登錄）':''),x.type==='daily'?'日薪 '+x.month:x.service==='teaching'?'兼課鐘點':'代課鐘點',
          (x.planName||'')+(x.defaultPlan?'（預設）':''),x.quantity,money(x.rate),money(x.amount)])):empty('此區間沒有可納入的代課明細。'));
    }
    sort.onchange=draw;draw();
    const summary=el('p',{class:'summary'},(p.scopeLabel||'全部計畫及日薪')+'　共 '+lines.length+' 筆　應支 '+money(lines.reduce((n,x)=>n+x.amount,0))+' 元');
    const groups=new Map();
    for(const x of lines){const key=x.type==='daily'?'daily':'hour:'+x.plan;const g=groups.get(key)||{label:x.type==='daily'?'日薪代課':x.planName,count:0,amount:0};g.count+=x.quantity;g.amount+=x.amount;groups.set(key,g);}
    const grouped=groups.size?table(['經費計畫／支給方式','節數／日數','應支金額',...(p.scope==='all'?['操作']:[])],[...groups].map(([key,g])=>[g.label,g.count,money(g.amount)+' 元',...(p.scope==='all'?[btn('單獨核算',()=>work(async()=>{scope.value=key;await preview(true);}))]:[])])):null;
    const save=(action,confirmTeaching=false)=>work(async()=>{
      const id=await call(action,{id:S.draft,start:p.start,end:p.end,scope:p.scope||'all',selectedDays:S.picked,selectedTeaching:p.selectedTeaching,confirmTeaching,stamp:p.stamp});
      if(action==='draft'){S.draft=id;await render();msg('已暫存核算批次。');return;}
      S.pay=null;S.draft='';S.picked=[];await render();await showReceipt(id);
      msg('已產生正式憑證，對應課務已鎖定。');
    });
    replace(results,
      p.options.length?el('section',{},el('h3',{},'依結束日選取日薪紀錄'),checks):el('p',{class:'muted'},'此區間沒有待選取的日薪紀錄。'),
      teachingChecks.length?el('details',{class:'item',open:true},el('summary',{},'兼課實際授課核對（已選 '+(p.selectedTeaching?.length||0)+' 節）'),el('p',{class:'muted'},'依已到授課結束時間的計畫課表及調課推算。取消未實際授課的節次；正式鎖定前須確認。'),teachingChecks):null,
      p.pendingPlans?.length?el('section',{class:'stack'},el('h3',{},'待確認的其他計畫（不列入金額）'),el('p',{class:'warning'},'請先建置經費計畫與適用費率，再確認異動單；未確認的節次不會計入任何計畫。'),table(['日期','原教師','節次','填寫計畫','操作'],p.pendingPlans.map(x=>[x.date,x.origin,x.slot,x.name,user.review?btn('確認計畫',()=>work(async()=>{await goRecord(x.id);})):null]))):null,
      p.issues.length?el('div',{class:'warning'},p.issues.map(x=>el('p',{},x))):null,
      lines.some(x=>x.manual)?el('p',{class:'warning'},'手動代課人員依異動單分開核算，不以相同姓名跨單合併。請核對實際身分；匯出 MANUAL- 參照碼僅供本機人工對應。'):null,
      grouped,bar(summary,field('明細排序',sort)),tableHost,
      user.review?bar(btn('暫存',()=>save('draft')),btn('確認匯出並鎖定',()=>{
        const hasTeaching=lines.some(x=>x.service==='teaching'),[verified,verifiedLabel]=check('已依實際授課、調課及補停課紀錄核對所選兼課節次。');
        modal('確認匯出並鎖定',summary.textContent,hasTeaching?verifiedLabel:null,lines.some(x=>x.manual)?el('p',{class:'warning'},'請先核對手動代課人員的實際身分及鐘點費資料。'):null,
          btn('建立正式憑證',()=>{if(hasTeaching&&!verified.checked){msg('請勾選已核對實際授課節次。',true);return;}$('dialog').close();save('final',verified.checked);},true));
      },true)):null);
  }
  if(!historyOnly){main.append(box(el('h2',{},'分計畫核銷'),el('p',{class:'muted'},user.review?
    '可選定單一經費計畫獨立核算、暫存或鎖定；差勤特殊註記所指定的計畫優先於原課表經費。其他計畫須先確認。日薪依代理結束日歸屬，與鐘點費分開。':'可依計畫預覽核算與下載既有憑證。'),el('form',{class:'fields sep',onsubmit:e=>{
      e.preventDefault();work(()=>preview(start.value!==S.payStart||end.value!==S.payEnd||scope.value!==S.payScope));
    }},field('核銷範圍',scope),field('開始日',start),field('結束日',end),el('button',{type:'submit',class:'primary'},'預覽核算')),results));
  show();}
  main.append(box(el('h2',{},historyOnly?'憑證與核銷紀錄':'批次紀錄'),list.length?table(['區間','經費計畫','狀態','時間','備註','操作'],list.map(x=>[
    x.start+' ～ '+x.end,x.scopeLabel||'全部計畫及日薪',{DRAFT:'暫存',FINAL:'已鎖定',VOID:'已作廢'}[x.action],x.at.replace('T',' '),x.note,
    x.action==='DRAFT'&&user.review?btn('載入暫存',()=>work(async()=>{
      const save=await call('receipt',{id:x.id});
      S.draft=x.id;S.picked=save.record.selectedDays||[];S.payScope=save.record.scope||'all';S.payStart=x.start;S.payEnd=x.end;S.pay=await call('preview',{start:x.start,end:x.end,scope:S.payScope,selectedDays:S.picked,selectedTeaching:save.record.selectedTeaching});S.tab='pay';await render();
    })):bar(btn('查看憑證',()=>work(()=>showReceipt(x.id))),
      user.review&&x.action==='FINAL'?btn('解鎖',()=>{
        const reason=area('',{maxLength:180,placeholder:'請說明更正原因'});
        modal('解鎖批次',field('解鎖原因',reason),btn('確認解鎖',()=>work(async()=>{
          await call('unlock',{id:x.id,reason:reason.value});$('dialog').close();S.pay=null;await render();msg('原憑證已作廢，對應課務已解鎖。');
        }),true));
      }):null)
  ])):empty('尚無核算批次。')));
}
async function showReceipt(id){
  const [result,{courseForms,openFormPreview,formWorkbook,downloadBlob}]=await Promise.all([call('receipt',{id}),voucherModule()]);
  const forms=courseForms(result,{demo:isDemo,term:S.term}),title='課務核銷-'+result.record.start+'-'+id.slice(0,8);
  modal('核銷憑證與課務明細',el('p',{},forms.length+' 頁・A4 直式　'+forms.map(x=>x.title).join('、')),
    el('p',{class:'muted'},'依鎖定資料產生。身分證字號、地址、勞退及勞健保金額保留空白；日薪憑證可在預覽填入確認金額或下載 Excel 於本機編修，實領為應領薪資減個人代扣額。'),
    result.record.lines.some(x=>x.manual)?el('p',{class:'warning'},'MANUAL- 開頭為手動代課參照碼，不是校內識別碼。請在本機核對當事人資料。'):null,
    bar(btn('預覽憑證／PDF',()=>{try{openFormPreview(forms,title);}catch(e){msg(e.message,true);}},true),btn('下載可編輯憑證 Excel',()=>{try{downloadBlob(formWorkbook(forms),title+'.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');}catch(e){msg(e.message,true);}}),btn('下載核算明細 Excel',()=>work(async()=>{
      const x=await call('xlsx',{id});
      const data=Uint8Array.from(atob(x.data),v=>v.charCodeAt(0));
      const href=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      const a=el('a',{href,download:x.name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(href),30000);
    }))));
}
async function admin(main,importsOnly=false,plansOnly=false){
  const data=await call('admin'),user=S.data.user;
  const canPerson=user.maintain||user.role==='hr';
  const testTerm=/test$/i.test(S.term),canRoster=canPerson&&!testTerm;
  const list=type=>data.settings.filter(x=>x.type===type);
  const names=new Map(data.people.map(x=>[x.id,x.name]));
  const plans=new Map(list('PLAN').map(x=>[x.code,x.label]));
  const termName=data.semesters.find(x=>x.code===S.term)?.label||S.term;
  const count=(n,label,tone)=>el('div',{'data-tone':tone},el('strong',{},String(n)),label);
  const heading=el('section',{class:'settings-head'},
    el('div',{class:'flex flex-wrap items-center justify-between gap-3'},el('h2',{},importsOnly?'資料匯入':plansOnly?'分計畫課務設定':'人員與系統設定'),el('span',{class:'pill'},termName)),
    el('div',{class:'setup-stats'},count(data.people.length,'人員','rose'),count(data.base.length,'課表節次','jade'),
      count(new Set(list('DAILY').map(x=>x.code)).size,'日薪進用身分','lilac')));
  const sections=importsOnly?[['import','批次匯入','upload','blue']]:plansOnly?[['plans','分計畫課務','settings','blue'],['finance','經費與鐘點費率','wallet','blue']]:[['general','學期與差假','calendar','blue'],['finance','經費與給薪標準','wallet','blue'],
    ['timetable','課表與節次','calendar','blue'],['plans','分計畫課務','settings','blue'],['people','人員','people','blue']].filter(x=>user.role!=='hr'||['finance','people'].includes(x[0]));
  const menu=el('nav',{class:'settings-menu','aria-label':'基本設定分類'});
  const content=el('div');
  main.append(heading,menu,content);
  function draw(section){
    S.adminTab=section;
    for(const b of menu.children)b.setAttribute('aria-current',b.dataset.section===section);
    if(section==='general')replace(content,...general());
    if(section==='finance')replace(content,...finance());
    if(section==='timetable')replace(content,...timetable());
    if(section==='plans')content.replaceChildren(planEditor());
    if(section==='import'){
      const cards=[];if(canRoster)cards.push(adminCard('1. 匯入人員名冊',null,rosterUpload(user.role)));
      if(!testTerm&&S.term===S.data.current&&['director','principal'].includes(user.role))cards.push(adminCard('2. 教師校內帳號',null,schoolAccountPanel()),adminCard('行政 Email 帳號（選用）',null,accountUpload()));
      if(user.maintain)cards.push(adminCard('3. 原始課表／級務匯入',null,baseDirect(),baseUpload(data,list('PERIOD'))));
      if(testTerm)cards.unshift(box(el('p',{},'測試學期只能匯入本學期課表及設定，不可異動共用人員或帳號。')));
      if(!cards.length)cards.push(empty('目前學期及角色沒有可匯入項目。'));
      content.replaceChildren(...cards);
    }
    if(section==='people')content.replaceChildren(...[
      adminCard('人員名冊',canRoster?btn('新增人員',()=>personEditor({}),true):null,canRoster?rosterUpload(user.role):null,
        table(['姓名','角色','校內','教師證','進用身分','職務','導師','啟用',...(canRoster?['操作']:[])],
          data.people.map(x=>[x.name,roles[x.role]||x.role,x.internal,x.certified,x.grade,x.position,x.homeroom,x.active,
            ...(canRoster?[btn('編修',()=>personEditor(x))]:[])]))),!testTerm&&S.term===S.data.current&&['director','principal'].includes(user.role)?adminCard('教師校內帳號',null,schoolAccountPanel(),el('details',{},el('summary',{},'行政 Email 帳號'),accountUpload())):null].filter(Boolean));
  }
  for(const [id,label,icon,tone] of sections){
    const b=tabButton(label,icon,tone,()=>draw(id));b.dataset.section=id;menu.append(b);
  }
  const blank=()=>el('span',{class:'empty-value'},'待填');
  const amt=x=>x===''||missing(x)?blank():money(x)+' 元';
  const days=weekdays;
  const text=(hint,props={})=>({type:'text',placeholder:hint,...props});
  const moneyField=(hint,optional=false)=>({type:'number',placeholder:hint,min:0,max:999999999,step:1,required:!optional});
  const choice=options=>({options});
  const date={type:'date'};
  const timeField={type:'time',min:'07:50',max:'16:00'};
  const docScope=x=>x.term?'本學期':'各學期共用';
  const validity=x=>x.from?x.from+' ～ '+(x.until||'無截止日'):'既有預設';
  const action=(label,fn)=>canPerson?btn(label,fn):null;
  const rowAction=(fn)=>canPerson?btn('編修',fn):null;
  const makeTable=(headers,rows)=>table([...headers,...(canPerson?['操作']:[])],rows.map(r=>canPerson?r:r.slice(0,-1)));
  const tiles=(...cards)=>el('div',{class:'grid gap-4 settings-grid'},cards);
  const save=async(rows,message)=>{
    await call('saveSettings',{rows});$('dialog').close();await init();msg(message||'已儲存設定。');
  };
  function formDialog(title,fields,submit){
    const form=el('form',{class:'setting-form'});
    const nodes=new Map();
    for(const [key,label,spec,value] of fields){
      const node=spec.options?pick(spec.options,String(value??'')):input(spec.type||'text',value??'',
        {maxLength:250,required:true,...spec});
      if(spec.options){node.required=true;node.disabled=!!spec.disabled;}
      nodes.set(key,node);
      form.append(field(label,node));
    }
    const button=el('button',{type:'submit',class:'primary'},'儲存設定');
    const content=el('div',{class:'setting-form'},el('div',{class:'grid gap-4 setting-fields'},[...form.children]),button);
    form.append(content);
    form.onsubmit=e=>{
      e.preventDefault();
      work(()=>submit(Object.fromEntries([...nodes].map(([key,node])=>[key,node.value]))),button);
    };
    modal(title,form);
  }
  function editSetting(type,x={}){
    const planOptions=[...plans].map(([k,v])=>[k,v]);
    const scopes=choice(testTerm?[['term','僅測試學期']]:[['term','僅本學期'],['shared','各學期共用']]);
    const fields={
      SEMESTER:[['code','學期代碼',text('115-1 或 115test',{pattern:'[0-9]{3}(?:-[12]|test)',readOnly:!!x.code}),x.code],
        ['label','顯示名稱',text('115學年度第1學期',{required:false}),x.label],
        ['a','開始日期',date,x.a],['b','結束日期',date,x.b],
        ['c','是否啟用',choice([['否','否'],['是','是，切換為目前學期']]),/^(是|true|1|y)$/i.test(x.c)?'是':'否']],
      LEAVE:[['label','假別名稱',text('公假（課務排代）'),x.label],
        ['a','課務處理',choice([['PUBLIC_HOUR','課務排代'],['PRIVATE_HOUR','課務自理']]),x.a||'PUBLIC_HOUR']],
      PLAN:[['label','經費計畫名稱',text('500169-數位學習'),x.label]],
      RATE:[['code','經費計畫',{...choice(planOptions),disabled:!!x.code},x.code||'DEFAULT'],['a','每節鐘點費（元）',moneyField('400'),x.a]],
      HOMEROOM:[['a','每月導師費（元）',moneyField('3000'),x.a]],
      PRINT:[['label','清冊第一行',text('澎湖縣湖西鄉隘門國民小學'),x.label],
        ['a','清冊第二行',text('印領清冊'),x.a]],
      DAILY:[['code','進用身分代碼',text('例如 DAILY-A',{readOnly:!!x.code}),x.code],['label','進用身分名稱',text('例如 外聘合格代課教師'),x.label],['a','每月本俸（元）',moneyField('例如 30000'),x.a],['b','每月學術研究費（元）',moneyField('例如 20000'),x.b]],
      SALARY:[['code','薪點',text('330',{type:'number',min:10,max:9999,step:1,readOnly:!!x.code}),x.code],
        ['c','薪級',text('19',{type:'number',min:1,max:99,step:1,required:false}),x.c],
        ['a','本俸（元）',moneyField('例如 30000',true),x.a],['b','學術研究費（元）',moneyField('例如 20000',true),x.b]],
      PERIOD:[['code','節次',{...choice(Array.from({length:7},(_,i)=>[String(i+1),'第 '+(i+1)+' 節'])),disabled:!!x.code},x.code||'1'],
        ['a','開始時間',timeField,x.a],['b','結束時間',timeField,x.b]]
    }[type];
    const dated=['SALARY','RATE','DAILY'].includes(type);
    if(dated)fields.push(
      ['from','生效日期',{...date,readOnly:!!x.from,required:!!x.from||!x.code||!x.a},x.from],
      ['until','截止日期（可留空）',{...date,required:false},x.until]);
    const title={SEMESTER:'學期',LEAVE:'假別',PLAN:'經費計畫',RATE:'鐘點費率',
      HOMEROOM:'導師費',PRINT:'憑證表頭',SALARY:'舊薪級（歷史）',DAILY:'日薪進用身分',PERIOD:'節次時間'}[type];
    if(type!=='SEMESTER'){
      const sharedDefault=['LEAVE','HOMEROOM','PRINT','DAILY'].includes(type);
      fields.push(['scope','適用範圍',{...scopes,disabled:dated&&!!x.from},
        testTerm?'term':x.code?(x.term?'term':'shared'):sharedDefault?'shared':'term']);
    }
    formDialog(title,fields,values=>{
      const {scope,...v}=values;
      const record={type,term:type==='SEMESTER'||(!testTerm&&scope==='shared')?'':S.term,code:x.code||'',label:x.label||'',a:x.a||'',
        b:x.b||'',c:x.c||'',note:x.note||'',...v};
      if(type==='SEMESTER'&&!v.label)record.label=v.code.replace(/-(\d)$/,'學年度第$1學期');
      if(type==='LEAVE'||type==='PLAN')record.code=x.code||(type==='LEAVE'?'假別-':'計畫-')+v.label.replace(/[|]/g,'／');
      if(type==='RATE')record.label=plans.get(v.code)||'鐘點費率';
      if(type==='HOMEROOM'||type==='PRINT')record.code='DEFAULT';
      if(type==='HOMEROOM')record.label='導師費';
      if(type==='SALARY')record.label=v.c?'第'+v.c+'級':v.code+'薪點';
      if(type==='PERIOD')record.label='第'+v.code+'節';
      return save([record]);
    });
  }
  function general(){
    const sem=adminCard('學期',canPerson?btn('新增學期',()=>editSetting('SEMESTER'),true):null,makeTable(['學期代碼','學期名稱','日期範圍','狀態'],
      data.semesters.map(x=>[x.code,x.label,x.a+' 至 '+x.b,x.code===S.data.current?'使用中':'備用',rowAction(()=>editSetting('SEMESTER',x))])));
    const leave=adminCard('假別與課務處理',action('新增假別',()=>editSetting('LEAVE')),
      makeTable(['假別','排課方式','範圍'],list('LEAVE').map(x=>[
        x.label,x.a==='PUBLIC_HOUR'?'課務排代':'課務自理',docScope(x),rowAction(()=>editSetting('LEAVE',x))])));
    const extra=calendarAdjustmentCard(list('DAY').filter(x=>term().start<=x.code&&x.code<=term().end).sort((a,b)=>a.code.localeCompare(b.code)).map(x=>({date:x.code,mode:x.a,label:x.label,note:x.note})));
    return [tiles(sem,extra),leave];
  }
  function finance(){
    const comp=adminCard('經費與鐘點費',user.maintain?bar(btn('新增經費',()=>editSetting('PLAN')),
      btn('新增鐘點費率',()=>editSetting('RATE'),true)):null,
      el('p',{class:'panel-note'},'依代課日期採用有效費率。新費率生效前，可在舊費率設定截止日期。'),
      makeTable(['經費計畫','每節鐘點費','有效期間','範圍'],list('PLAN').flatMap(x=>{
        const rates=list('RATE').filter(r=>r.code===x.code);
        return (rates.length?rates:[{code:x.code,term:x.term}]).map((rate,i)=>[
          x.label,amt(rate.a),validity(rate),docScope(rate),user.maintain?bar(
            i===0?btn('名稱',()=>editSetting('PLAN',x)):null,btn(rate.a?'編修費率':'設定費率',()=>editSetting('RATE',rate))):null]);
      })));
    const home=list('HOMEROOM')[0],print=list('PRINT')[0];
    const other=adminCard('導師費與清冊',null,
      makeTable(['設定項目','內容'],[['每月導師費',amt(home?.a),rowAction(()=>editSetting('HOMEROOM',home))],
        ['憑證表頭',[print?.label,print?.a].filter(Boolean).join(' ／ ')||blank(),user.maintain?rowAction(()=>editSetting('PRINT',print)):null]]));
    const dailyHead=['進用身分代碼','名稱','本俸','學術研究費','生效日','截止日'];
    const dailyUpload=uploadPanel('匯入給薪 CSV','.csv,.tsv','請使用下載範本欄位。金額為實際支給標準，未經確認的示例不可當成正式金額。',async(file,host)=>{
      const [head,...values]=plainTable(decoded(new Uint8Array(await file.arrayBuffer())));
      if(head?.join('|')!==dailyHead.join('|')||!values.length||values.some(r=>r.length!==6))throw Error('請依六欄範本填寫。');
      const records=values.map(([code,label,a,b,from,until])=>({type:'DAILY',term:testTerm?S.term:'',code,label,a,b,from,until}));
      host.replaceChildren(table(dailyHead,values),btn('確認匯入 '+records.length+' 筆',()=>work(()=>save(records)),true));
    },btn('下載給薪 CSV 範本',()=>downloadCsv('日薪進用身分範本.csv',[dailyHead])));
    const dailyCard=adminCard('日薪代課給薪標準',action('新增進用身分',()=>editSetting('DAILY')),el('p',{class:'panel-note'},'直接輸入適用進用身分的本俸與學術研究費。系統依歸屬月份實際天數，單日四捨五入後加總。'),dailyUpload,makeTable(['身分代碼','名稱','本俸','學術研究費','有效期間','範圍'],list('DAILY').map(x=>[x.code,x.label,amt(x.a),amt(x.b),validity(x),docScope(x),rowAction(()=>editSetting('DAILY',x))])));
    const salary=adminCard('歷史薪級表（僅匯入留存，不參與新日薪計算）',action('新增薪點',()=>editSetting('SALARY')),
      canPerson?salaryUpload():null,makeTable(['薪級','薪點','本俸','學術研究費','有效期間','範圍'],
        [...list('SALARY')].sort((a,b)=>Number(b.code)-Number(a.code)).map(x=>[
          x.c?'第 '+x.c+' 級':'—',x.code,amt(x.a),amt(x.b),validity(x),docScope(x),rowAction(()=>editSetting('SALARY',x))])));
    return [tiles(comp,other),dailyCard,el('details',{class:'card'},el('summary',{},'歷史薪級表匯入（選用）'),salary)];
  }
  function planEditor(){
    const lessons=data.base.filter(x=>x.kind==='LESSON'),unique=a=>[...new Set(a.filter(x=>!missing(x)))];
    const opts=(values,lookup=x=>x)=>[['','全部'],...unique(values).map(x=>[x,lookup(x)])];
    const teacher=pick(opts(lessons.map(x=>x.teacher),id=>names.get(id)||id)),cls=pick(opts(lessons.map(x=>x.className))),subject=pick(opts(lessons.map(x=>x.title)).sort((a,b)=>a[0]===''?-1:b[0]===''?1:a[1].localeCompare(b[1],'zh-TW'))),
      weekday=pick([['','全部'],...days.map((d,i)=>[String(i+1),d])]),current=pick([['','全部'],...[...plans].map(([k,v])=>[k,v])]);
    const target=pick([['','選擇新經費計畫'],...[...plans].map(([k,v])=>[k,v])]),host=el('div'),counter=el('p',{class:'muted'}),selected=new Map();
    let visible=[];
    const refreshCount=()=>{counter.textContent='符合 '+visible.length+' 筆，已選 '+selected.size+' 筆。僅修改所選授課節次的經費。';};
    const draw=()=>{
      selected.clear();visible=lessons.filter(x=>(!teacher.value||x.teacher===teacher.value)&&(!cls.value||x.className===cls.value)&&(!subject.value||x.title===subject.value)&&(!weekday.value||x.weekday===weekday.value)&&(!current.value||(x.plan||'DEFAULT')===current.value));
      const checkboxes=[];
      host.replaceChildren(visible.length?el('div',{class:'import-preview'},table(['選擇','星期','班級','節次／時間','科目','授課教師','目前經費計畫'],visible.map(x=>{
        const [c,l]=check('選取',false);checkboxes.push([c,x]);c.onchange=()=>{if(c.checked)selected.set(x.id,x);else selected.delete(x.id);refreshCount();};
        return [l,days[Number(x.weekday)-1],x.className,x.slot+' '+x.start+'–'+x.end,x.title,names.get(x.teacher)||'待對應',plans.get(x.plan||'DEFAULT')||'待設定'];
      }))):empty('沒有符合條件的授課節次。'));
      host.prepend(bar(btn('全選符合條件',()=>{for(const [c,x] of checkboxes){c.checked=true;selected.set(x.id,x);}refreshCount();}),btn('取消全選',()=>{for(const [c] of checkboxes)c.checked=false;selected.clear();refreshCount();})));
      refreshCount();
    };
    for(const f of [teacher,cls,subject,weekday,current])f.onchange=draw;
    const apply=btn('批次指定經費計畫',()=>{
      if(!target.value||!selected.size){msg('請選取授課節次及新經費計畫。',true);return;}
      const rows=[...selected.values()].map(x=>({id:x.id,expected:x.plan||'DEFAULT'})),plan=target.value;
      modal('確認課務經費設定',el('p',{},'將 '+rows.length+' 筆授課指定為「'+plans.get(plan)+'」。'),el('p',{class:'muted'},'只更改本學期週課表經費；既有差勤紀錄與已鎖定清冊不追溯改動。已送出但未核銷的代課，可在課務與交接紀錄單獨調整。'),btn('確認儲存',()=>work(async()=>{
        const n=await call('setBasePlans',{rows,plan});$('dialog').close();S.pay=null;await init();msg('已更新 '+n+' 筆授課經費計畫。');
      }),true));
    },true);
    draw();
    return adminCard('課表分計畫設定',bar(btn('新增經費計畫',()=>editSetting('PLAN')),btn('新增鐘點費率',()=>editSetting('RATE'))),
      el('p',{class:'panel-note'},'依教師、班級、科目或星期篩選授課，再批次設定經費計畫。級務不計鐘點費；日薪另依給薪標準。'),
      el('div',{class:'fields'},field('教師',teacher),field('班級',cls),field('科目',subject),field('星期',weekday),field('目前計畫',current)),
      bar(field('新經費計畫',target),apply),counter,host);
  }
  function timetable(){
    const periods=list('PERIOD').sort((a,b)=>Number(a.code)-Number(b.code));
    const periodCard=adminCard('節次時間',action('新增節次時間',()=>editSetting('PERIOD')),
      el('p',{class:'panel-note'},'校務系統總課表只有節次。匯入前請設定各節的實際起訖時間。'),
      periods.length?makeTable(['節次','開始','結束','範圍'],periods.map(x=>[
        x.label,x.a,x.b,docScope(x),rowAction(()=>editSetting('PERIOD',x))])):empty('尚未設定節次時間。'));
    const base=adminCard('學期總課表',null,user.maintain?baseDirect():null,user.maintain?baseUpload(data,periods):null,
      data.base.length?table(['星期','班級','節次','時間','科目或級務','教師','經費計畫'],
        data.base.map(x=>[days[Number(x.weekday)-1],x.className,x.slot,x.start+'–'+x.end,x.title,names.get(x.teacher)||'待對應',
        plans.get(x.plan||'DEFAULT')||'待設定'])):empty('本學期尚未匯入課表。'));
    return [periodCard,base];
  }
  function salaryUpload(){
    function preview(rows,host,reference=false){
      const scope=pick([['term','僅本學期'],['shared','各學期共用']],reference?'shared':'term');
      const from=input('date',reference?'2025-01-01':'',{required:true});
      const until=input('date',reference?'2026-06-30':'');
      const submit=el('button',{type:'submit',class:'primary'},'確認匯入 '+rows.length+' 筆');
      const form=el('form',{class:'stack',onsubmit:e=>{
        e.preventDefault();work(async()=>{
          const n=await call('importSalary',{rows,scope:scope.value,from:from.value,until:until.value});
          await init();msg('已儲存 '+n+' 筆薪級設定。');
        },submit);
      }},bar(el('strong',{},rows.length+' 筆薪點'),field('適用範圍',scope),field('生效日期',from),field('截止日期（可留空）',until)),
      el('p',{class:'panel-note'},reference?'採 114 年本俸及教育部教師學術研究加給級距。請核對適用期間後再匯入。':
        '同一期別、同薪點若已有金額，來源空白欄會沿用該筆金額。'),
      el('div',{class:'import-preview'},table(['薪級','薪點','本俸','學術研究費'],
        rows.map(x=>[x.grade||'—',x.point,amt(x.base),amt(x.research)]))),bar(submit));
      host.replaceChildren(form);
    }
    const upload=uploadPanel('匯入教師薪級', '.doc,.docx,.csv,.tsv,.txt',
      '可上傳 Word 薪級對照表，或使用「薪級、薪點、本俸、學術研究費」欄的 CSV。',async(file,host)=>{
        builtIn.replaceChildren();preview(await salaryFile(file),host);
      });
    const builtIn=el('div',{class:'stack mt-3'});
    upload.append(bar(btn('載入 114 年中小學教師待遇範例',()=>{
      upload.querySelector('.stack').replaceChildren();
      preview(salaryGuide.map(([point,base],i)=>({grade:String(i+4),point:String(point),
        base:String(base),research:String(research114(point))})),builtIn,true);
    }),btn('下載 114 年薪級範例 CSV',()=>downloadCsv('隘門國小-114年教師薪級範例.csv',[
      ['薪級','薪點','本俸','學術研究費'],...salaryGuide.map(([point,base],i)=>[i+4,point,base,research114(point)])
    ]))),builtIn);
    return upload;
  }
  function personEditor(x){
    const yes=v=>/^(TRUE|1|是|Y)$/i.test(v||'');
    const id=input('text',x.id||'',{readOnly:!!x.id,maxLength:64});
    const name=input('text',x.name||'',{maxLength:200});
    const phone=input('hidden','');
    const role=pick(Object.entries(roles),x.role||'teacher');
    const grade=pick([...new Map([...list('DAILY').map(r=>[r.code,r.label]),...(x.grade?[[x.grade,x.grade+'（既有）']]:[])]).entries()],x.grade||'','外聘日薪身分（校內不需）');
    const position=input('text',x.position||'',{placeholder:'科任教師'});
    const [internal,i]=check('校內教師',x.id?yes(x.internal):true);
    const [certified,cert]=check('具教師證',yes(x.certified));
    const [homeroom,h]=check('導師',yes(x.homeroom));
    const [active,a]=check('啟用',x.id?yes(x.active):true);

    role.disabled=!['director','principal'].includes(user.role);
    modal(x.id?'編修人員':'新增人員',bar(field('校內個人 ID',id),field('姓名',name),field('角色',role),field('日薪進用身分',grade),field('職務',position)),bar(i,cert,h,a),el('p',{class:'muted'},'登入帳號由 Supabase Auth 管理；校內人員無需設定日薪進用身分。'),btn('儲存',()=>work(async()=>{
      await call('savePerson',{person:{id:id.value,name:name.value,phone:phone.value,role:role.value,
        grade:grade.value,position:position.value,internal:internal.checked,certified:certified.checked,
        homeroom:homeroom.checked,active:active.checked}});
      $('dialog').close();await init();msg('已儲存人員。');
    }),true));
  }
  draw(sections.some(x=>x[0]===S.adminTab)?S.adminTab:sections[0][0]);
}
function showPasswordSetup(){
  if(hasPasswordSetup&&app){
    const pass=input('password','',{required:true,minLength:12,maxLength:128,autocomplete:'new-password'});
    const again=input('password','',{required:true,minLength:12,maxLength:128,autocomplete:'new-password'});
    const submit=el('button',{type:'submit',class:'primary'},'設定密碼');
    const feedback=el('p',{role:'alert',class:'muted'});
    modal('設定個人密碼',el('p',{class:'muted'},'請自行設定至少 12 個字元的密碼，不要分享邀請或重設連結。'),el('form',{class:'stack',onsubmit:async e=>{e.preventDefault();if(pass.value!==again.value){feedback.textContent='兩次密碼不一致。';return;}submit.disabled=true;feedback.textContent='正在設定密碼…';try{const result=await call('setupPassword',{password:pass.value});pass.value='';again.value='';$('dialog').close();if(result.signedIn){S.term='';S.tab='home';try{await init();msg('密碼已設定，登入成功。');}catch(error){await call('logout');try{await returnToEntry();}catch{}msg('密碼已設定，但無法載入校務權限：'+error.message,true);}}else{try{await init();}catch{}msg('密碼已設定，請使用新密碼登入。');}}catch(error){feedback.textContent=error.message;}finally{submit.disabled=false;}}},field('新密碼',pass),field('再次輸入密碼',again),feedback,submit));
  }
}
// The callback does not depend on a successful timetable/network load.
if(hasPasswordSetup&&app)showPasswordSetup();
work(async()=>{try{await init();}catch(error){entryFallback();throw error;}if(invalidPasswordCallback)msg('這個驗證連結已失效或使用過，請輸入電子郵件後按「忘記密碼」取得新連結。',true);});
