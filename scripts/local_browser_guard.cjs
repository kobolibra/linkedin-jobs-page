// Load with node --require. A rejecting loopback proxy is the last line of
// defence even when a page handler calls route.continue() or opens a popup.
const http = require('node:http');
const deny = http.createServer((req,res)=>{res.writeHead(403);res.end()});
deny.on('connect',(_,socket)=>socket.destroy());
deny.listen(0,'127.0.0.1').unref();
for (const type of ['chromium','webkit','firefox']) {
 const engine = require('playwright-core')[type];
 const launch = engine.launch.bind(engine);
 engine.launch = async (opts={}) => {
  if (!deny.address()) await new Promise(resolve=>deny.once('listening',resolve));
  const browser = await launch({...opts,proxy:{server:'http://127.0.0.1:'+deny.address().port,bypass:'localhost,127.0.0.1'}});
  const create = browser.newContext.bind(browser);
  browser.newContext = async (options={}) => {
   const context=await create({...options,serviceWorkers:'block'});
   await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    return ['localhost','127.0.0.1'].includes(url.hostname)?route.fallback():route.abort();
   });
   await context.routeWebSocket(/.*/,socket=>socket.close());
   return context;
  };
  return browser;
 };
}
