import test from 'node:test';
import assert from 'node:assert/strict';
import {clubForms,courseForms,reportDocument,formWorkbook,validateExactForm,dailyVoucherWithInsurance} from '../voucher.mjs';
import {courseDetailForms} from '../voucher.mjs';
const snapshot={club:{name:'測試足球',plan_name:'測試計畫',kind:'社團'},start_date:'2026-12-01',end_date:'2026-12-04',total:800,units:2,teachers:[{teacher_id:'fake',name:'測試老師',units:2,rate:400,amount:800}],rows:[{teacher_id:'fake',rate:400,units:2,starts_at:'2026-12-04T07:00:00Z',ends_at:'2026-12-04T08:20:00Z',summary:'<script>假的</script>'}]};
const course={batch:{action:'FINAL'},record:{header:['隘門國小','印領清冊'],start:'2026-12-01',end:'2026-12-04',lines:[{type:'hour',plan:'P',planName:'測試計畫',agent:'測試鐘點',id:'A',date:'2026-12-01',quantity:1,rate:400,amount:400,detail:[{date:'2026-12-01',start:'08:00',end:'08:40',className:'三甲',slot:'第1節',title:'數學',original:'原教師',reason:'公假',agent:'測試鐘點'}]},{type:'daily',id:'B',agent:'測試日薪',month:'2026-12',base:30000,research:20000,homeroom:0,quantity:1,rate:1613,amount:1613,parts:[{date:'2026-12-02',start:'08:00',end:'16:00'}]}]}};
const valid=forms=>{for(const f of forms){if(f.layout)assert.ok(validateExactForm(f),f.title);else for(const r of f.rows)assert.equal(r.cells.reduce((n,c)=>n+c.span,0),12,f.title);}assert.deepEqual(Array.from(formWorkbook(forms).slice(0,4)),[80,75,3,4]);};
test('社團單一憑證：動支、個人領款、支出明細、課程表；甲方資料皆跳脫',()=>{const forms=clubForms({...snapshot,teachers:[{...snapshot.teachers[0],name:'<script>假的</script>'}]},{demo:true});valid(forms);const html=reportDocument(forms);for(const word of ['申請單暨黏貼憑證用紙','身份證字號','鐘點費支出明細表','課程表','試用資料','@page{size:A4 portrait','AimenKai'])assert.ok(html.includes(word));assert.ok(!html.includes('<script>假的</script>'));assert.ok(html.includes('&lt;script&gt;假的&lt;/script&gt;'));});
test('課後班使用整批印領清冊；課務分經費與日薪，代扣不虛構',()=>{const after=clubForms({...snapshot,club:{...snapshot.club,kind:'課後班'}});valid(after);const ah=reportDocument(after);assert.match(ah,/鐘點費印領清冊/);assert.doesNotMatch(ah,/身份證字號/);const forms=courseForms(course,{term:'115test'});valid(forms);const html=reportDocument(forms);for(const word of ['薪津支出明細表','勞保自付','健保自付','實領金額','1613','測試資料','鐘點費印領清冊','代課明細'])assert.ok(html.includes(word),word);assert.ok(forms.some(f=>f.title.includes('日薪')));assert.match(reportDocument(courseForms({...course,batch:{action:'VOID'}})),/已作廢/);});
test('手動代課核銷憑證保留真實填寫姓名及手動登錄標記',()=>{
 const line={...course.record.lines[0],id:'MANUAL-fake',agent:'手動測試代理',manual:true,detail:course.record.lines[0].detail.map(d=>({...d,agent:'手動測試代理'}))};
 const forms=courseForms({...course,record:{...course.record,lines:[line]}});valid(forms);const html=reportDocument(forms);assert.match(html,/手動測試代理/);assert.match(html,/手動登錄/);assert.match(html,/手動測試代理（手動）/);
});

test('大量鐘點日期分頁不重複核銷金額，且每頁列高預留 A4 空間',()=>{
 const teachers=Array.from({length:20},(_,i)=>({teacher_id:'t'+i,name:'教師'+i,units:30,rate:400,amount:12000}));
 const rows=teachers.flatMap(t=>Array.from({length:30},(_,i)=>({teacher_id:t.teacher_id,rate:400,units:1,starts_at:new Date(Date.UTC(2026,11,i+1,7)).toISOString(),ends_at:new Date(Date.UTC(2026,11,i+1,8)).toISOString()})));
 const fs=clubForms({...snapshot,club:{...snapshot.club,kind:'課後班'},teachers,rows,total:240000,units:600});valid(fs);
 assert.ok(fs.length>1);assert.ok(fs.every(f=>f.layout==='roster'));
 const amounts=fs.flatMap(f=>Array.from({length:7},(_,i)=>f.values['G'+(i+19)])).filter(x=>typeof x==='number');assert.equal(fs.reduce((n,f)=>n+f.values.G26,0),240000);
 assert.equal(amounts.length,20);assert.equal(amounts.reduce((a,b)=>a+b,0),240000);
});

