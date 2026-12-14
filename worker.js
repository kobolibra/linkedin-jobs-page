import { accountGate, privateResponse } from './account-auth.mjs';
import { VisitorCounter } from './scripts/visitor-counter.mjs';
export { VisitorCounter };
import {prepare,cached} from './role-intelligence.mjs';
const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 12;
const recentRequests = new Map();
function jsonResponse(status,body,headers={}){return new Response(JSON.stringify(body),{status,headers:{...JSON_HEADERS,...headers}});}
function allowedOrigin(req){const o=req.headers.get('origin');return Boolean(o)&&o===new URL(req.url).origin;}
function checkRateLimit(req){const key=req.headers.get('CF-Connecting-IP')||'anonymous',now=Date.now(),x=recentRequests.get(key)||{started:now,count:0};if(now-x.started>=RATE_WINDOW_MS){x.started=now;x.count=0;}x.count++;recentRequests.set(key,x);if(recentRequests.size>500)for(const [k,v] of recentRequests)if(now-v.started>RATE_WINDOW_MS)recentRequests.delete(k);return {ok:x.count<=RATE_LIMIT,retryAfter:Math.max(1,Math.ceil((x.started+RATE_WINDOW_MS-now)/1000))};}

export async function analyze(request,env){
 if(request.method!=='POST')return jsonResponse(405,{error:'method'});
 if(!allowedOrigin(request))return jsonResponse(403,{error:'origin'});
 const rate=checkRateLimit(request);
 if(!rate.ok)return jsonResponse(429,{error:'rate_limited'},{'Retry-After':String(rate.retryAfter)});
 if(Number(request.headers.get('content-length'))>512)return jsonResponse(413,{error:'size'});
 const id=(await request.json().catch(()=>null))?.jobId;
 if(typeof id!=='string'||!/^ln:\d{5,20}$/.test(id))return jsonResponse(400,{error:'job_id'});
 try{
   let hash=0;
   for(const char of id)hash=(hash*31+char.charCodeAt(0))>>>0;
   const path='/jd-parts/'+(hash%256).toString(16).padStart(2,'0')+'.json';
   const asset=await env.ASSETS.fetch(new Request(new URL(path,request.url)));
   const entry=asset.ok?(await asset.json()).details?.[id]:null;
   if(!entry)return jsonResponse(404,{error:'missing'});
   const input=prepare(entry);
   if(Object.values(input.blocks).filter(x=>x.section!=='metadata').map(x=>x.text).join('').length<40)return jsonResponse(422,{error:'thin'});
   const analysis=await cached(input,env);
   return jsonResponse(200,{analysis},{'X-Role-Cache':analysis.cacheHit?'hit':'miss'});
 }catch(e){
   if(e.message==='configuration')return jsonResponse(503,{error:'configuration'});
   if(e.message==='quota')return jsonResponse(429,{error:'quota'});
   if(e.name==='TimeoutError'||e.name==='AbortError')return jsonResponse(504,{error:'timeout'});
   const code=/^(?:unsupported_region|invalid_key|billing_required|response_schema|api_revision|model_unavailable|provider_[0-9]{3}|empty_output|incomplete|invalid_output)$/.test(e.message)
     ?e.message:e.name==='SyntaxError'?'invalid_json':e.message?.includes('D1_')?'cache_error':'analysis_failed';
   return jsonResponse(502,{error:code});
 }
}
async function serveFreshIndex(request,env){const response=await env.ASSETS.fetch(request);const headers=new Headers(response.headers);headers.set('cache-control','no-store, no-cache, must-revalidate');return new Response(response.body,{status:response.status,statusText:response.statusText,headers});}
const worker_default={async fetch(request,env){const gate=await accountGate(request,env);if(gate?.response)return gate.response;const respond=async()=>{const url=new URL(request.url);if(url.pathname==='/api/role-intelligence/analyze')return gate?.user?analyze(request,env):jsonResponse(401,{error:'login'});
if(url.pathname==='/api/jev/analyze')return jsonResponse(410,{error:'refresh_required'});if(url.pathname==='/')return serveFreshIndex(request,env);return env.ASSETS.fetch(request);};const response=await respond();return gate?.user?privateResponse(response):response;}};
export default worker_default;
