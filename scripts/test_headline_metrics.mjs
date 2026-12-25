/* New This Week has one definition for signed-in readers (app.js, full index)
   and guests (server-built preview payload). Both must agree exactly. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),dates=require('../calendar-date.js');
import {weeklyFlow as rawServerFlow,previewData,publicPreviewPayload} from './guest_preview.mjs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const app=read('app.js');
const start=app.indexOf('function weeklyFlow(');
const end=app.indexOf('/* Masthead and metric band',start);
assert.ok(start>=0&&end>start,'app.js defines weeklyFlow before the headline renderer');
const context={window:{JobDates:dates}};vm.runInNewContext(app.slice(start,end)+';globalThis.weeklyFlow=weeklyFlow;',context);
const FIXED_NOW=Date.parse('2026-11-17T04:00:00Z');
const browserFlow=(jobs,now=FIXED_NOW)=>context.weeklyFlow(jobs,now);
const serverFlow=(jobs,now=FIXED_NOW)=>rawServerFlow(jobs,now);
const plain=value=>JSON.parse(JSON.stringify(value));

test('browser and guest payload compute the same weekly flow on the real index',()=>{
 const index=JSON.parse(read('jobs-index.json'));
 const browser=plain(browserFlow(index.jobs)),server=serverFlow(index.jobs);
 assert.deepEqual(browser,server);
 assert.ok(server.current>0&&server.prior>0,'the real index has two comparable weeks');
 const payload=publicPreviewPayload(previewData(index,{},FIXED_NOW),index);
 assert.deepEqual(payload.previewOverview.weekly,plain(browserFlow(index.jobs,dates.timestamp(index.updatedAt))),'guest counts use the snapshot date');
});

test('weekly flow counts since-closed roles, excludes other regions and anchors on today independently of record updates',()=>{
 const rows=[
  {link:'a',location:'HK',firstSeen:'2026-11-15T10:00:00Z',pushTime:'2026-11-16T04:00:00Z'},
  {link:'b',location:'SG',firstSeen:'2026-11-14T10:00:00Z',jobStatus:'expired'},
  {link:'c',location:'CN',firstSeen:'2026-11-08T10:00:00Z'},
  {link:'d',location:'OTHER',firstSeen:'2026-11-15T10:00:00Z'},
  {link:'e',location:'CN',firstSeen:'invalid'},
  {link:'a',location:'HK',firstSeen:'2026-11-15T10:00:00Z'},
  {link:'f',location:'HK',firstSeen:'2026-10-20T10:00:00Z'}
 ];
 const expected={current:2,prior:1,end:'2026-11-17T04:00:00.000Z'};
 assert.deepEqual(plain(browserFlow(rows)),expected);
 assert.deepEqual(serverFlow(rows),expected);
 assert.equal(browserFlow([]),null);
 assert.equal(serverFlow([{location:'HK',firstSeen:'bad'}]),null);
});

test('homepage arithmetic mean uses firstSeen ages, independent of repost date',()=>{
 const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
 const dates=require('../calendar-date.js');
 const declaration=app.match(/^const meanOf=.*;$/m)?.[0];
 assert.ok(declaration);
 const meanOf=new Function(declaration+';return meanOf;')();
 const jobs=[
  {firstSeen:'2026-11-01',postingLastDate:'2026-11-16'},
  {firstSeen:'2026-11-11',postingLastDate:'2026-11-16'}
 ];
 const now=Date.parse('2026-11-17T15:00:00+08:00');
 const ages=jobs.map(job=>dates.calendarAge(job.firstSeen,now));
 assert.deepEqual(ages,[16,6]);
 assert.equal(meanOf(ages),11);
 assert.match(app,/const seenAt=j=>j\.firstSeen;/);
 assert.match(app,/const age=meanOf\(ages\),ageEl=/);
 assert.match(app,/Object\.entries\(postingHistoryDaily\)/);
});
test('recently closed additions count in the fixed weekly window',()=>{
 const rows=[
  {link:'active-old',location:'HK',firstSeen:'2026-11-01T03:00:00Z',pushTime:'2026-11-02T03:00:00Z'},
  {link:'closed-new',location:'CN',firstSeen:'2026-11-16',postingLastDate:'2026-11-16',jobStatus:'expired',expiredAt:'2026-11-17T03:00:00Z'}
 ];
 const actual=plain(browserFlow(rows));
 assert.equal(actual.current,1);
 assert.equal(actual.prior,0);
 assert.deepEqual(actual,serverFlow(rows));
 assert.equal(serverFlow(rows.filter(j=>j.jobStatus==='expired')).current,1);
});
test('week boundaries are exact Beijing calendar days, including midnight',()=>{
 const rows=[
  {link:'boundary',location:'CN',firstSeen:'2026-11-11',postingLastDate:'2026-11-11'},
  {link:'today',location:'CN',firstSeen:'2026-11-18',postingLastDate:'2026-11-18',pushTime:'2026-11-17T16:01:00Z'}
 ];
 const output={current:1,prior:1,end:'2026-11-17T16:01:00.000Z'};
 assert.deepEqual(plain(browserFlow(rows,Date.parse(output.end))),output);
 assert.deepEqual(serverFlow(rows,Date.parse(output.end)),output);
});

test('pure weekly additions ignore old reposts, retain expired additions, and subtract deletions',()=>{
 const old={link:'old',location:'CN',firstSeen:'2026-10-01',postingLastDate:'2026-11-17',pushTime:'2026-11-17',lastRepostedAt:'2026-11-17'};
 const recent={link:'recent',location:'HK',firstSeen:'2026-11-16',postingLastDate:'2026-11-17',jobStatus:'expired'};
 const first=[old,recent];
 assert.equal(browserFlow(first).current,1);
 assert.deepEqual(plain(browserFlow(first)),serverFlow(first));
 assert.equal(browserFlow([old]).current,0);
 assert.equal(serverFlow([old]).current,0);
 assert.equal(browserFlow([old,{...recent,jobStatus:'active'}]).current,1);
});

test('deleting or reposting the newest record cannot move the weekly window',()=>{
 const old={link:'old',location:'CN',firstSeen:'2026-11-09',pushTime:'2026-11-09'};
 const recent={link:'recent',location:'CN',firstSeen:'2026-11-17',pushTime:'2026-11-17'};
 const before=browserFlow([old,recent]),after=browserFlow([old]);
 assert.equal(before.current,1);assert.equal(after.current,0);
 assert.equal(before.prior,1);assert.equal(after.prior,1);
 assert.equal(before.end,after.end);
 assert.deepEqual(plain(after),serverFlow([old]));
});

test('crossing Beijing midnight without a new index keeps guest, member and list windows aligned',()=>{
 const updatedAt='2026-12-25T10:01:04Z',after=Date.parse('2026-12-25T16:10:00Z');
 const jobs=['2026-12-19','2026-12-19','2026-12-25'].map((firstSeen,i)=>({
  firstSeen,location:'SG',title:'Analyst',company:'Example',link:'https://sg.linkedin.com/jobs/view/'+(123456789+i),
  jobStatus:i===1?'expired':'active',employerType:i===0?'direct_employer':'recruitment_agency'
 }));
 const index={jobs,updatedAt,employerModeSchema:1};
 const payload=publicPreviewPayload(previewData(index,{},after),index,after);
 const snippet=app.slice(app.indexOf('  const asOf=',app.indexOf('function renderHeadline')),app.indexOf('  const weekEl='));
 for(const mode of ['full','direct','agency']){
  const rows=jobs.filter(j=>mode==='full'||(mode==='direct')===(j.employerType==='direct_employer'));
  const expected=rows.filter(j=>dates.calendarAge(j.firstSeen,updatedAt)<=6).length;
  const guest=mode==='full'?payload.previewOverview:payload.previewOverviewByMode[mode];
  const member=vm.runInNewContext(snippet+'flow',{window:{JobDates:dates},now:after,snapshotUpdatedAt:updatedAt,overview:null,weeklyFlow:browserFlow,allRows:rows});
  assert.equal(member.current,expected);
  assert.deepEqual(guest.weekly,plain(member));
 }
 assert.equal(serverFlow(jobs,after).current,1);
 assert.equal(previewData({...index,updatedAt:null},{},after).weekly.current,1);
});
