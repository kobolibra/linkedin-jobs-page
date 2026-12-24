import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const ctx={};vm.runInNewContext(readFileSync(new URL('../list-query.js',import.meta.url),'utf8'),ctx);const {query,ageMatch}=ctx.JobListQuery;
test('data filtering preserves all combinations, active totals and company age distribution',()=>{
 const records=Array.from({length:12000},(_,i)=>({id:String(i),comp:'C'+i%17,title:i%2?'risk analyst':'manager',search:'risk analyst manager city'+i%9,city:'city'+i%9,region:['CN','HK','SG'][i%3],age:i%105,status:i%5?'active':'expired'}));
 for(let n=0;n<240;n++){const state={favorites:['3','6','9','30','33'],blocked:n%7?[]:['C0','C3'],keywords:n%13?[]:['manager'],region:n%4?['CN','HK','SG'][n%3]:'all',city:n%6?'all':'city3',company:n%5?'all':'C3',favoriteOnly:n%11===0,activeOnly:n%2===0,age:['all','1-7','8-14','22-28','29-35','36-42','43-49','50-56','57-63','64-70','71+'][n%11],q:n%9?'':'analyst'};
 const base=records.filter(r=>!state.blocked.includes(r.comp)&&!state.keywords.some(k=>r.title.includes(k))&&(state.region==='all'||r.region===state.region)&&(state.city==='all'||r.city===state.city)&&(state.company==='all'||r.comp===state.company)&&(!state.favoriteOnly||state.favorites.includes(r.id))&&(!state.q||[r.title,r.comp,r.city].some(field=>field.split(' ').includes(state.q))));
 const expected=base.filter(r=>(!state.activeOnly||r.status!=='expired')&&ageMatch(state.age,r.age));const actual=query(records,state);
 assert.deepEqual(Array.from(actual.indices),expected.map(r=>+r.id));assert.equal(actual.active,expected.filter(r=>r.status!=='expired').length);assert.deepEqual(Array.from(actual.company),state.company==='all'?[]:base.map(r=>+r.id));
 }
});
test('missing dates remain excluded from bounded age filters',()=>{assert.equal(ageMatch('all',null),true);assert.equal(ageMatch('1-7',null),false);assert.equal(ageMatch('22+',22),true);});

test('age badges and dropdown partition every calendar age through 10 weeks',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 const select=html.match(/<select[^>]*id="age"[^>]*>(.*?)<\/select>/)?.[1];
 assert.ok(select,'age filter exists');
 const options=[...select.matchAll(/<option value="([^"]+)"([^>]*)>([^<]*)<\/option>/g)]
  .map(([,value,flags,label])=>({value,label,hidden:/\bhidden\b/.test(flags)}));
 const bins=[
  ['0','今天',0,0],['1-7','1–7 天前',1,7],['8-14','8–14 天前',8,14],
  ['15-21','15–21 天前',15,21],['22-28','22–28 天前',22,28],
  ['29-35','29–35 天前',29,35],['36-42','36–42 天前',36,42],
  ['43-49','43–49 天前',43,49],['50-56','50–56 天前',50,56],
  ['57-63','57–63 天前',57,63],['64-70','64–70 天前',64,70],
  ['71+','71 天及以上',71,Infinity]
 ];
 assert.deepEqual(options.filter(x=>!x.hidden).map(x=>[x.value,x.label]),
  [['all','全部时间'],['0','今天'],['0-6','近 7 天'],...bins.slice(1).map(([value,label])=>[value,label])]);
 const getFromApp=name=>{
  const line=app.split('\n').find(x=>x.startsWith('const '+name+'='));
  assert.ok(line,'app declares '+name);
  return vm.runInNewContext(line+'\n'+name);
 };
 const appMatch=getFromApp('ageMatch'),ageLabel=getFromApp('ageLabel');
 for(let day=0;day<=140;day++){
  const expected=day===0?'今天':day+'天前';
  assert.equal(ageMatch('0-6',day),day<7,'rolling preset includes today and the previous six days');
  assert.equal(appMatch('0-6',day),day<7);
  assert.equal(ageLabel(day),expected,'display label day '+day);
  let matched=0;
  for(const [value,,min,max] of bins){
   const expectedMatch=day>=min&&day<=max;
   assert.equal(ageMatch(value,day),expectedMatch,'list query '+value+' day '+day);
   assert.equal(appMatch(value,day),expectedMatch,'fallback '+value+' day '+day);
   if(expectedMatch)matched++;
  }
  assert.equal(matched,1,'exactly one bucket at day '+day);
 }
 assert.equal((app.match(/ageLabel\(_ad\)/g)||[]).length,2,'desktop/mobile share labels');
 assert.doesNotMatch(app,/3周\+/);
 assert.equal(ageMatch('71+',null),false);
 assert.equal(ageMatch('all',null),true);
 assert.equal(appMatch('71+',71),true);
 assert.equal(appMatch('71+',70),false);
 assert.deepEqual(options.filter(x=>x.hidden).map(x=>[x.value,x.label]),[['29+','29 天及以上']], 'Company Insight keeps its 4-week+ aggregate filter');
 assert.equal(ageMatch('29+',28),false);
 assert.equal(ageMatch('29+',29),true);
 assert.equal(appMatch('29+',70),true);
});

