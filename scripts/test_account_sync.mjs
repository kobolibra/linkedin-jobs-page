import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {preferences} from '../account-preferences.mjs';
const source=readFileSync(new URL('../account-sync.js',import.meta.url),'utf8');
function fixture(){
 const sql=new DatabaseSync(':memory:');for(const name of ['0001_accounts','0002_account_sync'])sql.exec(readFileSync(new URL('../migrations/'+name+'.sql',import.meta.url),'utf8'));
 sql.exec("INSERT INTO account_users VALUES('alpha','Alpha',0),('beta','Beta',0)");
 class Statement{constructor(text,args=[]){this.text=text;this.args=args;}bind(...args){return new Statement(this.text,args);}async first(){return sql.prepare(this.text).get(...this.args)||null;}async all(){return {results:sql.prepare(this.text).all(...this.args)};}async run(){return sql.prepare(this.text).run(...this.args);}}
 const db={prepare:t=>new Statement(t),async batch(stmts){sql.exec('BEGIN');try{for(const s of stmts)await s.run();sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const stores=[];function storage(seed={}){const data=new Map(Object.entries(seed)),tabs=[];stores.push(data);return {data,tabs};}
 function client(user='alpha',store=storage()){
  const events=new EventTarget(),document=new EventTarget();document.visibilityState='visible';const timers=new Set();let offline=false,loseAck=false,expired=false;const statuses=[],localStorage={get length(){return store.data.size;},key:i=>[...store.data.keys()][i]??null,getItem:k=>store.data.get(k)??null,setItem(k,v){v=String(v);if(store.data.get(k)===v)return;store.data.set(k,v);for(const tab of store.tabs)if(tab!==events){const e=new Event('storage');e.key=k;tab.dispatchEvent(e);}},removeItem(k){if(!store.data.delete(k))return;for(const tab of store.tabs)if(tab!==events){const e=new Event('storage');e.key=k;tab.dispatchEvent(e);}}};store.tabs.push(events);
  const scope={console,crypto,TextEncoder,URL,CustomEvent,Event,document,localStorage,addEventListener:events.addEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events),setTimeout(fn){const id={fn};timers.add(id);return id;},clearTimeout:id=>timers.delete(id),setInterval:()=>null,clearInterval:()=>{}};scope.window=scope;
  vm.runInNewContext(source,scope);
  const api=async(path,options={})=>{if(offline)throw Error('offline');const result=await preferences(new Request('https://site.test'+path,{...options,headers:{origin:'https://site.test',...options.headers}}),{AUTH_ORIGIN:'https://site.test',AUTH_DB:db},{user_id:user,csrf:'csrf-'+user});if(loseAck&&options.method==='POST'){loseAck=false;throw Error('response_lost');}return result;};
  const sync=scope.createAccountPreferences({user:{id:user,csrf:'csrf-'+user},api,status:t=>statuses.push(t),expired:()=>{expired=true;}});
  return {sync,store,statuses,offline(v){offline=v;},loseAck(){loseAck=true;},expired:()=>expired};
 }
 return {client,storage,sql,db};
}
test('two devices merge independent favorites, blocks, keywords and reads; deletion stays deleted',async()=>{
 const f=fixture(),a=f.client(),b=f.client();await a.sync.flush();await b.sync.flush();
 a.sync.set('favs','["ln:123"]');a.sync.set('blocked','["Acme"]');b.sync.set('blockedKw','["intern"]');b.sync.set('reads','["ln:456"]');
 await a.sync.flush();await b.sync.flush();await a.sync.flush();for(const c of [a,b]){assert.deepEqual(JSON.parse(c.sync.get('favs')),['ln:123']);assert.deepEqual(JSON.parse(c.sync.get('blocked')),['Acme']);assert.deepEqual(JSON.parse(c.sync.get('blockedKw')),['intern']);assert.deepEqual(JSON.parse(c.sync.get('reads')),['ln:456']);}
 a.sync.set('favs','[]');await a.sync.flush();await b.sync.flush();assert.deepEqual(JSON.parse(b.sync.get('favs')),[]);
});
test('offline changes survive reload and a lost acknowledgement cannot replay an old action',async()=>{
 const f=fixture(),a=f.client();await a.sync.flush();a.offline(true);a.sync.set('favs','["ln:123"]');assert.equal(await a.sync.flush(),false);a.sync.stop();
 const reload=f.client('alpha',a.store);assert.deepEqual(JSON.parse(reload.sync.get('favs')),['ln:123']);reload.loseAck();assert.equal(await reload.sync.flush(),false);
 const b=f.client();await b.sync.flush();b.sync.set('favs','[]');await b.sync.flush();assert.equal(await reload.sync.flush(),true);assert.deepEqual(JSON.parse(reload.sync.get('favs')),[]);assert.equal(f.sql.prepare('SELECT count(*) n FROM account_sync_changes').get().n,2);
});
test('legacy imports once to its first account and respects existing server tombstones',async()=>{
 const f=fixture(),seed=f.client();await seed.sync.flush();seed.sync.set('favs','["ln:gone"]');await seed.sync.flush();seed.sync.set('favs','[]');await seed.sync.flush();
 const store=f.storage({favs:'["ln:gone","ln:keep"]',reads:'["ln:read"]',blocked:'["Acme"]',blockedKw:'["intern"]'}),a=f.client('alpha',store);await a.sync.flush();assert.deepEqual(JSON.parse(a.sync.get('favs')),['ln:keep']);assert.deepEqual(JSON.parse(a.sync.get('reads')),['ln:read']);
 const b=f.client('beta',store);await b.sync.flush();for(const k of ['favs','reads','blocked','blockedKw'])assert.deepEqual(JSON.parse(b.sync.get(k)),[]);
});
test('simultaneous browser tabs preserve both durable outboxes and recover shared state',async()=>{
 const f=fixture(),store=f.storage(),a=f.client('alpha',store),b=f.client('alpha',store);await a.sync.flush();await b.sync.flush();a.sync.set('favs','["ln:a"]');b.sync.set('reads','["ln:b"]');await Promise.all([a.sync.flush(),b.sync.flush()]);await a.sync.flush();await b.sync.flush();assert.deepEqual(JSON.parse(a.sync.get('reads')),['ln:b']);assert.deepEqual(JSON.parse(b.sync.get('favs')),['ln:a']);assert.equal(a.sync.pending().length,0);assert.equal(b.sync.pending().length,0);
});
test('large imports use bounded batches and paginated deltas without losing rows',async()=>{
 const f=fixture(),a=f.client('alpha',f.storage({reads:JSON.stringify(Array.from({length:1105},(_,i)=>'ln:'+i))}));assert.equal(await a.sync.flush(),true);const b=f.client();assert.equal(await b.sync.flush(),true);assert.equal(JSON.parse(b.sync.get('reads')).length,1105);assert.equal(f.sql.prepare('SELECT count(*) n FROM account_sync_changes').get().n,1105);
});

test('application history survives offline reload, two-device merging and favorite removal; accounts stay isolated',async()=>{
 const f=fixture(),a=f.client(),b=f.client();await a.sync.flush();await b.sync.flush();
 const event=(id,stage,path,time)=>JSON.stringify({v:1,id,j:'ln:123',s:stage,p:path,t:time});
 const applied=event('applied_event_123456','applied',['applied'],100),first=event('first_event_12345678','first',['applied','first'],200);
 a.offline(true);a.sync.set('applications',JSON.stringify([applied]));a.sync.stop();
 b.sync.set('applications',JSON.stringify([first]));await b.sync.flush();
 const reload=f.client('alpha',a.store);assert.equal(await reload.sync.flush(),true);await b.sync.flush();
 for(const c of [reload,b])assert.deepEqual(new Set(JSON.parse(c.sync.get('applications'))),new Set([applied,first]));
 reload.sync.set('favs','["ln:123"]');await reload.sync.flush();reload.sync.set('favs','[]');await reload.sync.flush();
 assert.equal(JSON.parse(reload.sync.get('applications')).length,2);
 const beta=f.client('beta',a.store);await beta.sync.flush();assert.deepEqual(JSON.parse(beta.sync.get('applications')),[]);
});

test('invalid or destructive application events fail before database writes',async()=>{
 const f=fixture();const send=operations=>preferences(new Request('https://site.test/auth/preferences',{method:'POST',headers:{origin:'https://site.test','x-csrf-token':'csrf-alpha','content-type':'application/json'},body:JSON.stringify({operations})}),{AUTH_ORIGIN:'https://site.test',AUTH_DB:f.db},{user_id:'alpha',csrf:'csrf-alpha'});
 for(const item of ['{}',JSON.stringify({v:1,id:'valid_event_123456',j:'ln:123',s:'offer',p:['first'],t:100})])assert.equal((await send([{id:'operation_12345678',kind:'applications',item,present:true}])).status,400);
 const item=JSON.stringify({v:1,id:'valid_event_123456',j:'ln:123',s:'applied',p:['applied'],t:100});
 assert.equal((await send([{id:'operation_12345678',kind:'applications',item,present:false}])).status,400);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM account_sync_changes').get().n,0);
});

test('contact and no-response history with region snapshots synchronizes between devices without a migration',async()=>{
 const f=fixture(),a=f.client(),b=f.client();await a.sync.flush();
 const entries=[
  {v:1,id:'applied_contact_1234',j:'ln:123',s:'applied',p:['applied'],t:100,r:'HK'},
  {v:1,id:'recruiter_contact_123',j:'ln:123',s:'contact',p:['applied','contact'],t:200,r:'HK'},
  {v:1,id:'no_response_contact_1',j:'ln:123',s:'no_response',p:['applied','contact'],t:300,r:'HK'}
 ].map(JSON.stringify);
 a.sync.set('applications',JSON.stringify(entries));assert.equal(await a.sync.flush(),true);assert.equal(await b.sync.flush(),true);
 assert.deepEqual(new Set(JSON.parse(b.sync.get('applications'))),new Set(entries));
 assert.equal(f.sql.prepare("SELECT count(*) n FROM account_sync_items WHERE kind='applications'").get().n,3);
});


test('favorite employer observations synchronize privately without altering favorites or stage history',async()=>{
 const f=fixture(),a=f.client(),b=f.client();await a.sync.flush();await b.sync.flush();
 const item=JSON.stringify({v:1,j:'ln:123',k:'direct_employer',t:100});
 a.offline(true);a.sync.set('favs','["ln:123"]');a.sync.set('favoriteTypes',JSON.stringify([item]));a.sync.stop();
 const reload=f.client('alpha',a.store);assert.equal(await reload.sync.flush(),true);assert.equal(await b.sync.flush(),true);
 assert.deepEqual(JSON.parse(b.sync.get('favoriteTypes')),[item]);assert.deepEqual(JSON.parse(b.sync.get('applications')),[]);
 reload.sync.set('favs','[]');await reload.sync.flush();await b.sync.flush();
 assert.deepEqual(JSON.parse(b.sync.get('favoriteTypes')),[item]);assert.deepEqual(JSON.parse(b.sync.get('favs')),[]);
 const other=f.client('beta',a.store);await other.sync.flush();assert.deepEqual(JSON.parse(other.sync.get('favoriteTypes')),[]);
 const send=operation=>preferences(new Request('https://site.test/auth/preferences',{method:'POST',headers:{origin:'https://site.test','x-csrf-token':'csrf-alpha','content-type':'application/json'},body:JSON.stringify({operations:[operation]})}),{AUTH_ORIGIN:'https://site.test',AUTH_DB:f.db},{user_id:'alpha',csrf:'csrf-alpha'});
 for(const [bad,present] of [[JSON.stringify({v:1,j:'ln:123',k:'fake',t:100}),true],[item,false]])assert.equal((await send({id:'favorite_test_op_1234',kind:'favoriteTypes',item:bad,present})).status,400);
});

test('a confirmed replacement inherits one favorite and its journey from every ID in the chain',async()=>{
 const f=fixture(),a=f.client(),b=f.client(),other=f.client('beta');
 const old='ln:1234567',middle='ln:1234568',current='ln:1234569',unrelated='ln:1234570';
 const stage={v:1,id:'before_replacement_123',j:middle,s:'first',p:['applied','first'],t:100,r:'HK'};
 const type={v:1,j:old,k:'direct_employer',t:100};
 a.sync.set('favs',JSON.stringify([old,middle,unrelated]));
 a.sync.set('applications',JSON.stringify([JSON.stringify(stage)]));
 a.sync.set('favoriteTypes',JSON.stringify([JSON.stringify(type)]));
 a.sync.set('reads',JSON.stringify([old]));
 await a.sync.flush();await b.sync.flush();
 const replacements={[old]:middle,[middle]:current};
 for(const client of [a,b,other])client.sync.setJobReplacements(replacements);
 for(const client of [a,b]){
  const lists=JSON.parse(JSON.stringify(client.sync.snapshot()));
  assert.deepEqual(lists.favs,[current,unrelated]);
  assert.deepEqual(lists.applications.map(JSON.parse),[{...stage,j:current}]);
  assert.deepEqual(lists.favoriteTypes.map(JSON.parse),[{...type,j:current}]);
  assert.deepEqual(lists.reads,[old]);
  assert.equal(client.sync.pending().length,0);
 }
 await other.sync.flush();
 assert.equal(other.sync.snapshot().favs.length,0);

 const nextStage={...stage,id:'after_replacement_1234',j:current,s:'offer',p:['applied','first','offer'],t:200};
 b.sync.set('applications',JSON.stringify([...b.sync.snapshot().applications,JSON.stringify(nextStage)]));
 assert.equal(b.sync.pending().length,1);
 await b.sync.flush();await a.sync.flush();
 assert.equal(a.sync.snapshot().applications.length,2);
 assert.equal(JSON.parse(f.sql.prepare("SELECT item FROM account_sync_items WHERE kind='applications' ORDER BY revision LIMIT 1").get().item).j,middle);
});

test('an offline unstar follows further replacements and stays removed across devices and retries',async()=>{
 const f=fixture(),a=f.client(),b=f.client(),stale=f.client();
 const old='ln:1234567',middle='ln:1234568',current='ln:1234569';
 a.sync.set('favs',JSON.stringify([old]));
 await a.sync.flush();await b.sync.flush();await stale.sync.flush();
 const initial={[old]:middle},next={...initial,[middle]:current};
 a.sync.setJobReplacements(initial);
 a.offline(true);
 assert.equal(a.sync.toggleFavorite(middle),false);
 assert.equal(await a.sync.flush(),false);
 a.sync.stop();

 const reloaded=f.client('alpha',a.store);
 for(const client of [reloaded,b])client.sync.setJobReplacements(next);
 assert.equal(reloaded.sync.snapshot().favs.length,0);
 reloaded.loseAck();
 assert.equal(await reloaded.sync.flush(),false);
 await b.sync.flush();
 assert.equal(b.sync.snapshot().favs.length,0);
 assert.equal(await reloaded.sync.flush(),true);

 assert.equal(stale.sync.toggleFavorite(old),false);
 await stale.sync.flush();await b.sync.flush();
 assert.equal(b.sync.snapshot().favs.length,0);
 assert.equal(b.sync.toggleFavorite(current),true);
 await b.sync.flush();await reloaded.sync.flush();
 assert.deepEqual(JSON.parse(reloaded.sync.get('favs')),[current]);
});

test('accounts inherit favorites saved against different versions and stored key formats',async()=>{
 const f=fixture(),first='4487890106',last='4499087542';
 const middle=['4493086336','4494086337','4495086338'];
 const keys=[first,...middle,last].map(id=>'ln:'+id);
 const earlier='https://cn.linkedin.com/jobs/view/head-of-financing-and-securities-services-operation-at-standard-chartered-'+first;
 const stored={
  alpha:[earlier,'li-head-of-financing-and-securities-services-operation-'+middle[1]],
  beta:[middle[0],'ln:'+middle[2]]
 };
 for(const [user,items] of Object.entries(stored)){
  for(const item of items){
   const operation={id:crypto.randomUUID().replaceAll('-',''),kind:'favs',item,present:true};
   const request=new Request('https://site.test/auth/preferences',{method:'POST',
    headers:{origin:'https://site.test','x-csrf-token':'csrf-'+user,'content-type':'application/json'},
    body:JSON.stringify({operations:[operation]})});
   assert.equal((await preferences(request,{AUTH_ORIGIN:'https://site.test',AUTH_DB:f.db},
    {user_id:user,csrf:'csrf-'+user})).status,200);
  }
 }
 const a=f.client('alpha'),b=f.client('beta');
 const replacements=Object.fromEntries(keys.slice(0,-1).map((key,index)=>[key,keys[index+1]]));
 for(const client of [a,b]){
  await client.sync.connectJobIndex(Promise.resolve({linkedinJobReplacements:replacements}));
  assert.equal(await client.sync.flush(),true);
  assert.deepEqual(JSON.parse(client.sync.get('favs')),['ln:'+last]);
  assert.equal(client.sync.pending().length,0);
 }
 a.sync.set('favs',JSON.stringify([earlier,'ln:'+middle[2]]));
 assert.equal(a.sync.pending().length,0);
 assert.equal(a.sync.toggleFavorite(earlier),false);
 await a.sync.flush();
 const newer='ln:4500000000';
 const a2=f.client('alpha'),b2=f.client('beta');
 for(const client of [a2,b2]){
  client.sync.setJobReplacements({...replacements,['ln:'+last]:newer});
  assert.equal(await client.sync.flush(),true);
 }
 assert.deepEqual(JSON.parse(a2.sync.get('favs')),[]);
 assert.deepEqual(JSON.parse(b2.sync.get('favs')),[newer]);
});

test('a delayed job index preserves an account unstar when the browser imports an old ID',async()=>{
 const f=fixture(),a=f.client(),b=f.client('beta');
 const old='ln:1234567',current='ln:1234568',unrelated='ln:1234569';
 for(const client of [a,b]){
  client.sync.set('favs',JSON.stringify([old]));
  await client.sync.flush();
  client.sync.setJobReplacements({[old]:current});
 }
 assert.equal(a.sync.toggleFavorite(current),false);
 await a.sync.flush();
 const legacy=f.client('alpha',f.storage({favs:JSON.stringify([old,unrelated])}));
 let provideIndex;
 const index=new Promise(resolve=>{provideIndex=resolve;});
 legacy.sync.connectJobIndex(index);
 const syncing=legacy.sync.flush();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(legacy.sync.pending().length,0);
 provideIndex({linkedinJobReplacements:{[old]:current}});
 assert.equal(await syncing,true);
 assert.deepEqual(JSON.parse(legacy.sync.get('favs')),[unrelated]);
 await b.sync.flush();
 assert.deepEqual(JSON.parse(b.sync.get('favs')),[current]);
});

test('a failed index keeps browser legacy favorites available for the next successful load',async()=>{
 const f=fixture(),old='ln:1234567',current='ln:1234568';
 const store=f.storage({favs:JSON.stringify([old]),blocked:JSON.stringify(['Acme'])});
 const a=f.client('alpha',store);
 await assert.rejects(a.sync.connectJobIndex(Promise.reject(Error('offline index'))));
 assert.equal(await a.sync.flush(),true);
 assert.deepEqual(JSON.parse(a.sync.get('blocked')),['Acme']);
 assert.deepEqual(JSON.parse(a.sync.get('favs')),[]);
 a.sync.stop();
 const reload=f.client('alpha',store);
 await reload.sync.connectJobIndex(Promise.resolve({linkedinJobReplacements:{[old]:current}}));
 assert.equal(await reload.sync.flush(),true);
 assert.deepEqual(JSON.parse(reload.sync.get('favs')),[current]);
});
test('workspace follows the account across devices, never imports unrelated local keys and respects removals',async()=>{
 const f=fixture(),a=f.client('alpha',f.storage({workspace:'["untrusted"]'})),b=f.client(),other=f.client('beta');
 await a.sync.flush();assert.deepEqual(JSON.parse(a.sync.get('workspace')),[]);
 const entries=[JSON.stringify({id:'demo',type:'search',filter:{q:'Analyst'}}),JSON.stringify({id:'outside',type:'task',title:'Analyst',firm:'BNY',date:'2027-01-02'})];
 a.sync.set('workspace',JSON.stringify(entries));assert.ok(await a.sync.flush());
 await b.sync.flush();await other.sync.flush();
 assert.deepEqual(JSON.parse(b.sync.get('workspace')),entries);
 assert.deepEqual(JSON.parse(other.sync.get('workspace')),[]);
 b.sync.set('workspace','[]');await b.sync.flush();await a.sync.flush();
 assert.deepEqual(JSON.parse(a.sync.get('workspace')),[]);
});

// Exact alert acknowledgement is independent of firstSeen chronology or
// publication order and uses the existing opaque workspace sync protocol.
const alertAPI=(await import('../workspace.js')).default;
const mockedAlert=(patch={})=>({id:'alert-test',type:'search',filter:{q:'analyst',mode:'full'},since:1000,...patch});
const alertRole=(id,at,status='active')=>({id,coData:{date:at},status});
const unread=(r,rows,values,canonical=id=>id)=>alertAPI.unseen(r,rows,alertAPI.read(values,canonical),Number,canonical).map(j=>j.id);
test('late records remain unread after marking only the previous snapshot seen',()=>{
 const r=mockedAlert(),values=[JSON.stringify(r)],a=alertRole('A',3000),b=alertRole('B',2000),c=alertRole('C',4000),same=alertRole('D',3000);
 assert.deepEqual(unread(r,[a],values),['A']);
 const result=alertAPI.acknowledge(values,r,[a,a]);assert.equal(result.count,1);
 assert.deepEqual(unread(r,[a,b,c,same],result.values),['B','C','D']);
 assert.equal(alertAPI.acknowledge(result.values,r,[a]).count,0);
 // Old timestamp receipts do not identify IDs: conservatively show once
 // rather than silently skip possibly never-displayed matches.
 const legacy={...r,seenThrough:3500};assert.deepEqual(unread(legacy,[a,b], [JSON.stringify(legacy)]),['A','B']);
});
test('alert scope matrix and expansion preserve exact receipts, with no automatic history by default',()=>{
 const rows=[alertRole('na',2000),alertRole('ha',500),alertRole('nc',2000,'expired'),alertRole('hc',500,'expired')];
 const r=mockedAlert(),base=[JSON.stringify(r)];
 for(const [history,closed,expected] of [[false,false,['na']],[true,false,['na','ha']],[false,true,['na','nc']],[true,true,['na','ha','nc','hc']]]){
  assert.deepEqual(unread({...r,includeHistory:history,includeClosed:closed},rows,base),expected);
 }
 const a=alertAPI.acknowledge(base,r,[rows[0]]).values,expanded={...r,includeHistory:true,includeClosed:true};
 const next=alertAPI.replace(a,expanded);
 assert.deepEqual(unread(expanded,rows,next),['ha','nc','hc']);
 const narrowed=alertAPI.replace(next,r);
 assert.deepEqual(unread(r,rows,narrowed),[]);
 const disabled=alertAPI.replace(narrowed,{...r,since:0});
 assert.equal(alertAPI.read(disabled).total,0);
 assert.equal(alertAPI.acknowledge(disabled,r,[rows[1]]).error,'stale');
 const restarted={...expanded,since:3000},fresh=alertAPI.replace(disabled,restarted);
 assert.deepEqual(unread(restarted,rows,fresh),['na','ha','nc','hc']);
 const removed=alertAPI.replace(alertAPI.acknowledge(fresh,restarted,rows).values,restarted,true);
 assert.deepEqual(removed,[]);
 // Current mode is part of the generation; an acknowledgement in Full
 // cannot accidentally consume Direct-mode matches.
 const direct={...r,filter:{...r.filter,mode:'direct'}};
 assert.deepEqual(unread(direct,rows,a),['na']);
 assert.equal(alertAPI.acknowledge(a,direct,[rows[0]]).error,'stale');
});
test('receipt chunks remain bounded, idempotent and canonical-deduplicated for a full-size historical snapshot',()=>{
 const r=mockedAlert({includeHistory:true,includeClosed:true}),base=[JSON.stringify(r)];
 const rows=Array.from({length:16776},(_,i)=>alertRole('ln:'+String(4000000000+i),2000));
 const first=alertAPI.acknowledge(base,r,rows);assert.equal(first.count,rows.length);
 assert.ok(first.values.length>1&&first.values.every(raw=>new TextEncoder().encode(raw).length<=500&&raw.length<=500));
 assert.equal(alertAPI.read(first.values).seen.get(alertAPI.generation(r)).size,rows.length);
 assert.equal(unread(r,rows,first.values).length,0);
 assert.deepEqual(alertAPI.acknowledge(first.values,r,rows).values,first.values);
 const replacement=id=>id===rows[0].id?'ln:9999999999':id;
 assert.deepEqual(unread(r,[alertRole('ln:9999999999',3000)],first.values,replacement),[]);
 const huge=Array.from({length:50000},(_,i)=>alertRole('ln:'+String(5000000000+i),2000));
 assert.equal(alertAPI.acknowledge(first.values,r,huge).error,'capacity');
 assert.equal(alertAPI.acknowledge(first.values,r,[alertRole('x'.repeat(1000),2000)]).error,'tooLong');
 assert.equal(unread(r,[huge[0]],first.values).length,1,'capacity refusal never hides undisplayed roles');
});
test('two devices union immutable alert receipts without moving since, and account-private removal cleans receipts',async()=>{
 const f=fixture(),a=f.client(),b=f.client(),other=f.client('beta'),r=mockedAlert({includeHistory:true,includeClosed:true}),get=c=>JSON.parse(c.sync.get('workspace'));
 a.sync.set('workspace',JSON.stringify([JSON.stringify(r)]));assert.ok(await a.sync.flush());assert.ok(await b.sync.flush());
 const roles=[alertRole('A',2000),alertRole('B',1500),alertRole('C',2500,'expired')];
 const aa=alertAPI.acknowledge(get(a),r,[roles[0]]),bb=alertAPI.acknowledge(get(b),r,[roles[1]]);
 a.sync.set('workspace',JSON.stringify(aa.values));b.sync.set('workspace',JSON.stringify(bb.values));
 assert.ok(await a.sync.flush());assert.ok(await b.sync.flush());assert.ok(await a.sync.flush());assert.ok(await other.sync.flush());
 assert.deepEqual(unread(r,roles,get(a)),['C']);assert.deepEqual(unread(r,roles,get(b)),['C']);
 assert.deepEqual(get(other),[]);assert.equal(get(a).map(JSON.parse).find(x=>x.type==='search').since,r.since);
 b.sync.set('workspace',JSON.stringify(alertAPI.replace(get(b),r,true)));assert.ok(await b.sync.flush());assert.ok(await a.sync.flush());
 assert.deepEqual(get(a),[]);assert.equal(alertAPI.acknowledge(get(a),r,roles).error,'stale');
});
test('a full-size historical acknowledgement round-trips through the real batched account sync',async()=>{
 const f=fixture(),a=f.client(),b=f.client(),r=mockedAlert({includeHistory:true,includeClosed:true}),get=c=>JSON.parse(c.sync.get('workspace'));
 const rows=Array.from({length:16776},(_,i)=>alertRole('ln:'+String(4000000000+i),i+1,i%2?'expired':'active'));
 const plan=alertAPI.acknowledge([JSON.stringify(r)],r,rows);
 assert.equal(plan.count,rows.length);assert.ok(plan.values.length>100);
 a.sync.set('workspace',JSON.stringify(plan.values));assert.ok(await a.sync.flush(),'large receipts must satisfy 500 chars per item and bounded HTTP request bodies');
 assert.ok(await b.sync.flush());assert.deepEqual(unread(r,rows,get(b)),[]);
 assert.deepEqual(unread(r,[alertRole('ln:9999999999',100)],get(b)),['ln:9999999999']);
 b.sync.set('workspace',JSON.stringify(alertAPI.replace(get(b),r,true)));assert.ok(await b.sync.flush());assert.ok(await a.sync.flush());assert.deepEqual(get(a),[]);
});

test('a late replacement map keeps independently saved successors when old ads were cleared',async()=>{
 const f=fixture(),device=f.client(),second=f.client();
 const old='ln:8100001',next='ln:8100002',third='ln:8100003',other='ln:8100004';
 const save=async item=>{device.sync.toggleFavorite(item);assert.ok(await device.sync.flush());};
 await save(old);await save(other);await save(next);await save(old);
 const rows=()=>f.sql.prepare('SELECT * FROM account_sync_changes ORDER BY revision').all();
 const original=rows();
 for(const client of [device,second]){
  client.sync.setJobReplacements({[old]:next});
  await client.sync.flush();
  assert.deepEqual(Array.from(client.sync.snapshot().favs),[next,other]);
  client.sync.setJobReplacements({[old]:next,[next]:third});
  assert.deepEqual(Array.from(client.sync.snapshot().favs),[third,other]);
  assert.equal(client.sync.pending().length,0);
 }
 assert.deepEqual(rows(),original,'reading a new mapping must not change stored favorites');
 assert.equal(second.sync.toggleFavorite(old),false,'intentional unstar now addresses the displayed successor');
 assert.equal(second.sync.pending()[0].item,third);
 await second.sync.flush();await device.sync.flush();
 assert.deepEqual(Array.from(device.sync.snapshot().favs),[other]);
});

test('an old-device removal stays local to its predecessor across offline replay and retry',async()=>{
 const f=fixture(),stale=f.client(),fresh=f.client(),other=f.client('beta');
 const old='ln:8200001',next='ln:8200002',edges={[old]:next};
 stale.sync.toggleFavorite(old);await stale.sync.flush();
 stale.offline(true);stale.sync.toggleFavorite(old);
 fresh.sync.toggleFavorite(next);await fresh.sync.flush();
 other.sync.toggleFavorite(old);await other.sync.flush();
 for(const c of [fresh,other])c.sync.setJobReplacements(edges);
 const reload=f.client('alpha',stale.store);
 reload.sync.setJobReplacements(edges);reload.loseAck();
 assert.equal(await reload.sync.flush(),false);
 assert.deepEqual(Array.from(reload.sync.snapshot().favs),[next]);
 assert.ok(await reload.sync.flush());await fresh.sync.flush();
 assert.deepEqual(Array.from(fresh.sync.snapshot().favs),[next]);
 fresh.sync.toggleFavorite(next);await fresh.sync.flush();await reload.sync.flush();
 assert.equal(reload.sync.snapshot().favs.length,0);
 assert.deepEqual(Array.from(other.sync.snapshot().favs),[next]);
});

test('late alias resolution respects the direction of confirmed replacements, not numeric ID order',()=>{
 const {sync}=fixture().client();
 const a='ln:8800003',b='ln:8800001',c='ln:8800002',alias='https://cn.linkedin.com/jobs/view/demo-8800001';
 const cases=[
  [[[a,true]],true],
  [[[a,true],[b,false]],false],
  [[[b,true],[a,false]],true],
  [[[a,true],[b,true],[c,false],[a,false]],false],
  [[[b,true],[alias,false],[a,false]],false],
  [[[alias,true],[a,false]],true],
  [[[b,true],[c,false],[c,true],[a,false]],true],
 ];
 sync.setJobReplacements({[a]:b,[b]:c});
 for(const [ops,expected] of cases){
  sync.rows.clear();
  for(const [i,[item,present]] of ops.entries())sync.rows.set(item,{kind:'favs',item,present,revision:i+1});
  assert.deepEqual(Array.from(sync.snapshot().favs),expected?[c]:[],JSON.stringify(ops));
 }
 sync.rows.clear();
 sync.rows.set(a,{kind:'favs',item:a,present:false,revision:2});
 sync.rows.set(b,{kind:'favs',item:b,present:true,revision:1});
 sync.setJobReplacements({[a]:c,[b]:c});
 assert.deepEqual(Array.from(sync.snapshot().favs),[],'no inferred order between siblings');
 sync.setJobReplacements({[a]:b,[b]:a});
 assert.deepEqual(Array.from(sync.snapshot().favs),[b],'cycles do not merge');
 sync.setJobReplacements({});
 assert.deepEqual(Array.from(sync.snapshot().favs),[b],'no mapping, no inheritance');
});
