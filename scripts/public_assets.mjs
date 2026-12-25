import {writeFileSync,cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {recentJobs} from './recent_jobs.mjs';
import {buildGuestPreview} from './guest_preview.mjs';

// Only browser assets belong in the Worker static asset bundle.
// Worker entry points, provider rules, build inputs and repository metadata stay private.
export const PUBLIC_FILES = [
  'preview-index.json', 'auth-guest.js', 'auth-guest.css', 'guest-resume.js', 'auth-login-design.css', 'account.js', 'account-sync.js', 'auth-login.js', 'auth.css', 'account-identity.css', 'login.html', 'privacy.html', 'about.html', 'about.css', 'about.js','locale.js','breadth.json',
  'site.webmanifest', 'favicon.ico', 'apple-touch-icon.png', 'index.html', '_headers', 'jobs-index.json', 'jobs-version.json', 'company-logos.json',
  'cn-city-map.js', 'cn-city-map.css', 'market-width.js', 'market-width.css', 'assets/maps/cn-cities.json', 'assets/maps/NOTICE.txt',
  'calendar-date.js', 'employer-mode.js', 'job-store.js', 'list-query.js', 'list-view.js', 'job-applications.js', 'job-applications.css',
  'tokens.css','components.css','interactions.js','workspace.js', 'workspace.css', 'app.js', 'company-insight.js', 'company-logos.js', 'editorial-mapping.js',
  'guestbook.js', 'row-fixes.js', 'row-hover.js', 'salary-display.js', 'top30-layout.js',
  'ui-refinement.js', 'visitor-count.js', 'layout-fixes.css', 'styles-company.css',
  'styles-list.css', 'styles-refinement.css', 'styles.css', 'next-journey-masthead.css', 'home.css',
];
const optional = new Set(['CNAME', 'robots.txt', 'sitemap.xml', '.nojekyll']);
const roots = new Set(PUBLIC_FILES);
const secrets = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/],
  ['provider secret key', /\bsk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,}\b/],
  ['assigned service credential', /\b(?:GOOGLE_CLIENT_SECRET|GITHUB_CLIENT_SECRET|GEMINI_API_KEY|JEV_API_KEY|TYPESAFE_API_KEY|PRIVATE_REPO_TOKEN|CLOUDFLARE_API_TOKEN|GITHUB_TOKEN)\s*[:=]\s*["'][^"'\r\n]{12,}["']/],
];

export function isPublicAsset(path) {
  if (/^recent-(all|CN|HK|SG)\.json$/.test(path)||path==='porcelain.css'||roots.has(path) || optional.has(path)) return true;
  if (path.includes('\\') || path.split('/').some(p => !p || p.startsWith('.'))) return false;
  return /^jd-parts\/[a-f0-9]{2}\.json$/.test(path)
    || /^(?:assets|avatars)\/[^\s]+\.(?:webp|svg|png|jpe?g|gif|avif|ico|woff2?|ttf|otf)$/i.test(path);
}

// Public application routes resolve to their packaged HTML files. Keep this
// explicit: unknown routes must never bypass the missing-dependency check.
export function publicDependencyTarget(path) {
  if (path === 'auth/start/google') return null; // Server-side sign-in endpoint.
  const routes = {'about':'about.html','about/':'about.html','login':'login.html','privacy':'privacy.html'};
  return Object.hasOwn(routes, path) ? routes[path] : path;
}

function files(directory, prefix = '') {
  const found = [];
  for (const entry of readdirSync(directory, {withFileTypes: true})) {
    const name = prefix + entry.name, path = resolve(directory, entry.name);
    if (entry.isSymbolicLink()) throw Error('Symbolic link in asset input: ' + name);
    if (entry.isDirectory()) found.push(...files(path, name + '/'));
    else if (entry.isFile()) found.push(name);
    else throw Error('Unsupported asset input: ' + name);
  }
  return found;
}

