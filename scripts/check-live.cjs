// Check the public deployment itself, including real external image requests.
const {chromium}=require('playwright');
const crypto=require('node:crypto');
const fs=require('node:fs');
const base='https://inaf-adopt.github.io/';
const origin=new URL(base).origin;
const sitemap=fs.readFileSync('sitemap.xml','utf8');
const pages=[...new Set([...sitemap.matchAll(/<loc>https:\/\/inaf-adopt\.github\.io\/([^<]+)<\/loc>/g)].map(m=>m[1]))];
const expectedCSS=fs.readFileSync('index.html','utf8').match(/href="(styles\.css\?[^"]+)"/)?.[1];
const issues=[], external=new Set(), observations=[];
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
async function waitForPublishedAssets(){
 const expected=hash(fs.readFileSync('site-data.js'));
 for(let attempt=0;attempt<24;attempt++){
  try{const response=await fetch(base+'site-data.js?deployment-check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(response.ok&&hash(Buffer.from(await response.arrayBuffer()))===expected){console.log('DEPLOYED site-data.js matches checkout');return;}
  }catch(e){console.log('DEPLOYMENT RETRY '+e.message);}
  await new Promise(resolve=>setTimeout(resolve,5000));
 }
 throw Error('Public site-data.js does not match the repository checkout');
}
(async()=>{
await waitForPublishedAssets();
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
try {
const context=await browser.newContext({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
await context.route('https://abacus.jasoncameron.dev/**',r=>r.abort()); // Don't count automated visits.
let index=0;
await Promise.all(Array.from({length:5},async()=>{
 const page=await context.newPage();
 while(index<pages.length){
  const name=pages[index++], found=[];
  const onError=e=>found.push('JS: '+e.message);
  const onResponse=res=>{if(res.status()>=400){const u=new URL(res.url());if(u.origin===origin)found.push('HTTP '+res.status()+' '+u.pathname);else external.add(res.status()+' '+u.href);}};
  const onFailed=req=>{const u=new URL(req.url());if(u.hostname==='abacus.jasoncameron.dev'||req.failure()?.errorText==='net::ERR_ABORTED')return;if(u.origin===origin)found.push('REQUEST '+u.pathname+' '+req.failure()?.errorText);else external.add('REQUEST '+u.href+' '+req.failure()?.errorText);};
  page.on('pageerror',onError);page.on('response',onResponse);page.on('requestfailed',onFailed);
  try{
   const res=await page.goto(base+name+'?livecheck='+Date.now(),{waitUntil:'domcontentloaded',timeout:20000});
   if(!res?.ok())throw Error('Document status '+res?.status());
   await page.locator('.nav-shell').waitFor({timeout:8000});
   if(name==='index.html')await page.locator('[data-home-stats] a').first().waitFor({timeout:8000});
   if(name==='projects.html')await page.locator('.project-card').first().waitFor({timeout:8000});
   if(name==='people.html')await page.locator('.team-card').first().waitFor({timeout:10000});
   if(name==='publications.html')await page.locator('[data-publication-list] .project-paper').first().waitFor({timeout:8000});
   if(name==='contact.html')await page.locator('#adopt-feedback-form').waitFor({timeout:8000});
   const info=await page.evaluate(async()=>{
    const imgs=[...document.images];imgs.forEach(img=>img.loading='eager');
    await Promise.race([Promise.all(imgs.map(img=>img.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,7000))]);
    return {css:[...document.querySelectorAll('link[rel=stylesheet]')].map(e=>e.getAttribute('href')),broken:imgs.filter(i=>i.complete&&!i.naturalWidth).map(i=>({url:i.currentSrc||i.src,alt:i.alt})),pending:imgs.filter(i=>!i.complete).map(i=>i.src),overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+2,nav:[...document.querySelectorAll('.desktop-nav a')].map(a=>a.textContent),cards:document.querySelectorAll('.project-card').length,team:document.querySelectorAll('.project-team li').length,papers:document.querySelectorAll('[data-publication-list] .project-paper').length};
   });
   if(expectedCSS&&!info.css.includes(expectedCSS))found.push('Unexpected stylesheet version: '+info.css.join(', '));
   if(info.overflow)found.push('Horizontal overflow');
   if(info.nav.length!==8)found.push('Navigation has '+info.nav.length+' links');
   if(name==='projects.html'&&info.cards!==17)found.push('Project count '+info.cards);
   if(name==='project-morfeo.html'&&info.team!==13)found.push('MORFEO team count '+info.team);
   for(const img of info.broken){if(img.url.startsWith(origin))found.push('Broken local image '+img.url);else external.add('BROKEN IMAGE '+img.url+' ('+img.alt+')');}
   for(const url of info.pending)external.add('IMAGE TIMEOUT '+url);
   observations.push({name,status:res.status(),cards:info.cards,team:info.team,papers:info.papers});
  }catch(e){found.push(e.message.slice(0,250));}
  finally{page.off('pageerror',onError);page.off('response',onResponse);page.off('requestfailed',onFailed);}
  for(const item of new Set(found))issues.push(name+': '+item);
  console.log('LIVE '+name+' '+(found.length?'ISSUES '+JSON.stringify(found):'OK'));
 }
 await page.close();
}));
console.log('LIVE SUMMARY '+JSON.stringify({tested:pages.length,completed:observations.length,issues,external:[...external],observations:observations.filter(o=>['index.html','projects.html','people.html','publications.html','project-morfeo.html'].includes(o.name))}));
if(issues.length||[...external].some(x=>x.startsWith('BROKEN IMAGE')))process.exitCode=1;
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
