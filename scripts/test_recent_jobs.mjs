import test from 'node:test';
import assert from 'node:assert/strict';
import {recentJobs} from './recent_jobs.mjs';
import {anonymousBrowserAsset} from './browser_assets.mjs';
test('recent roles use a 30-day local calendar window with protected regional slices',()=>{
 const jobs=['2026-12-25','2026-11-26','2026-11-25','2026-12-26'].map(firstSeen=>({location:'SG',firstSeen,descriptionText:'private'}));
 const doc={jobs,updatedAt:'2026-12-24T16:00:00Z'};
 assert.equal(recentJobs(doc,'CN').length,0);
 assert.deepEqual(recentJobs(doc,'SG').map(j=>j.firstSeen),['2026-12-25','2026-11-26']);
 assert(!recentJobs(doc).some(j=>'descriptionText' in j));
 for(const region of ['CN','HK','SG','all'])assert.equal(anonymousBrowserAsset('/recent-'+region+'.json'),false);
});
