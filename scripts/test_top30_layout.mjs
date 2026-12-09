import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {computeLayout,buildSvg,DOMINANT_SHARE}=require('../top30-layout.js');
const {readFileSync}=require('node:fs');
const dates=require('../calendar-date.js');

const entry=(name,CN,HK,SG,age)=>[name,{total:CN+HK+SG,CN,HK,SG,ages:Array.from({length:CN+HK+SG},(_,i)=>age+i%5)}];

test('Top 30 uses whole Beijing calendar-day ages',()=>{
 const source=readFileSync(new URL('../top30-layout.js',import.meta.url),'utf8');
 assert.match(source,/const stamp = job\.firstSeen \|\| ''/);
 assert.doesNotMatch(source,/const stamp = job\.postingLastDate/);
 assert.match(source,/JobDates\?\.calendarAge\(stamp, now\)/);
 assert.equal(dates.calendarAge('2026-11-17',Date.parse('2026-11-17T15:55:00+08:00')),0);
 assert.equal(dates.calendarAge('2026-11-16',Date.parse('2026-11-17T15:55:00+08:00')),1);
});
test('Top 30 colour encodes the market holding at least 60% of an institution’s active roles',()=>{
 assert.equal(DOMINANT_SHARE,.6);
 const layout=computeLayout([
  entry('Mainland Bank',60,30,10,10),
  entry('Harbour Bank',10,70,20,20),
  entry('Lion Bank',5,5,40,30),
  entry('Balanced Bank',40,35,25,40),
  entry('Edge Bank',60,40,0,50)
 ]);
 assert.deepEqual(layout.points.map(p=>p.region),['CN','HK','SG','MIX','CN']);
 const svg=buildSvg(layout);
 for(const r of ['cn','hk','sg','mix'])assert.match(svg,new RegExp('bubble-row bubble-drill region-'+r));
 assert.doesNotMatch(svg,/fill="#/,'bubble paint comes from the shared region tokens, not inline palette colours');
 assert.match(svg,/data-cn="60" data-hk="30" data-sg="10"/,'the tooltip reads exact per-market counts');
});

test('bubble positions and sizes are unchanged by colour: exact mean/median projection and monotonic radius',()=>{
 const layout=computeLayout([entry('A',30,0,0,10),entry('B',0,20,0,30),entry('C',0,0,10,50)]);
 for(const p of layout.points){
  assert.equal(p.px,p.rawX);assert.equal(p.py,p.rawY);
 }
 const radii=layout.points.map(p=>p.r);
 assert.ok(radii[0]>radii[1]&&radii[1]>radii[2],'larger institutions always draw larger bubbles');
});

function countsInOverlap(frontX, frontY, frontRadius) {
 const layout = computeLayout([entry('Back',120,0,0,10), entry('Front',8,0,0,11)], {
  measureCount: text => ({ width: 6 * text.length, ascent: 7, descent: 0 })
 });
 for (const [p, x, y, r] of [
  [layout.points[0], 200, 200, 20], [layout.points[1], frontX, frontY, frontRadius]
 ]) {
  Object.assign(p, { px:x, py:y, rawX:x, rawY:y, r, labelBox:null });
 }
 const svg = buildSvg(layout);
 return Object.fromEntries([...svg.matchAll(/class="bubble-total" x="([^"]+)" y="([^"]+)" text-anchor="middle"[^>]*>(\d+)<\/text>/g)]
  .map(([,x,y,n]) => [n, [+x,+y]]));
}

test('a vertical overlap leaves the count centered when the actual digits clear the foreground', () => {
 const counts = countsInOverlap(200, 185, 10);
 assert.deepEqual(counts['120'], [200, 203.5]);
 assert.deepEqual(counts['8'], [200, 188.5]);
});

test('an obscured center moves the count into clear space within its own circle', () => {
 const counts = countsInOverlap(212, 200, 10);
 const [x, baseline] = counts['120'];
 const dx = Math.abs(x - 200) + 9, dy = Math.abs(baseline - 3.5 - 200) + 3.5;
 assert.ok(x < 200 && x + 9 < 212 - 10, 'the digits clear the circle in front');
 assert.ok(Math.hypot(dx, dy) < 20, 'all four text corners remain in the back circle');
 assert.deepEqual(counts['8'], [212, 203.5]);
});

test('a fully obscured count stays hidden while the foreground count remains visible', () => {
 const counts = countsInOverlap(200, 200, 18);
 assert.deepEqual(counts, { 8: [200, 203.5] });
});

test('a count that only fits at the smaller readable size is still rendered', () => {
 const layout = computeLayout([entry('Compact',120,0,0,10)], {
  measureCount: () => ({ width: 18, ascent: 7, descent: 0 })
 });
 layout.points[0].r = 10.5;
 assert.match(buildSvg(layout), /class="bubble-total"[^>]+\* 0\.9\)"[^>]*>120<\/text>/);
});
