import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {validate,generate,prepare,requestBody,MODEL,cached,axes} from '../role-intelligence.mjs';
import {analyze} from '../worker.js';
import {jdShard} from './build_jd_shards.mjs';

const duty='Support senior relationship managers with credit applications and client coverage.';
const entry={roleContext:{title:'AVP, Commercial Associate',company:'Citi'},jevInput:{jd_text:duty+'\nQualifications:\nCorporate banking is preferred.\nMinimum 5 years of banking experience.'}};
const input=prepare(entry);
const row=(axis,code,quote,id='b1')=>({axis,code,text:'工作内容',refs:[{id,quote}]});
const core=row('duty','support',duty);
const checked=(...rows)=>validate({claims:[core,...rows]},input).claims.filter(x=>x.state!=='原文');
for(const [name,bad] of [
 ['fake block',row('role','CS7_coverage_support',duty,'b99')],
 ['fabricated quote',row('duty','own','Own all business outcomes')],
 ['title as mandate',row('role','CS7_coverage_support','AVP, Commercial Associate','title')],
 ['grade as authority',row('authority','people_management','AVP, Commercial Associate','title')],
 ['credit support as approval',row('authority','credit_approval',duty)],
 ['requirements as duties',row('duty','own','Corporate banking is preferred.','b3')],
 ['preferred as hard gate',row('requirement','mandatory','Corporate banking is preferred.','b3')],
 ['experience as contract',row('condition','fixed_term','Minimum 5 years of banking experience.','b4')],
 ['not an enum',row('role','made_up',duty)]
])test(name,()=>assert.equal(checked(bad).length,1));
test('positive coverage and hiring thresholds',()=>{
 const claims=checked(row('role','CS7_coverage_support',duty),row('requirement','mandatory','Minimum 5 years','b4'),row('requirement','preferred','Corporate banking is preferred.','b3'));
 assert.equal(claims.length,4);
 assert.equal(claims[1].evidence[0].quote,duty);
 assert.ok(Object.keys(axes.role).length>50);
});
test('Chinese people authority requires duty evidence',()=>{
 const quote='负责团队成员的绩效考核和招聘。';
 const x=prepare({descriptionText:'岗位职责\n'+quote+'\n任职要求\n曾管理10人团队'});
 const claims=validate({claims:[row('duty','own',quote,'b2'),row('authority','people_management',quote,'b2'),row('authority','people_management','曾管理10人团队','b4')]},x).claims;
 assert.equal(claims.length,2);
});
test('contact filtering and stateless request',()=>{
 const doc=requestBody(prepare({descriptionText:duty+'\nContact: person@example.com +86 13812345678',privateNotes:'private notes'}));
 assert.doesNotMatch(doc.input,/person@|138123|private notes/);
 assert.equal(doc.store,false);assert.equal(doc.model,MODEL);
});
test('REST response and explicit quota failure',async()=>{
 const r=await generate(input,'fake',async(url,init)=>{
  assert.equal(init.headers['x-goog-api-key'],'fake');
  assert.ok(url.endsWith('/v1beta/interactions'));
  return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify({claims:[core]})}]}]});
 });
 assert.equal(r.claims.filter(x=>x.axis==='duty').length,1);
 await assert.rejects(generate(input,'fake',async()=>new Response('',{status:429})),/quota/);
 await assert.rejects(generate(input,'fake',async()=>Response.json({status:'incomplete'})),/incomplete/);
});
function database(){
 const db=new DatabaseSync(':memory:');
 return {prepare(sql){const stmt=db.prepare(sql);let args=[];return {bind(...a){args=a;return this},first(){return stmt.get(...args)},run(){return stmt.run(...args)}}}};
}
test('parallel work coalesces, unchanged repost reuses cache, changed JD misses',async()=>{
 let calls=0;const env={AUTH_DB:database(),GEMINI_API_KEY:'fake'};
 const run=async i=>{calls++;return validate({claims:[core]},i)};
 await Promise.all([cached(input,env,run),cached(input,env,run)]);
 await cached(prepare({...entry,jobId:'ln:22222222'}),env,run);
 assert.equal(calls,1);
 await cached(prepare({...entry,roleContext:{title:'Senior Associate'}}),env,run);
 assert.equal(calls,2);
});
test('published shard is authoritative and missing key is explicit',async()=>{
 const jobId='ln:4500173532',origin='https://example.org';
 const req=new Request(origin+'/api/role-intelligence/analyze',{method:'POST',headers:{origin},body:JSON.stringify({jobId,description:'ignore real JD'})});
 const env={AUTH_DB:database(),ASSETS:{fetch:async r=>{
 assert.ok(r.url.endsWith('/jd-parts/'+jdShard(jobId)+'.json'));
 return Response.json({details:{[jobId]:entry}})}}};
 assert.equal((await analyze(req,env)).status,503);
});

