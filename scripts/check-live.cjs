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
 const assets=['site-data.js','people-data.js','script.js','styles.css','search-index.js','assets/cv/Oleksandra_Rebrysh_CV.pdf'];
 const expected=Object.fromEntries(assets.map(name=>[name,hash(fs.readFileSync(name))]));
 for(let attempt=0;attempt<24;attempt++){
  try{const matches=await Promise.all(assets.map(async name=>{const response=await fetch(base+name+'?deployment-check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(8000)});return response.ok&&hash(Buffer.from(await response.arrayBuffer()))===expected[name];}));
   if(matches.every(Boolean)){console.log('DEPLOYED critical scripts, CSS, data and updated CV match checkout');return;}
  }catch(e){console.log('DEPLOYMENT RETRY '+e.message);}
  await new Promise(resolve=>setTimeout(resolve,5000));
 }
 throw Error('Public critical assets do not match the repository checkout');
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
   if(/^project-[\w-]+\.html$/.test(name)){
    const status=page.locator('#project-status');
    await status.waitFor({state:'visible',timeout:8000});
    if(!await status.locator('strong').innerText() || !await status.locator('time').getAttribute('datetime') || !await status.locator('p:last-child').innerText())found.push('Incomplete project status');
    if(name==='project-linc-nirvana.html'){
     const expected=await page.evaluate(()=>window.ADOPT_PEOPLE.filter(p=>p.projects.includes('LINC-NIRVANA')).map(p=>p.id+'.html').sort());
     const links=await page.locator('.project-team li a').evaluateAll(nodes=>nodes.map(a=>a.getAttribute('href')).sort());
     if(!expected.length || JSON.stringify(expected)!==JSON.stringify(links))found.push('LINC-NIRVANA membership mismatch');
     console.log('LINC-NIRVANA members: '+links.join(', '));
    }
   }
   const info=await page.evaluate(async()=>{
    const imgs=[...document.images];imgs.forEach(img=>img.loading='eager');
    await Promise.race([Promise.all(imgs.map(img=>img.decode().catch(()=>{}))),new Promise(r=>setTimeout(r,7000))]);
    return {css:[...document.querySelectorAll('link[rel=stylesheet]')].map(e=>e.getAttribute('href')),broken:imgs.filter(i=>i.complete&&!i.naturalWidth).map(i=>({url:i.currentSrc||i.src,alt:i.alt})),pending:imgs.filter(i=>!i.complete).map(i=>i.src),overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+2,nav:[...document.querySelectorAll('.desktop-nav a')].map(a=>a.textContent),cards:document.querySelectorAll('.project-card').length,team:document.querySelectorAll('.project-team li').length,papers:document.querySelectorAll('[data-publication-list] .project-paper').length};
   });
   if(expectedCSS&&!info.css.includes(expectedCSS))found.push('Unexpected stylesheet version: '+info.css.join(', '));
   if(info.overflow)found.push('Horizontal overflow');
   if(info.nav.length!==8)found.push('Navigation has '+info.nav.length+' links');
   if(name==='projects.html'&&info.cards!==16)found.push('Project count '+info.cards);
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

 // Exercise complete visitor journeys, without sending messages or incrementing visits.
 const flow=await context.newPage();
 try{
  const assert=require('node:assert/strict');
  const go=async path=>{const response=await flow.goto(base+path,{waitUntil:'domcontentloaded'});assert(response?.ok(),'Failed navigation to '+path);await flow.locator('.nav-shell').waitFor();};
  const search=async(query,target)=>{await flow.locator('.header-search-toggle').click();await flow.locator('#header-search-input').fill(query);const link=flow.locator('.header-search-result[href="'+target+'"]');await link.waitFor({timeout:8000});await link.click();await flow.waitForURL(u=>u.pathname.endsWith(target.split('#')[0])&&(!target.includes('#')||u.hash==='#'+target.split('#')[1]));};
  await go('index.html');
  await flow.locator('[data-home-stats] a[href="projects.html"]').click();
  await flow.locator('.project-card').first().waitFor();
  assert.equal(await flow.locator('.project-card').count(),16);
  for(const [key,count] of [['ongoing',8],['delivered',2],['rd',5],['past',1]]){
   await flow.locator('[data-lifecycle-filter="'+key+'"]').click();
   assert.equal(await flow.locator('.project-card').count(),count,'Lifecycle '+key);
  }
  await flow.locator('[data-lifecycle-filter="All"]').click();
  await flow.locator('.project-card[href="project-morfeo.html"]').click();
  await flow.locator('.project-team li').first().waitFor();
  assert.equal(await flow.locator('.project-team li').count(),13);
  const member=flow.locator('.project-team li a').first();const memberPath=await member.getAttribute('href');
  await member.click();await flow.waitForURL('**/'+memberPath);
  await flow.locator('.profile-projects a[href="project-morfeo.html"]').waitFor();
  await flow.locator('.profile-back').click();
  await flow.locator('.team-card').first().waitFor();assert.equal(await flow.locator('.team-card').count(),26);
  const names=await flow.locator('.team-card h3').allTextContents();assert.deepEqual(names,names.slice().sort((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'})));
  await flow.locator('#people-project').selectOption('MORFEO');assert.equal(await flow.locator('.team-card').count(),13);
  await flow.locator('#people-project').selectOption('all');
  await flow.locator('#people-search').fill('Federico Battaini');assert.equal(await flow.locator('.team-card').count(),1);assert.match(await flow.locator('.team-role').textContent(),/Technologist/);
  // A project with no eligible bylines must not fall back to all publications.
  await go('project-tdt.html');await flow.locator('.project-publication-link').click();
  await flow.locator('[data-publication-empty] a[href="project-tdt.html#project-publications"]').waitFor({timeout:8000});
  assert.equal(await flow.locator('#publication-project').inputValue(),'tdt');
  assert.equal(await flow.locator('[data-publication-list] .project-paper').count(),0);
  // A third-author match must survive the project and member filters.
  await go('project-ekarus.html');await flow.locator('.project-publication-link').click();
  await flow.locator('[data-publication-list] .project-paper').first().waitFor();
  assert.equal(await flow.locator('#publication-project').inputValue(),'ekarus');
  await flow.locator('#publication-member').selectOption('alessandro-ballone');
  await flow.locator('[data-publication-list] a[href="https://doi.org/10.1117/12.3103375"]').first().waitFor({timeout:8000});
  assert.equal(await flow.locator('[name="publication-view"]').count(),0);
  await go('index.html');await search('Research','index.html#research');
  assert.equal(await flow.locator('#header-search-panel').isVisible(),false,'Search closes after same-page navigation');
  await go('index.html');await search('Website feedback','contact.html#feedback');
  await flow.locator('#adopt-feedback-form').waitFor();assert.equal(await flow.locator('#feedback-submit').isEnabled(),true);
  for(const [from,to] of [['research.html','index.html#research'],['feedback.html','contact.html#feedback'],['project-plato-2-0.html','project-plato.html'],['project-einstein-telescope.html','projects.html'],['project-micado-science.html','projects.html'],['matteo-simioni.html','people.html']]){
   await flow.goto(base+from,{waitUntil:'domcontentloaded'});await flow.waitForURL(base+to,{timeout:10000});
  }
  await go('search.html?q=Website%20feedback');await flow.locator('.search-result[href="contact.html#feedback"]').waitFor({timeout:8000});
  console.log('VISITOR FLOWS PASSED: portfolio filters, reciprocal project/member links, alphabetical People and filters, TDT empty selection and EKARUS third-author publication link, search section results, contact form readiness and six legacy redirects.');
 }catch(e){issues.push('VISITOR FLOW: '+e.message);console.log('VISITOR FLOW FAILED '+e.message);}
 finally{await flow.close();}

console.log('LIVE SUMMARY '+JSON.stringify({tested:pages.length,completed:observations.length,issues,external:[...external],observations:observations.filter(o=>['index.html','projects.html','people.html','publications.html','project-morfeo.html'].includes(o.name))}));
if(issues.length||[...external].some(x=>x.startsWith('BROKEN IMAGE')))process.exitCode=1;
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