test('使用教育部原始 TTF 與正確來源標示',()=>{const forms=clubForms(snapshot);const html=reportDocument(forms);assert.match(html,/edukai-5\.1_20251208\.ttf/);assert.match(html,/format\('truetype'\)/);assert.match(html,/中華民國教育部標準楷書 5\.1/);assert.match(new TextDecoder().decode(formWorkbook(forms)),/TW-MOE-Std-Kai/);assert.match(new TextDecoder().decode(formWorkbook(forms)),/中華民國教育部標準楷書/);});
test('調課單與代課明細 A4：原／新時段、通知責任、未補明細及簽章',()=>{
 const slot={date:'2026-12-04',start:'08:40',end:'09:20',className:'三年甲班',slot:'第1節',title:'英語',kind:'LESSON'};
 const records=[{name:'測試老師',start:'2026-12-04T08:00',end:'2026-12-04T13:00',kind:'公假',source:'測試單號',version:1,notification:{by:'office',done:false},items:[{slot,action:'move',targetDate:'2026-12-07',targetStart:'10:30',targetEnd:'11:10',checked:true},{slot:{...slot,slot:'第2節'},action:'assign',agent:'測試代課',content:'',checked:false},{slot:{...slot,slot:'午餐',kind:'DUTY',title:'午餐照顧'},action:'assign',agent:'外部測試代理',manualDuty:true,externalName:'外部測試代理',content:'午餐照顧',checked:true}],dailyAgents:[]}];
 const forms=courseDetailForms({term:'115test',records});valid(forms);
 const html=reportDocument(forms);for(const label of ['課務異動／調課明細單','115/12/7 10:30','委由教務組通知（待通知）','待補填','原授課教師簽章','測試資料','外部測試代理','（手動登錄）'])assert.ok(html.includes(label),label);
 assert.ok(forms.every(f=>f.rows.reduce((n,r)=>n+r.h,0)<265));
});

test('原始格線模板尺寸與自動資料代入，未知個資和扣款留白',()=>{const sf=clubForms(snapshot)[0],rf=clubForms({...snapshot,club:{...snapshot.club,kind:'課後班'}})[0],df=courseForms(course).find(f=>f.layout==='daily');assert.equal(sf.layout,'single');assert.equal(sf.values.L17,800);assert.equal(sf.values.G23,2);assert.equal(sf.values.C17,undefined);assert.equal(sf.values.K23,undefined);assert.equal(rf.values.G19,800);assert.equal(rf.values.G26,800);assert.equal(df.values.I23,1613);assert.equal(df.values.Q23,'');assert.equal(df.values.M18,'');assert.equal(df.values.O23,'');assert.equal(df.values.C18,undefined);assert.equal(df.values.E18,undefined);for(const [f,count] of [[sf,630],[rf,459],[df,532]]){const html=reportDocument([f]);assert.match(html,/exact-grid/);assert.match(html,/exact-borders/);assert.ok(html.includes('data-layout="'+f.layout+'"'));assert.ok(validateExactForm(f));assert.ok(!validateExactForm({...f,values:{Z99:'bad'}}));assert.ok(!validateExactForm({...f,values:{A1:{bad:1}}}));const bytes=new TextDecoder().decode(formWorkbook([f]));assert.match(bytes,/fitToWidth="1"/);assert.match(bytes,/TW-MOE-Std-Kai/);assert.ok(bytes.includes('mergeCells'));}});