test('versioned deployment strips only tracking keys, preserves job identity, and rebuilds deterministically',async()=>{
 const {mkdtempSync,writeFileSync,readFileSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),{join}=await import('node:path'),{embedCompanyLogos}=await import('./build_jd_shards.mjs');const root=mkdtempSync(join(tmpdir(),'index-revision-'));try{const index=join(root,'jobs-index.json'),manifest=join(root,'company-logos.json'),state=join(root,'state.json');writeFileSync(index,JSON.stringify({jobs:[{link:'https://hk.linkedin.com/jobs/view/12345678?position=3&currentJobId=12345678&refId=abc&trackingId=def&pageNum=9',title:'Risk Analyst'},{link:'https://example.com/jobs?trackingId=keep'}]}));writeFileSync(manifest,'{}');writeFileSync(state,'{}');embedCompanyLogos(index,manifest,state);const doc=JSON.parse(readFileSync(index));assert.equal(doc.jobs[0].link,'https://hk.linkedin.com/jobs/view/12345678?currentJobId=12345678');assert.equal(doc.jobs[1].link,'https://example.com/jobs?trackingId=keep');assert.match(doc.dataVersion,/^[a-f0-9]{64}$/);assert.equal(JSON.parse(readFileSync(join(root,'jobs-version.json'))).dataVersion,doc.dataVersion);const first=readFileSync(index,'utf8');embedCompanyLogos(index,manifest,state);assert.equal(readFileSync(index,'utf8'),first);doc.jobs[0].title='Senior Risk Analyst';writeFileSync(index,JSON.stringify(doc));embedCompanyLogos(index,manifest,state);assert.notEqual(JSON.parse(readFileSync(index)).dataVersion,doc.dataVersion);}finally{rmSync(root,{recursive:true,force:true});}
});


test('persistent title blocks share normalized exact-word and explicit prefix semantics',()=>{
 const block=ctx.JobListQuery.compileTitleBlocks(['intern','内控','fixed income','C++']);
 for(const title of ['Summer INTERN','Ｃ＋＋ Developer','实习内控专员','Fixed Income—Analyst','INTERN（上海）'])assert.equal(block(title),true,title);
 for(const title of ['International Bank','Internal Auditor','Internship','Fixed Incomes','C#'])assert.equal(block(title),false,title);
 const prefix=ctx.JobListQuery.compileTitleBlocks(['intern*']);
 assert.equal(prefix('Internal Auditor'),true);assert.equal(prefix('Noninternal'),false);
 const records=['Intern','Internal','International','Internship'].map((title,id)=>({id,comp:'Bank',title,status:'active'}));
 const result=query(records,{keywords:['intern'],region:'all',city:'all',company:'all',age:'all',q:''});
 assert.deepEqual(Array.from(result.indices),[1,2,3]);assert.equal(result.active,3);
});