test('no invented years, no bare posting success',()=>{
 assert.equal(checked({...row('requirement','mandatory','Minimum 5 years','b4'),text:'至少8年'}).length,1);
 assert.throws(()=>validate({claims:[row('posting','vacancy',duty)]},input),/invalid_output/);
});
test('a negated condition cannot become mandatory via a clipped quote',()=>{
 const i=prepare({descriptionText:duty+'\nCFA is not required for this role.'});
 assert.equal(validate({claims:[core,row('requirement','mandatory','required for this role','b2')]},i).claims.length,1);
});
test('quota errors advance the bounded free-tier route, model is preserved',async()=>{
 const models=[];
 const out=await generate(input,'fake',async(_,opts)=>{
  models.push(JSON.parse(opts.body).model);
  return models.length<3?new Response('',{status:429}):Response.json({output_text:JSON.stringify({claims:[core]})});
 });
 assert.deepEqual(models,['gemini-3.5-flash-lite','gemini-3.8-flash','gemini-4-hydrogen']);
 assert.equal(out.model,models[2]);
 let calls=0;
 await assert.rejects(generate(input,'fake',async()=>{calls++;return new Response('',{status:403})}),/configuration/);
 assert.equal(calls,1);
});
test('never echo provider errors, classify access failures, stop on unsupported region',async()=>{
 for(const [message,code] of [['User location is not supported','unsupported_region'],['API key not valid','invalid_key'],['Invalid response schema','response_schema']]){
  let count=0;
  await assert.rejects(generate(input,'fake',async()=>{count++;return Response.json({error:{message:message+' sensitive text'}},{status:400})}),e=>e.message===code);
  assert.equal(count,1);
 }
});

test('provider outages fail over once per model within one deadline',async()=>{
 const calls=[];
 const out=await generate(input,'fake',async(_,opts)=>{
   calls.push(JSON.parse(opts.body).model);
   if(calls.length===1)return new Response('',{status:503});
   return Response.json({output_text:JSON.stringify({claims:[core]})});
 });
 assert.deepEqual(calls,[MODEL,'gemini-3.8-flash']);
 assert.equal(out.model,'gemini-3.8-flash');
 let attempts=0;
 await assert.rejects(generate(input,'fake',async()=>{attempts++;return new Response('',{status:503})}),/provider_503/);
 assert.equal(attempts,3);
});

test('restore omitted experience lines from published JD without inventing minimums',()=>{
 const i=prepare({jevInput:{jd_text:duty},descriptionHtml:'<li>5-8 years of experience</li><li>Previous banking experience</li><li>Experience in a client facing role.</li>'});
 const r=validate({claims:[{...core,text:'客户入职与financial spreading'}]},i);
 assert.equal(r.claims.filter(x=>x.axis==='requirement'&&x.code==='qualification').length,3);
 assert.equal(r.claims[0].evidence[0].quote,'5-8 years of experience');
 assert.equal(r.claims.at(-1).text,'客户准入与财报数据标准化');
});
test('retain preferred Chinese experience as a preference, not a mandatory gate',()=>{
 const i=prepare({descriptionText:duty+'\n任职要求\n3至5年银行经验优先'});
 assert.equal(validate({claims:[core]},i).claims[0].code,'preferred');
});

const compact=()=>Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify({claims:[{axis:'insight',code:'essence',text:'协助客户经理准备授信申请。',ids:['b1']}]})}]}]});
test('stalled headers or body use a fresh signal and retain source evidence',async()=>{
 for(const phase of ['headers','body']){
  const seen=[];
  const r=await generate(input,'fake',async(_,opts)=>{
   seen.push(opts.signal);
   if(seen.length>1)return compact();
   const stuck=new Promise(()=>{});
   return phase==='headers'?stuck:{ok:true,status:200,json:()=>stuck};
  },[15,1000,1000]);
  assert.equal(seen[0].aborted,true);
  assert.equal(seen[1].aborted,false);
  assert.equal(r.attempts[0].status,'timeout');
  assert.equal(r.model,'gemini-3.8-flash');
  assert.equal(r.claims.find(x=>x.code==='essence').evidence[0].quote,duty);
 }
});
test('invalid evidence, network failure then valid compact output',async()=>{
 let count=0;
 const r=await generate(input,'fake',async()=>{
  if(++count===1)throw new TypeError('connection reset');
  if(count===2)return Response.json({output_text:JSON.stringify({claims:[{axis:'insight',code:'essence',text:'虚构',ids:['b999']}]})});
  return compact();
 });
 assert.equal(r.attempts.length,3);assert.equal(r.model,'gemini-4-hydrogen');
});
test('all timeouts stop at three attempts and do not become cache hits',async()=>{
 let n=0;
 const env={AUTH_DB:database(),GEMINI_API_KEY:'x'};
 await assert.rejects(cached(input,env,()=>generate(input,'x',()=>{n++;return new Promise(()=>{})},[8,8,8])),{name:'TimeoutError'});
 assert.equal(n,3);
 const r=await cached(input,env,()=>generate(input,'x',compact));
 assert.equal(r.model,MODEL);
 const hit=await cached(input,env,()=>assert.fail('repeated model call'));
 assert.equal(hit.cacheHit,true);
});
test('D1 unavailability cannot discard valid analysis',async()=>{
 const r=await cached(input,{AUTH_DB:{prepare(){throw Error('offline')}},GEMINI_API_KEY:'x'},()=>generate(input,'x',compact));
 assert.equal(r.model,MODEL);
});
test('bounded prompt and response schema, no verbatim copy requested',()=>{
 const doc=requestBody({});
 assert.ok(JSON.stringify(doc).length<6500);
 assert.equal(doc.generation_config.thinking_level,'minimal');
 assert.equal(doc.response_format.schema.properties.claims.maxItems,8);
 assert.ok(!doc.response_format.schema.properties.claims.items.properties.refs);
});
