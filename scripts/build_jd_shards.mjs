import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildJdShards,buildPublicAssets} from './public_assets.mjs';
export {buildJdShards,jdShard} from './public_assets.mjs';

// This build runs in both GitHub deployment and Cloudflare Git integration.
// Keep the initial-render catalog fresh in either deployment path.
export function embedCompanyLogos(index='jobs-index.json',manifest='company-logos.json',state='data/company-logos/state.json'){
  if(!existsSync(index))return 0;
  const doc=JSON.parse(readFileSync(index,'utf8')),safe=src=>typeof src==='string'&&/^assets\/company-logos\/[a-f0-9]{24}\.(webp|svg)$/.test(src);
  let catalog={},records={};
  try{catalog=JSON.parse(readFileSync(manifest,'utf8'));}catch{}
  try{records=JSON.parse(readFileSync(state,'utf8'));}catch{}
  doc.companyLogos=catalog&&typeof catalog==='object'&&!Array.isArray(catalog)?Object.fromEntries(Object.entries(catalog).filter(([,src])=>safe(src))):{};
  doc.companyLogoFallback=records&&typeof records==='object'&&!Array.isArray(records)?Object.entries(records).map(([name,record])=>record?.status==='ready'&&record?.imageKind==='placeholder'?doc.companyLogos[name]:null).find(Boolean)||'':'';
  // Presentation URLs retain identity and meaningful query parameters only.
  for(const job of doc.jobs||[]){try{const url=new URL(job.link);if(/(^|\.)linkedin\.com$/i.test(url.hostname)&&['position','pageNum','refId','trackingId'].some(key=>url.searchParams.has(key))){for(const key of ['position','pageNum','refId','trackingId'])url.searchParams.delete(key);job.link=url.href;}}catch{}}
  delete doc.dataVersion;
  doc.dataVersion=createHash('sha256').update(JSON.stringify(doc)).digest('hex');
  writeFileSync(index,JSON.stringify(doc)+'\n');
  writeFileSync(resolve(index,'..','jobs-version.json'),JSON.stringify({dataVersion:doc.dataVersion})+'\n');
  return Object.keys(doc.companyLogos).length;
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){embedCompanyLogos();console.log(JSON.stringify(buildJdShards()));console.log('public_assets_verified '+JSON.stringify(buildPublicAssets()));}
