import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {validate,generate,prepare,requestBody,MODEL,cached,axes,resolveSources,decisionBrief} from '../role-intelligence.mjs';
import {analyze} from '../worker.js';
import {jdShard} from './build_jd_shards.mjs';

const duty='Support senior relationship managers with credit applications and client coverage.';
const entry={roleContext:{title:'AVP, Commercial Associate',company:'Citi'},jevInput:{jd_text:duty+'\nQualifications:\nCorporate banking is preferred.\nMinimum 5 years of banking experience.'}};
const input=prepare(entry);
const row=(axis,code,quote,id='b1')=>({axis,code,text:'工作内容',refs:[{id,quote}]});
const core={...row('duty','support',duty),text:'协助客户经理处理授信申请'};
const empty={code:'unknown',ids:[]};
const draft=(extra={})=>({
 posting:{code:'vacancy',ids:['b1']},role:empty,business:empty,
 essence:{zh:'为客户经理提供授信申请支持。',ids:['b1']},
 duty:{code:'support',zh:core.text,ids:['b1']},authority:empty,team:empty,
 value:{zh:'',ids:[]},risk:{...empty,zh:''},gates:[],verify:{zh:'',ids:[]},...extra
});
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
 assert.deepEqual(claims.map(x=>[x.code,x.evidence[0].id]),[['own','b2'],['people_management','b2']]);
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
  return Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(draft())}]}]});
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
  return models.length<3?new Response('',{status:429}):Response.json({output_text:JSON.stringify(draft())});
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
   return Response.json({output_text:JSON.stringify(draft())});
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

const compact=()=>Response.json({status:'completed',steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(draft())}]}]});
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
  if(count===2)return Response.json({output_text:JSON.stringify(draft({essence:{zh:'虚构',ids:['b999']}}))});
  return compact();
 });
 assert.deepEqual(r.attempts.map(x=>x.reason),['network','invalid_output',undefined]);assert.equal(r.model,'gemini-4-hydrogen');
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
 const schema=doc.response_format.schema;
 assert.equal(schema.properties.gates.maxItems,3);
 for(const k of ['essence','business','role','duty','team','authority','value','risk']){
   assert.ok(schema.required.includes(k));
   assert.equal(schema.properties[k].properties.ids.maxItems,2);
   assert.ok(!schema.properties[k].properties.refs);
 }
});

