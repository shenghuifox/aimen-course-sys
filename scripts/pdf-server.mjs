// Private office-side renderer. Run on the computer performing payroll; do not expose on LAN/Internet.
import http from 'node:http';
import {readFile,mkdtemp,writeFile,rm,stat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {reportDocument,validateExactForm} from '../voucher.mjs';
const here=fileURLToPath(new URL('.',import.meta.url));
const fontPath=resolve(process.env.AIMEN_KAI_FONT||join(here,'../../reference-local/edukai-5.1_20251208.ttf'));
const chrome=[process.env.AIMEN_CHROME,join(process.env.ProgramFiles||'C:\\Program Files','Google/Chrome/Application/chrome.exe'),join(process.env['ProgramFiles(x86)']||'C:\\Program Files (x86)','Microsoft/Edge/Application/msedge.exe'),'/usr/bin/chromium','/usr/bin/google-chrome'].find(p=>p&&existsSync(p));
if(!chrome)throw Error('找不到 Chrome 或 Edge。請設定 AIMEN_CHROME 執行檔位置。');
const font=await readFile(fontPath);if(font.readUInt32BE(0)!==0x00010000||font.length>40e6)throw Error('需提供完整官方 edukai-5.1_20251208.ttf 網頁字型。');
const fontUri='data:font/ttf;base64,'+font.toString('base64');
const key=randomBytes(12).toString('base64url'),keyBuffer=Buffer.from(key);const run=promisify(execFile);
const origins=new Set(['https://shenghuifox.github.io','http://127.0.0.1:4173','http://127.0.0.1:4174','http://localhost:4173','http://localhost:4174']);
function validate(obj){if(!obj||!Array.isArray(obj.forms)||obj.forms.length<1||obj.forms.length>200)throw Error('憑證頁數無效。');let cells=0;const kinds=new Set(['','heading','small','note','head','number','warning']);for(const form of obj.forms){if(form.layout){if(!validateExactForm(form))throw Error('憑證欄位資料無效。');cells+=Object.keys(form.values).length;if(cells>30000)throw Error('憑證資料過大。');continue;}if(!Array.isArray(form.rows)||form.rows.length<1||form.rows.length>180||typeof form.title!=='string'||form.title.length>150)throw Error('憑證格式無效。');for(const r of form.rows){if(!Array.isArray(r.cells)||r.cells.length>12||!Number.isFinite(r.h)||r.h<4||r.h>50||r.cells.reduce((n,c)=>n+Number(c.span),0)!==12)throw Error('憑證列格式無效。');for(const c of r.cells){if(!Number.isInteger(c.span)||c.span<1||c.span>12||!kinds.has(c.kind)||!((typeof c.v==='number'&&Number.isFinite(c.v))||(typeof c.v==='string'&&c.v.length<=6000)))throw Error('憑證欄格式無效。');if(++cells>30000)throw Error('憑證資料過大。');}}}return obj.forms;}
let busy=false;
const server=http.createServer(async(req,res)=>{
 const origin=req.headers.origin||'';const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Access-Control-Allow-Origin':origins.has(origin)?origin:'null','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type,X-Aimen-Print-Key','Access-Control-Allow-Private-Network':'true','Vary':'Origin'};
 const send=(status,body,type='text/plain; charset=utf-8')=>{res.writeHead(status,{...headers,'Content-Type':type});res.end(body);};
 if(req.url!=='/pdf'||!origins.has(origin))return send(403,'僅開放已授權校務網站。');if(req.method==='OPTIONS')return send(204,'');
 const given=Buffer.from(String(req.headers['x-aimen-print-key']||''));if(req.method!=='POST'||given.length!==keyBuffer.length||!timingSafeEqual(given,keyBuffer))return send(403,'本機配對碼不正確。');if(busy)return send(429,'另一份文件正在處理，請稍後重試。');
 busy=true;let dir;try{let total=0;const parts=[];for await(const chunk of req){total+=chunk.length;if(total>2e6)throw Error('請求超過 2 MB。');parts.push(chunk);}const forms=validate(JSON.parse(Buffer.concat(parts).toString('utf8')));const root=resolve(tmpdir());dir=await mkdtemp(join(root,'aimen-private-pdf-'));const html=join(dir,'report.html'),pdf=join(dir,'report.pdf');const content=reportDocument(forms,{font:fontUri,title:'隘門國小核銷憑證'}).replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; font-src data:; base-uri \'none\'; form-action \'none\'">');await writeFile(html,content,{mode:0o600});
 await run(chrome,['--headless','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-sync','--disable-extensions','--disable-breakpad','--no-pdf-header-footer','--virtual-time-budget=10000','--user-data-dir='+join(dir,'profile'),'--print-to-pdf='+pdf,pathToFileURL(html).href],{timeout:60000,windowsHide:true,maxBuffer:1000000});
 const data=await readFile(pdf);if(data.length<1000||data.subarray(0,5).toString()!=='%PDF-')throw Error('PDF 轉檔結果無效。');return send(200,data,'application/pdf');
 }catch(error){return send(400,/^[\p{Script=Han}]/u.test(error.message)?error.message:'PDF 轉檔失敗，請確認 Chrome 與教育部楷書字型。');}finally{busy=false;if(dir){const rel=relative(resolve(tmpdir()),dir);if(rel.startsWith('aimen-private-pdf-')&&!rel.includes('..'))await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(()=>{});}}
});
server.listen(4178,'127.0.0.1',()=>{console.log('隘門國小 本機 PDF 轉檔服務（限目前電腦）');console.log('配對碼：'+key);console.log('請勿分享配對碼。關閉視窗即停止服務；資料不寫入校務資料庫。');});
