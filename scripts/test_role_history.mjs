import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../list-view.js',import.meta.url),'utf8').split('/* Exact-title role histories')[1];
const context={window:{}};vm.runInNewContext('/* Exact-title role histories'+source,context);const {build,lookup,button}=context.window.JobRoleHistory;
const job=(n,fields={})=>({title:'Senior Analyst',company:'Example Bank',location:'HK',firstSeen:`2026-10-${String(n).padStart(2,'0')}T08:00:00Z`,link:`https://www.linkedin.com/jobs/view/1234500${n}/`,...fields});
const helpers={company:j=>j.company,region:j=>j.location,city:j=>j.city,id:j=>j.link.match(/\d+(?=\/)/)?.[0]||''};
const keys=map=>[...map.keys()];
test('one latest owner exposes every distinct ID, including closed listings, without modifying the list',()=>{const rows=[job(1,{jobStatus:'expired',expiredAt:'2026-10-10'}),job(2),job(3)],before=JSON.stringify(rows),map=build(rows,helpers);assert.equal(map.size,1);const g=map.get(helpers.id(rows[2]));assert.ok(g);assert.equal(g.entries.length,3);assert.equal(g.entries[2].jobStatus,'expired');assert.equal(JSON.stringify(rows),before);assert.match(button(g),/Show 3 listings/);assert.equal(button(map.get(helpers.id(rows[0]))),'');});
test('title equality is exact, including case, whitespace and punctuation',()=>{const rows=[job(1),job(2,{title:'senior analyst'}),job(3,{title:'Senior Analyst '}),job(4,{title:'Senior Analyst.'})];assert.equal(build(rows,helpers).size,0);});
test('different companies, HK/SG regions and CN cities never share a history',()=>{for(const fields of [{company:'Other Bank'},{location:'SG'}])assert.equal(build([job(1),job(2,fields)],helpers).size,0);const rows=[job(1,{location:'CN',city:'Shanghai'}),job(2,{location:'CN',city:'Beijing'}),job(3,{location:'CN',city:'Shanghai'})],g=build(rows,helpers);assert.deepEqual(keys(g),[helpers.id(rows[2])]);assert.equal([...g.values()][0].entries.length,2);});
test('unclear CN city labels share a fallback but never absorb known-city histories',()=>{
 const unclear=[undefined,'','N/A','Unknown','China','Mainland China','Guangzhou-Foshan Metropolitan Area','Guangdong Province'];
 const rows=unclear.map((city,i)=>job(i+1,{location:'CN',city}));
 rows.push(job(20,{location:'CN',city:'Shanghai'}),job(21,{location:'CN',city:'Shanghai'}),job(22,{location:'CN',city:'Beijing'}));
 const groups=build(rows,helpers);assert.equal(groups.size,2);
 const fallback=[...groups.values()].find(g=>g.city==='');assert.equal(fallback.entries.length,unclear.length);
 assert.ok(fallback.entries.every(j=>!['Shanghai','Beijing'].includes(j.city)));
 const shanghai=[...groups.values()].find(g=>g.city==='Shanghai');assert.equal(shanghai.entries.length,2);
 assert.ok(!groups.has(helpers.id(rows.at(-1))));
 assert.equal(build([job(1,{location:'CN',city:' Shanghai '}),job(2,{location:'CN',city:'shanghai'})],helpers).size,1);
});
test('push time follows current homepage order; close/check timestamps cannot promote an older listing',()=>{const rows=[job(1,{pushTime:'2026-10-27T08:00:00Z'}),job(2,{jobStatus:'expired',expiredAt:'2026-10-28',checkedAt:'2026-10-28'})];const g=build(rows,helpers);assert.deepEqual(keys(g),[helpers.id(rows[0])]);});
test('same-ID duplicates cannot create a history or inflate one',()=>{const row=job(1);assert.equal(build([row,{...row}],helpers).size,0);assert.equal([...build([row,{...row},job(2)],helpers).values()][0].entries.length,2);});
test('same timestamp has one stable owner regardless of input order',()=>{const rows=[job(1),job(2),job(3)].map(j=>({...j,firstSeen:'2026-10-27'}));assert.deepEqual(keys(build(rows,helpers)),keys(build([...rows].reverse(),helpers)));assert.deepEqual(keys(build(rows,helpers)),[helpers.id(rows[2])]);});
test('missing identity/company and unknown regions are not guessed into groups',()=>{for(const fields of [{link:''},{company:''},{location:'OTHER'},{title:''}])assert.equal(build([job(1,fields),job(2,fields)],helpers).size,0);});
test('UI identifiers are escaped, and histories are separate from native JD disclosure',()=>{const g={owner:'a"<',entries:[{},{}]};assert.ok(!button(g).includes('id="a"<'));assert.ok(!button(g).includes('job-jd'));assert.match(button(g),/aria-expanded="false"/);assert.match(button(g),/aria-controls=/);});

test('history presentation keeps one real status and its recorded closure date without a latest badge',()=>{
 const title='Senior Analyst';
 const rows=[
  job(1,{jobStatus:'expired',expiredAt:'invalid',expiredReason:'missing_from_full_company_snapshot'}),
  job(2,{jobStatus:'active',expiredAt:'2026-10-20',expiredReason:'linkedin_closed'}),
  job(3,{jobStatus:'expired',expiredAt:'2026-10-24T09:00:00Z',expiredReason:'linkedin_not_accepting'})
 ];
 const group=[...build(rows,helpers).values()][0];
 const fakeNode=()=>({children:[],dataset:{},attributes:new Map(),setAttribute(name,value){this.attributes.set(name,String(value))},getAttribute(name){return this.attributes.get(name)??null},append(node){this.children.push(node)}});
 context.window.JobDates={key:value=>String(value||'').slice(0,10),fullDay:value=>String(value||'').slice(0,10)};
 context.AbortController=AbortController;
 context.document={documentElement:{lang:'en'},createElement:fakeNode};
 const ui=context.window.JobRoleHistory.bind({addEventListener(){}},{get:()=>group,id:helpers.id,link:value=>value});
 for(const lang of ['en','zh-CN']){
  context.document.documentElement.lang=lang;
  const list=ui.historyList(group.owner),nodes=list.children;
  assert.equal(list.getAttribute('aria-label'),title);
  assert.deepEqual(nodes.map(n=>n.dataset.historyId),Array.from(group.entries,helpers.id));
  assert.deepEqual(nodes.map(n=>n.getAttribute('aria-current')),['true',null,null]);
  const middleId=helpers.id(group.entries[1]);
  assert.deepEqual(ui.historyList(middleId).children.map(n=>n.getAttribute('aria-current')),[null,'true',null],'current marks the opened record, not newest or active status');
  const [latest,active,old]=nodes.map(n=>n.innerHTML);
  const status=lang==='en'?'Closed':'已关闭',valid=lang==='en'?'Active':'有效';
  assert.equal((latest.match(new RegExp(status,'g'))||[]).length,1,'most recent listing may be closed, shown only once');
  assert.match(latest,/class="job-history-closed-date" datetime="2026-10-24T09:00:00Z"/);
  assert.match(latest,/<time class="job-history-date" datetime="2026-10-03T08:00:00Z"/);
  assert.ok(latest.includes(group.entries[0].link));
  if(lang==='zh-CN'){assert.ok(latest.includes('2026年10月3日'));assert.ok(latest.includes('2026年10月24日'));}
  assert.ok(active.includes('>'+valid+'<'));assert.ok(!active.includes('job-history-closed-date'),'active status is not overridden by stale closure metadata');
  assert.equal((old.match(new RegExp(status,'g'))||[]).length,1);assert.ok(!old.includes('job-history-closed-date'),'invalid closure date is not fabricated');
  assert.ok(nodes.every(n=>n.innerHTML.includes('>#'+n.dataset.historyId+'<')&&!n.innerHTML.includes(title)&&!n.innerHTML.includes('job-history-latest')&&!n.innerHTML.includes('Latest record')));
 }
 ui.dispose();
});

test('a filtered-out closed owner cannot hide the same deduplicated history from an older active sibling',()=>{
 const older=job(1,{jobStatus:'active'}),newest=job(2,{jobStatus:'expired',expiredAt:'2026-10-03'});
 const groups=build([older,newest,{...newest}],helpers);
 const a=lookup(groups,helpers.id(older)),b=lookup(groups,helpers.id(newest));
 assert.ok(a);assert.equal(a,b);assert.equal(groups.size,1);assert.equal(a.owner,helpers.id(newest));assert.equal(a.entries.length,2);
 assert.deepEqual(Array.from(a.entries,helpers.id),[helpers.id(newest),helpers.id(older)]);
 const activeTrigger=button(a,helpers.id(older)),closedTrigger=button(b,helpers.id(newest));
 assert.match(activeTrigger,new RegExp('aria-controls="job-role-history-'+helpers.id(older)+'"'));
 assert.match(closedTrigger,new RegExp('aria-controls="job-role-history-'+helpers.id(newest)+'"'));
 assert.notEqual(activeTrigger,closedTrigger);assert.equal(lookup(groups,'unknown'),undefined);
});