const brief=(jd,...claims)=>validate({claims:[{...core,refs:[{id:'b1',quote:jd.split('\n')[0]}]},...claims]},prepare({descriptionText:jd})).claims;
test('bilingual middle-office JD: ten years once, ETF preferred, no substitute path',()=>{
 const en='10+ years of relevant work experience in asset management or a related industry, ideally with ETF operations experience.';
 const zh='10 年以上资产管理行业或相关行业相关工作经验，最好具备ETF运营经验。';
 const jd=[duty,en,zh].join('\n');
 for(const supplied of [[],[{...row('requirement','alternative',zh,'b3'),text:'10 年以上资管或相关行业经验'}],
   [{...row('requirement','alternative',en,'b2'),text:en},{...row('requirement','alternative',zh,'b3'),text:zh}]]){
   const rows=brief(jd,...supplied,{...row('requirement','preferred',en,'b2'),text:'ETF运营经验优先'});
   const gate=rows.filter(x=>x.axis==='requirement');
   assert.deepEqual(gate.map(x=>x.code),['qualification','preferred']);
   assert.match(gate[0].text,/10.*资/);
   assert.doesNotMatch(gate[0].text,/ETF/);
   assert.equal(gate[0].evidence.length,2);
 }
});
test('area lists, qualifications in lieu, and independent tenures stay distinct',()=>{
 const list='5+ years of experience in financial services, data management, data analysis, or related areas.';
 const degree='Degree or equivalent qualifications.';
 const rows=brief([duty,list,'5年团队管理经验',degree].join('\n'),row('requirement','alternative',degree,'b4'));
 assert.deepEqual(rows.filter(x=>x.axis==='requirement').map(x=>x.code),['qualification','qualification','alternative']);
});
test('FSS head is securities operations, with no forced change to custody or bank payments',()=>{
 const fss='Accountable for Securities Services Operations including custody and clearing operations.';
 const bank='Manage retail loan and deposit processing for clients.';
 for(const [source,code,want] of [[fss,'OP1_banking_operations','OP2_securities_fund_services'],[fss,'OP6_custody','OP6_custody'],[bank,'OP1_banking_operations','OP1_banking_operations'],[duty,'CS1_relationship_management','CS7_coverage_support']]){
  const tag=brief(source,row('role',code,source)).find(x=>x.axis==='role');
  assert.equal(tag.code,want);assert.equal(tag.text,axes.role[want]);assert.equal(tag.label,tag.text);
 }
});
test('reject unsupported approval in summary, employer-only business, outsourced vendors as a contract and generic gaps',()=>{
 const vendor='Oversee outsourced activity and manage service standards.';
 const r=validate({claims:[core,{...row('insight','essence',duty),text:'独立审批授信。'},
   row('business','asset_management','Asset Management','company'),row('condition','outsourced',vendor,'b2'),
   {...row('insight','verify',duty),text:'未披露层级、薪资、团队规模。'}]},
   prepare({descriptionText:duty+'\n'+vendor,roleContext:{company:'Asset Management'}}));
 assert.deepEqual(r.claims.map(x=>x.code),['support']);
});
test('proof is advice tied to a duty, with one question and at most three gates',()=>{
 const lines=[duty,'CFA preferred.','Mandarin is required.','Fixed-term contract.','Minimum 6 years of banking experience.'];
 const proof={...row('insight','proof',duty),text:'用一笔授信申请展示材料核验和补件过程。'};
 const rows=brief(lines.join('\n'),row('requirement','preferred',lines[1],'b2'),
   row('requirement','mandatory',lines[2],'b3'),row('condition','fixed_term',lines[3],'b4'),
   proof,{...proof,text:'准备第二个案例。'},{...row('insight','verify',duty),text:'由谁签署授信建议？'});
 assert.deepEqual(rows.filter(x=>x.axis==='condition'||x.axis==='requirement').map(x=>x.code),['mandatory','mandatory','fixed_term']);
 assert.deepEqual(rows.filter(x=>x.axis==='insight').map(x=>x.code),['proof','verify']);
 assert.ok(!checked({...proof,refs:[{id:'b4',quote:'Minimum 5 years'}]}).some(x=>x.code==='proof'));
});

test('compact codes, missing role, and English placeholders in provider output',()=>{
 const jd='Accountable for the management of Securities Services Operations in China.';
 const i=prepare({descriptionText:jd});
 const essence={axis:'insight',code:'essence',zh:'统管中国区证券服务运营。',ids:['b1']};
 for(const role of [empty,{code:'OP2',ids:['b1']}])for(const zh of ['Lead','analyze']){
   const raw=draft({essence,role,duty:{code:'own',zh,ids:['b1']}});
   const result=validate(resolveSources(raw,i),i);
   assert.deepEqual(result.claims.map(x=>x.code),['essence','OP2_securities_fund_services']);
 }
});
test('multi-service middle office is broader than trade support, experience alone cannot assign a business',()=>{
 const jd='Lead end-to-end middle office operations: settlement, cash and asset servicing.';
 const exp='10+ years of asset management experience.';
 const rows=brief(jd+'\n'+exp,row('role','OP5_trade_support',jd),row('business','asset_management',exp,'b2'));
 assert.equal(rows.find(x=>x.axis==='role').code,'OP2_securities_fund_services');
 assert.ok(!rows.some(x=>x.axis==='business'));
 const specialist='Support traders with trade confirmations and allocations.';
 assert.ok(brief(specialist,row('role','OP5_trade_support',specialist)).some(x=>x.code==='OP5_trade_support'));
});

