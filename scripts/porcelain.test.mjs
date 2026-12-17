import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {windows} from './breadth_windows.mjs';
import {anonymousBrowserAsset} from './browser_assets.mjs';
import market from '../market-width.js';
import dates from '../calendar-date.js';

test('only aggregate asset is anonymous',()=>{
 assert.ok(anonymousBrowserAsset('/breadth.json'));
 for(const path of ['/jobs-index.json','/jobs-details.json','/jd-parts/00.json','/preview-index.json','/guest-resume.js'])assert.equal(anonymousBrowserAsset(path),false);
});
test('no forced cascade overrides',()=>{
 for(const file of readdirSync('.').filter(n=>n.endsWith('.css')))assert.doesNotMatch(readFileSync(file,'utf8'),/!\s*important/i,file);
});
test('area has no artificial floor or zero placeholders',()=>{
 const tiles=market.marketTiles([0,3,1,...Array(15).fill(0)]);
 assert.equal(tiles.length,2);
 const areas=tiles.map(t=>t.w*t.h);
 assert.ok(Math.abs(areas[0]/areas[1]-3)<.001);
 assert.equal(market.marketTiles([0,0]).length,0);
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