test('預算科目依代課計畫及捐款分類，用途別一致',()=>{
 const budget=v=>[v.F5,v.F6,v.F7];
 const national='國民教育計畫－用人費用';
 const fromClub=(plan_name,funding_source,kind='社團')=>clubForms({...snapshot,club:{...snapshot.club,plan_name,funding_source,kind}})[0].values;
 assert.deepEqual(budget(fromClub(national,'')),['應付代收款','','鐘點費']);
 assert.deepEqual(budget(fromClub('體育計畫','民間捐款')),['應付代收款','203019捐款','鐘點費']);
 assert.deepEqual(budget(fromClub('教育捐款','其他','課後班')),['應付代收款','其他','鐘點費']);
 assert.deepEqual(budget(fromClub('其他計畫','一般補助','課後班')),['應付代收款','一般補助','鐘點費']);
 const fromHour=planName=>courseForms({...course,record:{...course.record,lines:[{...course.record.lines[0],planName}]}}).find(f=>f.layout==='roster').values;
 assert.deepEqual(budget(fromHour(national)),['國民教育計畫','用人費用','鐘點費']);
 assert.deepEqual(budget(fromHour('國民教育計畫-用人費用')),['國民教育計畫','用人費用','鐘點費']);
 assert.deepEqual(budget(fromHour('捐款')),['應付代收款','捐款','鐘點費']);
 assert.deepEqual(budget(fromHour('500169-數位學習')),['應付代收款','500169-數位學習','鐘點費']);
 const daily=planName=>courseForms({...course,record:{...course.record,lines:[{...course.record.lines[1],planName}]}}).find(f=>f.layout==='daily').values;
 assert.deepEqual([daily(undefined).D5,daily(undefined).D6,daily(undefined).D7],['業務計畫：國民教育計畫','工作計畫：用人費用','用途別：鐘點費']);
 assert.deepEqual([daily(national).D5,daily(national).D6,daily(national).D7],['業務計畫：國民教育計畫','工作計畫：用人費用','用途別：鐘點費']);
 assert.deepEqual([daily('500169-數位學習').D5,daily('500169-數位學習').D6,daily('500169-數位學習').D7],['業務計畫：應付代收款','工作計畫：500169-數位學習','用途別：鐘點費']);
 const newClub=clubForms({...snapshot,club:{...snapshot.club,plan_name:'應付代收款',funding_source:'500169-活化教學',activity_ref:'活化教學'}})[0].values;
 assert.deepEqual(budget(newClub),['應付代收款','500169-活化教學','鐘點費']);assert.equal(newClub.A5,'');assert.match(newClub.A14,/活化教學/);
 assert.deepEqual(budget(fromClub('應付代收款','捐款(課後班)','課後班')),['應付代收款','203019捐款','鐘點費']);
});

test('課程表摘要不展開日期及課名，單張保留各教師全部節數及金額',()=>{
 const count=11,rows=Array.from({length:count},(_,i)=>({...snapshot.rows[0],units:2,summary:'課程細節不應重複',starts_at:new Date(Date.UTC(2026,11,i+1,7)).toISOString(),ends_at:new Date(Date.UTC(2026,11,i+1,8)).toISOString()}));
 const teachers=[{...snapshot.teachers[0],units:count*2,amount:count*800}];
 const forms=clubForms({...snapshot,teachers,rows,units:count*2,total:count*800});valid(forms);assert.equal(forms.length,1);
 const v=forms[0].values;assert.deepEqual([v.E29,v.H29,v.N29,v.P29],['詳如簽到表','詳如簽到表','詳如簽到表','22節']);assert.deepEqual([v.G23,v.G25,v.L17,v.L19,v.J5],[22,22,8800,8800,8800]);assert.equal(v.E30,undefined);
 const html=reportDocument(forms);assert.doesNotMatch(html,/課程細節不應重複/);assert.equal((html.match(/<div>詳如簽到表<\/div>/g)||[]).length,3);
 assert.equal((new TextDecoder().decode(formWorkbook(forms)).match(/詳如簽到表/g)||[]).length,3);
});


test('新版日薪憑證：機關負擔與個人代扣分離，實領不含機關支付',()=>{
 const blank=courseForms(course).find(f=>f.layout==='daily');
 assert.equal(blank.values.M23,'');assert.equal(blank.values.Q23,'');assert.equal(blank.values.H23,31);
 const result=dailyVoucherWithInsurance(blank,{J23:100,K23:50,L23:25,O23:35,P23:15});
 assert.equal(result.values.M23,1788);assert.equal(result.values.Q23,1563);assert.equal(result.values.M18,1563);
 assert.equal(result.values.I23,1613);assert.match(result.values.J5,/1,788.*\n實領1,563/);
 assert.equal(dailyVoucherWithInsurance(blank,{O23:0,P23:0}).values.Q23,1613);
 assert.equal(dailyVoucherWithInsurance(blank,{O23:0}).values.Q23,'');
 assert.throws(()=>dailyVoucherWithInsurance(blank,{O23:-1}));assert.throws(()=>dailyVoucherWithInsurance(blank,{O23:2000,P23:0}));
 assert.equal(blank.values.Q23,'');valid([blank,result]);
 const html=reportDocument([result]);assert.match(html,/--left:10mm/);assert.match(html,/data-cell="A28" colspan="19"/);assert.match(html,/實領薪津/);
 const bytes=new TextDecoder().decode(formWorkbook([result]));assert.match(bytes,/I23-SUM\(O23:P23\)/);assert.match(bytes,/ROUND\(SUM\(C23:F23\)\/H23,0\)\*G23/);assert.match(bytes,/left="0.39370078740157477" right="0.39370078740157477"/);
});
