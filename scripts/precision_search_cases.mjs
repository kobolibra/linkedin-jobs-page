import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../list-query.js';
const rows=[
 ['Summer Intern – Credit Risk','Citi','Hong Kong'],
 ['Internal Audit Manager','Citi','Shanghai'],
 ['Investment Banking Internship','HSBC','Hong Kong'],
 ['Credit Analyst (Fixed Income)','BlackRock','Singapore'],
 ['Market Risk Analyst','HSBC','Hong Kong'],
 ['市场风险管理实习生','中金公司','北京'],
 ['C++ Developer, Risk & Control','A.B. Partners','Tokyo'],
 ['Intern / Equity Research','China International','Shanghai'],
 ['Fixed','Income Management','Singapore']
].map(([title,comp,locationLabel],i)=>({title,comp,locationLabel,id:i,status:i===4?'expired':'active',region:'all',city:'all',age:2}));
const find=(q,options={})=>JobListQuery.query(rows,{q,age:'all',region:'all',city:'all',company:'all',...options}).indices;
for(const [q,expected] of [
 ['intern',[0,7]],['INTERN',[0,7]],['internal',[1]],['intern*',[0,1,2,7]],['internship',[2]],
 ['risk credit',[0]],['Risk AND credit',[0]],['risk OR audit AND manager',[0,1,4,6]],
 ['(risk OR audit) AND manager',[1]],['risk NOT analyst',[0,6]],['risk -analyst',[0,6]],
 ['NOT (intern* OR risk)',[3,5,8]],['"fixed income"',[3]],['“Fixed Income”',[3]],
 ['fixed income',[3,8]],['city:"Hong Kong" -firm:HSBC',[0]],['company:hsbc AND (title:risk OR title:internship)',[2,4]],
 ['风险 北京',[5]],['实习生 -北京',[]],['title:"C++"',[6]],['firm:"A.B. Partners"',[6]],['C++',[6]],
 ['market risk -city:"Hong Kong"',[]],['analyst -firm:HSBC',[3]],['-intern',[1,2,3,4,5,6,8]],
 ['"Credit Analyst (Fixed Income)"',[3]],['title:Ｃｒｅｄｉｔ',[0,3]]
])test('precision '+q,()=>assert.deepEqual(find(q),expected));
test('invalid syntax is visible and never broadens a search',()=>{
 for(const q of ['risk OR','risk AND','(','"risk','intern)','-','*','firm:','(((((((((((((((((audit)))))))))))))))))']){
  assert.ok(JobListQuery.compile(q).error,q);assert.deepEqual(find(q),[]);
 }
});
test('personal filters and scope are applied to every alternative',()=>{
 assert.deepEqual(find('intern OR risk',{activeOnly:true,blocked:['Citi'],favoriteOnly:true,favorites:[4,7]}),[7]);
});
test('pasted title separators do not turn the following word into an exclusion',()=>{
 for(const title of ['CFO - Financial Reporting Manager - VP','Asset Management - AI Product Manager']){
  const row={title};
  assert.equal(JobListQuery.compile(title).matches(row),true);
  assert.equal(JobListQuery.compile(title+' -manager').matches(row),false);
 }
 assert.deepEqual(find('Summer Intern – Credit Risk'),[0]);
 assert.deepEqual(find('intern -credit'),[7]);
});