function report(lines,fields={},title='VP'){
 const src=prepare({descriptionText:lines.join('\n'),roleContext:{title}});
 return validate(resolveSources(draft(fields),src),src).claims;
}
const codeOf=(rows,axis)=>rows.find(r=>r.axis===axis)?.code;
for(const [sample,want] of [
 ['Lead the team to deliver trade settlement and asset servicing.','team_lead'],
 ['Mentor junior analysts on data quality controls.','informal_mentor_or_lead'],
 ['Conduct annual performance reviews for team members.','people_manager'],
 ['直属下属包括两名团队经理，负责团队绩效。','manager_of_managers'],
 ['This role has no direct reports.','no_reports'],
 ['Manage client relationships and outsourced vendor contracts.',undefined],
 ['Prior experience leading a team is preferred.',undefined],
 ['Lead regional transformation projects and manage the budget.',undefined],
 ['Report to the Head of Operations and review monthly reports.',undefined],
 ['Monitor performance of operations and vendor service levels.',undefined]
])test('management evidence: '+sample,()=>{
 const rows=report([duty,sample],{team:{code:'people_manager',ids:['b2']}},'Director, Head of Operations');
 assert.equal(codeOf(rows,'team'),want);
});
test('direct reports, delivery leadership and professional judgement remain independent',()=>{
 const lines=['Own end-to-end securities services operations and custody settlement.',
 'Lead the team to improve processes.','Manage 5 direct reports.','Own the budget for regional operations.',
 'This role involves rotating shifts.','Minimum 5 years of banking experience.','CFA is preferred.'];
 const rows=report(lines,{
   essence:{zh:'为托管客户负责端到端交收。',ids:['b1']},
   role:{code:'OP2',ids:['b1']},business:{code:'securities_services',ids:['b1']},
   duty:{code:'own',zh:'主导托管交收，负责流程改进。',ids:['b1','b2']},
   authority:{code:'budget_authority',ids:['b4']},team:{code:'people_manager',ids:['b3']},
   value:{zh:'贯通托管交收与流程改进，可积累跨环节运营治理经验。',ids:['b1','b2']},
   risk:{code:'shift',zh:'岗位需要轮班，需核对夜间覆盖安排。',ids:['b5']},
   gates:[{code:'mandatory',zh:'至少5年银行经验。',ids:['b6']},{code:'preferred',zh:'持有CFA优先。',ids:['b7']}],
   verify:{zh:'轮班是否包含周末？',ids:['b5']}
 });
 for(const code of ['OP2_securities_fund_services','securities_services','own','budget_authority','people_manager','career_capital','shift','mandatory','preferred','verify','essence'])assert.ok(rows.some(r=>r.code===code),code);
 assert.ok(rows.every(r=>r.evidence.every(e=>lines.includes(e.quote))));
});
test('explicitly no reports and conflicting supervision are handled without assuming seniority',()=>{
 const lines=[duty,'This role has no direct reports.','Lead a team to manage settlement.'];
 assert.match(report(lines).find(x=>x.axis==='team').text,/交付.*无直属/);
 assert.equal(codeOf(report([...lines,'Manage 4 direct reports.']),'team'),'conflict');
 assert.equal(codeOf(report([duty,'Qualifications','Manage 4 direct reports.']),'team'),undefined);
});
test('employment contract in title survives independently from five years of experience',()=>{
 const rows=report([duty,'5 years of relevant experience.'],{},'Manager, Regulatory Reporting (3-year fixed term)');
 assert.match(rows.find(x=>x.axis==='risk').text,/3年固定期限/);
 assert.match(rows.find(x=>x.axis==='requirement').text,/5 years/);
 assert.equal(codeOf(report([duty,'Oversee outsourced vendors and review contracts.'],{risk:{code:'contingent',zh:'本人属于外包岗',ids:['b2']}}),'risk'),undefined);
});
test('no invented value, authority, team, structural risk or promotion from a title',()=>{
 const rows=report([duty,'Requirements','Minimum 5 years of team management experience.'],{
  value:{zh:'积累审批经验后可直接晋升总监',ids:['b3']},
  duty:{code:'decide',zh:'负责作出最终的授信决定',ids:['b1']},
  risk:{code:'mismatch',zh:'职责与职称明显不符',ids:['b1']},team:{code:'people_manager',ids:['b3']}
 },'VP, Private Banking');
 assert.equal(codeOf(rows,'business'),'private_banking');
 assert.deepEqual(rows.filter(x=>['duty','team','risk'].includes(x.axis)||x.code==='career_capital'),[]);
});
test('talent pool is not a concrete vacancy, even with apparent managerial duties',()=>{
 const rows=report(['Join our talent pool to lead the team.'],{
 posting:{code:'talent_pool',ids:['b1']},essence:{zh:'人才储备，未列明当前空缺。',ids:['b1']}
 });
 assert.deepEqual(rows.map(x=>x.code),['talent_pool','essence']);
});