export function verifyPublicAssets(directory = 'public-assets') {
  const root = resolve(directory);
  if (lstatSync(root).isSymbolicLink()) throw Error('Public asset directory is a symbolic link');
  const published = files(root);
  for (const name of published) {
    if (!isPublicAsset(name)) throw Error('Private or unapproved file in public assets: ' + name);
    if (!/\.(?:webp|png|jpe?g|gif|avif|ico|woff2?|ttf|otf)$/i.test(name)) {
      const text = readFileSync(resolve(root, name), 'utf8');
      for (const [label, pattern] of secrets) {
        // Report the file and credential class, never the matched value.
        if (pattern.test(text)) throw Error('Possible ' + label + ' in public asset: ' + name);
      }
    }
  }
  for (const name of PUBLIC_FILES) if (!published.includes(name)) throw Error('Missing browser asset: ' + name);
  for (let i = 0; i < 256; i++) {
    const name = 'jd-parts/' + i.toString(16).padStart(2, '0') + '.json';
    if (!published.includes(name)) throw Error('Missing JD partition: ' + name);
  }
  const index = JSON.parse(readFileSync(resolve(root, 'jobs-index.json'), 'utf8'));
  const catalog = JSON.parse(readFileSync(resolve(root, 'company-logos.json'), 'utf8'));
  if (!Array.isArray(index.jobs) || !catalog || typeof catalog !== 'object' || Array.isArray(catalog)) throw Error('Invalid browser data payload');
  for (const asset of [...Object.values(catalog), ...Object.values(index.companyLogos || {}), index.companyLogoFallback].filter(Boolean)) {
    if (!/^assets\/company-logos\/[a-f0-9]{24}\.(?:svg|webp)$/.test(asset) || !published.includes(asset)) throw Error('Missing or unsafe company logo asset');
  }
  for (const htmlFile of ['index.html','login.html','about.html']) {
  const html = readFileSync(resolve(root, htmlFile), 'utf8');
  for (const match of html.matchAll(/\b(?:src|href)=["']([^"']+)["']/g)) {
    const value = match[1];
    if (/^(?:[a-z]+:|\/\/|#)/i.test(value)) continue;
    const path = value.split(/[?#]/)[0].replace(/^\//, '') || 'index.html';
    const asset = publicDependencyTarget(path);
    if (asset && !published.includes(asset)) throw Error('Missing local homepage dependency: ' + path + ' -> ' + asset);
  }
  }
  return {files: published.length};
}

// Browsers recover an open CSS block at the end of an individual stylesheet.
// Concatenation removes that recovery boundary: an unclosed @layer can silently
// nest every following sheet and change the production cascade. Reject such
// inputs before publishing. Ignore braces in strings, escaped tokens, comments,
// and check matching delimiters in functions and selectors too.
export function assertCssBoundary(css,name) {
  const stack=[];let quote='',comment=false;
  const open=new Set(['{','(','[']),close={'}':'{',')':'(',']':'['};
  for(let i=0;i<css.length;i++){
    const ch=css[i],next=css[i+1];
    if(comment){if(ch==='*'&&next==='/'){comment=false;i++;}continue;}
    if(ch==='\\'){i++;continue;}
    if(quote){if(ch===quote)quote='';continue;}
    if(ch==='/'&&next==='*'){comment=true;i++;continue;}
    if(ch==='"'||ch==="'"){quote=ch;continue;}
    if(open.has(ch))stack.push(ch);
    else if(close[ch]&&stack.pop()!==close[ch])throw Error('Unbalanced CSS in '+name);
  }
  if(quote||comment||stack.length)throw Error('Unbalanced CSS in '+name);
}

export function jdShard(id) {
  let hash=0;
  for(const char of String(id)) hash=(hash*31+char.charCodeAt(0))>>>0;
  return (hash%256).toString(16).padStart(2,'0');
}
export function buildJdShards(source='jobs-details.json', output='jd-parts') {
  const doc=JSON.parse(readFileSync(source,'utf8'));
  if(!doc.details || typeof doc.details!=='object' || Array.isArray(doc.details)) throw Error('Invalid JD payload');
  // Bind analysis to published metadata. Never accept arbitrary prompt text from a browser.
  const index=resolve(source,'..','jobs-index.json');
  if(existsSync(index)){
    for(const {link,title,company,location} of JSON.parse(readFileSync(index,'utf8')).jobs||[]){
      const slug=String(link).match(/\/jobs\/view\/([^/?#]+)/i)?.[1];
      const id=slug?.match(/\d{5,}/g)?.at(-1)||String(link).match(/[?&]currentJobId=(\d+)/)?.[1];
      const entry=doc.details['ln:'+id];
      if(entry)entry.roleContext={title,company,location};
    }
  }
  const buckets=Array.from({length:256},()=>({schemaVersion:doc.schemaVersion,source:doc.source,details:{}}));
  for(const [id,entry] of Object.entries(doc.details)) buckets[parseInt(jdShard(id),16)].details[id]=entry;
  rmSync(output,{recursive:true,force:true});
  mkdirSync(output,{recursive:true});
  const sizes=buckets.map((bucket,i)=>{
    const text=JSON.stringify(bucket)+'\n';
    writeFileSync(resolve(output,i.toString(16).padStart(2,'0')+'.json'),text);
    return Buffer.byteLength(text);
  });
  return {entries:Object.keys(doc.details).length,partitions:256,maxBytes:Math.max(...sizes)};
}

export function buildPublicAssets(source = '.', destination = 'public-assets') {
  const root = resolve(source), output = resolve(root, destination);
  // Never erase the checkout, its parent, or a caller's unrelated directory.
  if (relative(root, output) !== 'public-assets') throw Error('Public output must be the checkout public-assets directory');
  if (existsSync(output) && lstatSync(output).isSymbolicLink()) throw Error('Public output is a symbolic link');
  buildGuestPreview(root);
  const selected = PUBLIC_FILES.concat([...optional].filter(name => existsSync(resolve(root, name))));
  const canonicalDetails=resolve(root,'jobs-details.json');
  if(!existsSync(canonicalDetails)||!lstatSync(canonicalDetails).isFile()||lstatSync(canonicalDetails).isSymbolicLink())throw Error('Missing or unsafe canonical JD source');
  for (const directory of ['assets', 'avatars']) {
    const path = resolve(root, directory);
    if (existsSync(path)) {
      if (lstatSync(path).isSymbolicLink()) throw Error('Asset input directory is a symbolic link');
      selected.push(...files(path, directory + '/').filter(isPublicAsset));
    }
  }
  for (const name of selected) {
    const path = resolve(root, name);
    if (!existsSync(path) || !lstatSync(path).isFile() || lstatSync(path).isSymbolicLink()) throw Error('Missing or unsafe browser input: ' + name);
  }
  rmSync(output, {recursive: true, force: true});
  for (const name of selected) {
    const target = resolve(output, name);
    mkdirSync(resolve(target, '..'), {recursive: true});
    cpSync(resolve(root, name), target);
  }
  // A complete but stale tracked set of 256 shards is not proof of identity.
  // Always derive the private per-role output from this same checkout's source.
  buildJdShards(canonicalDetails,resolve(output,'jd-parts'));
  const index=JSON.parse(readFileSync(resolve(output,'jobs-index.json'),'utf8'));
  if(index.updatedAt&&index.dataVersion){
    for(const region of ['all','CN','HK','SG']){
      const jobs=recentJobs(index,region);
      writeFileSync(resolve(output,'recent-'+region+'.json'),JSON.stringify({dataVersion:index.dataVersion,jobs}));
    }
    writeFileSync(resolve(output,'jobs-version.json'),JSON.stringify({dataVersion:index.dataVersion,recent:true}));
  }
  const page=resolve(output,'index.html');
  const sources=[];
  const html=readFileSync(page,'utf8').replace(/<link rel="stylesheet" href="\/?([\w-]+\.css)[^"]*" \/>/g,(_,name)=>{
    if(!roots.has(name))throw Error('Unlisted stylesheet '+name);
    const css=readFileSync(resolve(output,name),'utf8');
    assertCssBoundary(css,name);sources.push(css);
    return sources.length===1?'<link rel="stylesheet" href="/porcelain.css?v=1" />':'';
  });
  if(!sources.length)throw Error('Empty homepage stylesheet');
  writeFileSync(resolve(output,'porcelain.css'),sources.join('\n'));
  writeFileSync(page,html);
  return verifyPublicAssets(output);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = process.argv[2] === '--check' ? verifyPublicAssets() : buildPublicAssets();
  console.log('public_assets_verified ' + JSON.stringify(result));
}
