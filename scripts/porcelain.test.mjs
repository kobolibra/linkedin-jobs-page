import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {windows} from './breadth_windows.mjs';
import {anonymousBrowserAsset} from './browser_assets.mjs';
import market from '../market-width.js';
import top30 from '../top30-layout.js';
import dates from '../calendar-date.js';

test('only aggregate asset is anonymous',()=>{
 assert.ok(anonymousBrowserAsset('/breadth.json'));
 for(const path of ['/jobs-index.json','/jobs-details.json','/jd-parts/00.json','/preview-index.json','/guest-resume.js'])assert.equal(anonymousBrowserAsset(path),false);
});
test('no forced cascade overrides',()=>{
 for(const file of readdirSync('.').filter(n=>n.endsWith('.css')))assert.doesNotMatch(readFileSync(file,'utf8'),/!\s*important/i,file);
});
test('neutral tiles carry no counts and normal positive tiles preserve relative area',()=>{
 const tiles=market.marketTiles([0,3,1,...Array(15).fill(0)]);
 assert.equal(tiles.length,18);
 const active=tiles.filter(t=>!t.zero);
 assert.deepEqual(active.map(t=>t.count).sort(),[1,3]);
 const area=n=>active.find(t=>t.count===n).w*active.find(t=>t.count===n).h;
 assert.ok(Math.abs(area(3)/area(1)-3)<.001);
 const muted=market.marketTiles(Array(18).fill(0));
 assert.equal(muted.length,18);
 assert.ok(muted.every(t=>t.count===0&&t.zero));
});
test('rolling counts agree with original first-seen dates across regions and modes',()=>{
 const index=JSON.parse(readFileSync('jobs-index.json'));
 const series=windows(index);
 for(const mode of ['full','direct','agency']){
  assert.equal(Object.keys(series[mode]).length,30);
  for(const end of [Object.keys(series[mode])[0],dates.addDays(dates.key(index.updatedAt),-1)]){
   for(const n of [7,30]){
    const start=dates.addDays(end,1-n);
    const expected={};
    for(const key of ['all','CN','HK','SG'])expected[key]=Array(18).fill(0);
    for(const j of index.jobs){
     if(mode!=='full'&&(j.employerType==='direct_employer')!==(mode==='direct'))continue;
     const day=dates.key(j.firstSeen),k=market.firmIndex(j.company);
     if(k<0||day<start||day>end||!['CN','HK','SG'].includes(j.location))continue;
     expected.all[k]++;expected[j.location][k]++;
    }
    assert.deepEqual(series[mode][end][n],expected);
   }
  }
 }
 const sample=windows({updatedAt:index.updatedAt,jobs:[{firstSeen:index.updatedAt}]});
 assert.equal(sample.full[dates.key(index.updatedAt)][7],undefined);
});

test('Top 30 tries collision-free labels beyond the highest ranks and preserves readable small bubbles',()=>{
 const entries=Array.from({length:30},(_,i)=>{
  const total=90-i*3;return ['Firm '+i,{total,CN:total,HK:0,SG:0,ages:Array(total).fill(4*i+1)}];
 });
 for(const [width,phone] of [[640,true],[1016,false]]){
  const {points}=top30.computeLayout(entries,{width,phone});
  const labeled=points.filter(p=>p.labelBox);
  assert.ok(labeled.length>=24,'rank alone must not hide a name with room');
  assert.ok(points.every((p,i)=>p.total===entries[i][1].total&&p.r>=6));
  assert.ok(points.every((p,i)=>i===0||p.r<points[i-1].r));
 }
});