test('objective setting for direct reports and compact minimum in long bullet survive cleaning',()=>{
 const title='Head of Finance Operations';
 const task='Lead the team to deliver custody settlement.';
 const people='Sets and aligns job descriptions and objectives for direct reports and provides performance feedback.';
 const exp='Market Knowledge: understand securities services. Minimum15 years + of relevant experience';
 const input=prepare({roleContext:{title},jevInput:{jd_text:task},descriptionText:[task,people,exp].join('\n')});
 const rows=validate(resolveSources(draft(),input),input).claims;
 const team=rows.find(x=>x.axis==='team');
 assert.equal(team.code,'people_manager');
 assert.equal(team.evidence[0].quote,people);
 const gate=rows.find(x=>x.axis==='requirement');
 assert.equal(gate.code,'mandatory');
 assert.equal(gate.text,'至少15年相关经验');
 assert.equal(gate.evidence[0].quote,exp);
});
test('infer AMC from mandate and portfolio stakeholders together, never from initials alone',()=>{
 const jd=['Lead the team to deliver end-to-end middle office operations.','Partner with portfolio managers.',
 'Oversee offshored activity and ensure standards.','Manage process improvement projects.'];
 const rows=report(jd,{value:{zh:'积累跨境基金清算体系建设经验',ids:['b1','b4']}},'AMC Middle Office');
 assert.equal(codeOf(rows,'team'),'team_lead');
 assert.equal(codeOf(rows,'business'),'asset_management');
 assert.equal(codeOf(rows,'risk'),'dependency');
 assert.doesNotMatch(rows.find(x=>x.code==='career_capital').text,/跨境/);
 assert.equal(codeOf(report(jd.slice(0,1),{},'AMC Middle Office'),'business'),undefined);
});
test('APAC production support plus backup distinguishes coverage from confirmed overtime',()=>{
 const rows=report(['Provide production data support during APAC hours and backup support for global teams.',
 '5+ years of experience in financial services, data management, data analysis, or related areas.']);
 assert.equal(codeOf(rows,'risk'),'coverage');
 assert.match(rows.find(x=>x.axis==='requirement').text,/数据分析.*5年以上/);
 assert.equal(codeOf(report(['Support APAC data feeds and operations.']),'risk'),undefined);
});

test('paired mandate evidence restores value on an existing result without a provider call',async()=>{
 const lines=['Accountable for end-to-end delivery of custody and clearing operations.',
  'Set objectives for direct reports and give feedback.',
  'Acts as escalation point for country level operational incidents.'];
 const input=prepare({descriptionText:lines.join('\n')});
 const old={taxonomyVersion:'ri-8.1.0',claims:report(lines,{role:{code:'OP2',ids:['b1']},
   duty:{code:'own',zh:'对日常证券交付结果负责',ids:['b1']}})};
 const env={AUTH_DB:{prepare(){return {run(){},bind(){return this},first(){return {payload:JSON.stringify(old)}}}}}};
 const r=await cached(input,env,()=>assert.fail('cache hit must not invoke provider'));
 assert.equal(r.cacheHit,true);
 assert.equal(r.taxonomyVersion,'ri-8.2.0');
 assert.deepEqual(r.claims.find(x=>x.code==='career_capital').evidence.map(x=>x.id),['b1','b2']);
 assert.equal(r.claims.find(x=>x.axis==='duty').evidence[1].id,'b3');
 assert.deepEqual(decisionBrief(r,input),r);
});
test('do not inflate product breadth, invent HR authority or drop explicit licensing',()=>{
 const lines=['Lead the team in end-to-end middle office operations, settlement and asset servicing.',
  'Perform process improvement and design new procedures.',
  'Oversee outsourced services.','Hold AMAC qualification.'];
 const input=prepare({descriptionText:lines.join('\n')});
 const claims=report(lines,{role:{code:'OP2',ids:['b1']},duty:{code:'own',zh:'带队处理日常交收任务',ids:['b1']},
   value:{zh:'主导全品类运营与复杂交付工作。',ids:['b2']},verify:{zh:'直接下属数量是多少？',ids:['b1']}});
 const r=decisionBrief({claims},input);
 assert.match(r.claims.find(x=>x.code==='career_capital').text,/流程设计/);
 assert.ok(!r.claims.some(x=>x.text.includes('全品类')));
 assert.match(r.claims.find(x=>x.code==='verify').text,/是否/);
 assert.equal(r.claims.find(x=>x.code==='licence').evidence[0].id,'b4');
 assert.deepEqual(decisionBrief(r,input),r);
});
