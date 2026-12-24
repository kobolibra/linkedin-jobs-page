import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {buildIndex,locate,summarize}=require('../cn-city-map.js');
const atlas=JSON.parse(readFileSync(new URL('../assets/maps/cn-cities.json',import.meta.url),'utf8'));
const index=buildIndex(atlas),job=(city,extra={})=>({city,location:'CN',jobStatus:'active',...extra});
const ids=(city,extra)=>locate(job(city,extra),index).sort();

test('atlas contains city boundaries, four merged municipalities and one undivided neutral Taiwan outline',()=>{
 assert.ok(atlas.cities.length>330);
 assert.equal(new Set(atlas.cities.map(c=>c.id)).size,atlas.cities.length);
 for(const id of ['110000','120000','310000','500000','710000'])assert.ok(index.byId.get(id)?.path.length>30,id);
 assert.equal(atlas.cities.filter(c=>c.id.startsWith('71')).length,1);
 assert.ok(!atlas.cities.some(c=>c.id.startsWith('TW')));
 assert.deepEqual(ids('Taoyuan'),[]);
 for(const city of atlas.cities){assert.ok(!/NaN|Infinity|undefined/.test(city.path+city.inset));assert.equal(city.point.length,2);}
 assert.ok(atlas.seaLines.length>20);
 assert.ok(index.byId.get('110000').point[1]<index.byId.get('310000').point[1]);
 assert.ok(index.byId.get('310000').point[1]<index.byId.get('440100').point[1]);
});
test('Chinese, romanized, apostrophe and city-suffix variants locate exact cities',()=>{
 for(const name of ['Shanghai','上海','上海市','Shanghai City'])assert.deepEqual(ids(name),['310000'],name);
 for(const name of ["Xi'an",'Xi’an','Xian','西安市'])assert.deepEqual(ids(name),['610100'],name);
 assert.deepEqual(ids('Nanshan District'),['440300']);
});
test('multi-city metropolitan labels count each explicitly involved city',()=>{
 assert.deepEqual(ids('Guangzhou–Foshan Metropolitan Area'),['440100','440600']);
 assert.deepEqual(ids('Hangzhou-Shaoxing Metropolitan Area'),['330100','330600']);
 assert.deepEqual(ids('Ningbo-Zhoushan Area'),['330200','330900']);
 assert.deepEqual(ids('Changzhou-Wuxi-Suzhou Metropolitan Area'),['320200','320400','320500']);
 assert.deepEqual(ids('广州、佛山'),['440100','440600']);
 assert.deepEqual(ids('Guangzhou and Foshan'),['440100','440600']);
 assert.deepEqual(ids('Guangzhou-Guangzhou Metropolitan Area'),['440100']);
});
test('ambiguous, missing, provincial, remote and partly unknown locations never get guessed',()=>{
 for(const name of ['','China','Guangdong','广东','Remote','Greater Bay Area','Suzhou','Guangzhou-Unknown Metropolitan Area','Tong Xian','Guangzhou District'])assert.deepEqual(ids(name),[],name);
 assert.deepEqual(ids('Suzhou',{locationRaw:'Suzhou, Jiangsu, China'}),['320500']);
 assert.deepEqual(ids('Suzhou',{locationRaw:'Suzhou, Anhui, China'}),['341300']);
 assert.deepEqual(ids('',{locationRaw:'Shanghai, China'}),['310000']);
});
test('only active CN jobs count; multi-city incidence never inflates distinct job totals',()=>{
 const s=summarize([job('Guangzhou-Foshan Metropolitan Area'),job('Guangzhou'),job('Shanghai'),job('Shanghai',{jobStatus:'expired'}),job('Shanghai',{location:'HK'}),job('Guangdong'),job('Taoyuan',{locationRaw:'Taoyuan, Hebei, China'})],atlas);
 assert.equal(s.total,5);assert.equal(s.mapped,3);assert.equal(s.multi,1);assert.equal(s.mentions,4);assert.equal(s.unmapped,2);
 assert.equal(s.counts.get('440100'),2);assert.equal(s.counts.get('440600'),1);assert.equal(s.counts.get('310000'),1);assert.equal(s.counts.get('710000'),undefined);
});
test('empty data summarizes to zero roles and no leading count',()=>{
 const s=summarize([],atlas);assert.equal(s.max,0);assert.equal(s.mapped,0);assert.equal(s.mentions,0);
});
test('map is appended after Top 30, starts collapsed, reuses the index and lazy-loads local geometry',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.ok(html.indexOf('id="cnCityMapTitle"')>html.indexOf('id="top50"'));
 assert.match(html,/id="cnCityMapToggle"[^>]+aria-expanded="false"/);assert.match(html,/id="cnCityMap" hidden/);
 const script=readFileSync(new URL('../cn-city-map.js',import.meta.url),'utf8');
 assert.match(script,/window\.__jobsDataPromise/);assert.doesNotMatch(script,/fetch\(['"]jobs-index/);
 assert.match(script,/api\.show=\(\)=>\{if\(window\.AuthGuest\)\{[^}]*return false;\}[^}]*panel\.hidden=false;return load\(\)/);assert.match(script,/AbortController/);
 assert.match(script,/async function load\(\) \{\s+if\(window\.AuthGuest\)return false;/);
 const pub=readFileSync(new URL('./public_assets.mjs',import.meta.url),'utf8');
 for(const file of ['cn-city-map.js','cn-city-map.css','assets/maps/cn-cities.json','assets/maps/NOTICE.txt'])assert.ok(pub.includes("'"+file+"'"));
});


test('city company totals deduplicate employers and share explicit cross-city incidence',()=>{
 const s=summarize([
  job('Guangzhou-Foshan Metropolitan Area',{company:'Acme'}),job('Guangzhou',{company:'Acme'}),
  job('Guangzhou-Foshan Metropolitan Area',{company:'HSBC'}),job('Foshan',{company:'Closed',jobStatus:'expired'}),
  job('Guangzhou',{company:'Elsewhere',location:'HK'}),job('Guangzhou',{company:'  '}),job('Guangdong',{company:'Unlocated'})
 ],atlas);
 assert.equal(s.counts.get('440100'),4);assert.equal(s.companies.get('440100').size,2);
 assert.equal(s.counts.get('440600'),2);assert.equal(s.companies.get('440600').size,2);
 assert.deepEqual([...s.companies.get('440100')].sort(),['Acme','HSBC']);
 assert.equal(s.companies.has('310000'),false);
});
test('company totals use the app canonical employer names when available',()=>{
 const saved=globalThis.canonicalCompany;
 globalThis.canonicalCompany=name=>String(name||'').trim().toUpperCase();
 try {
  const s=summarize([job('Dalian',{company:'Acme'}),job('Dalian',{company:' acme '}),job('Dalian',{company:'HSBC'})],atlas);
  assert.equal(s.counts.get('210200'),3);assert.equal(s.companies.get('210200').size,2);
 }finally{if(saved===undefined)delete globalThis.canonicalCompany;else globalThis.canonicalCompany=saved;}
});

test('ranking composition: every city splits into exclusive and shared roles that add up exactly',()=>{
 const s=summarize([
  job('Guangzhou-Foshan Metropolitan Area',{company:'HSBC'}),job('Guangzhou-Foshan Metropolitan Area',{company:'HSBC'}),
  job('Guangzhou',{company:'Citi'}),job('Foshan',{company:'Citi'}),job('Shanghai',{company:'HSBC'}),
  job('Changzhou-Wuxi-Suzhou Metropolitan Area',{company:'UBS'})
 ],atlas);
 for(const [id,count] of s.counts){
  const own=s.exclusive.get(id)||0,shared=[...(s.partners.get(id)||new Map()).values()];
  assert.ok(own<=count,id);
  assert.equal([...(s.companyCounts.get(id)||new Map()).values()].reduce((a,b)=>a+b,0),count,'institution counts add up to the city count: '+id);
  if(own<count)assert.ok(shared.length>0,'a city with shared roles names its partner cities: '+id);
 }
 assert.equal(s.exclusive.get('440100'),1);assert.equal(s.counts.get('440100'),3);
 assert.equal(s.partners.get('440100').get('440600'),2,'Guangzhou shares exactly the two metro roles with Foshan');
 assert.equal(s.partners.get('440600').get('440100'),2,'partner counts are symmetric');
 assert.equal(s.partners.get('320400').get('320200'),1);assert.equal(s.partners.get('320400').get('320500'),1);
 assert.equal(s.exclusive.get('310000'),1);assert.equal(s.partners.has('310000'),false);
 assert.equal(s.companyCounts.get('440100').get('HSBC'),2);
});

test('Citywalk discloses unlocated roles, keeps exact selected summary, and exposes both full rankings',()=>{
 const script=readFileSync(new URL('../cn-city-map.js',import.meta.url),'utf8');
 assert.match(script,/只标注到省份或“中国”，未计入地图与排名/);
 assert.match(script,/pct\(count\/s\.mapped\)/,'selected city share uses the mapped denominator');
 assert.match(script,/cn-map-summary-meta/);
 assert.match(script,/fact\(english\?'This city only':'仅此城市',number\(own\)\)/,'exclusive role count remains available');
 assert.match(script,/switchRanking\('cities'\)/);assert.match(script,/switchRanking\('employers'\)/);
 assert.match(script,/s\.companyCounts\.get\(id\)/,'complete employer ranking follows the selected city');
 assert.match(script,/if\(zooms\.length\)panel\.append\(zoomRow\)/,'the three large regional charts follow the main map/search composition');
 assert.match(script,/cn-map-rank-more/);
});

test('Citywalk draws China as province shapes derived from the city boundaries',()=>{
 assert.equal(atlas.provinces.length,34,'31 provinces, Taiwan, Hong Kong and Macau');
 assert.deepEqual([...new Set(atlas.cities.map(c=>c.province))].sort(),atlas.provinces.map(p=>p.id).sort());
 for(const p of [...atlas.provinces,...atlas.insetProvinces])assert.match(p.path,/^M[\d.,LMZ-]+Z$/,p.id);
 assert.ok(atlas.insetProvinces.some(p=>p.id==='46'),'the South China Sea inset keeps Hainan');
 const script=readFileSync(new URL('../cn-city-map.js',import.meta.url),'utf8');
 assert.match(script,/atlas\.provinces/);assert.match(script,/cn-map-ledger/);assert.match(script,/cn-map-bubble-ring/);
 assert.match(script,/name:'长三角'/);assert.match(script,/name:'珠三角'/);assert.match(script,/name:'京津冀'/);
 assert.match(script,/filter\(z=>z\.cities\.length>1\)/,'a close-up appears only for a cluster of two or more located cities');
});
