// Real Chromium viewport smoke test. Run with local HTTP server; never send feedback.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.env.SITE_URL||'http://127.0.0.1:8765/';
const pages=['index.html','projects.html','people.html','publications.html','facilities.html','opportunities.html','news.html','contact.html','project-morfeo.html','project-ingot.html','project-nirvana.html','oleksandra-rebrysh.html'];
const sizes=[[320,568],[390,844],[430,932],[844,390],[768,1024],[820,1180],[1024,768],[1180,820]];
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
 const issues=[];
 try{
 for(const [width,height] of sizes){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
  const page=await context.newPage();
  let errors=[];page.on('pageerror',err=>errors.push(err.message));
  for(const name of pages){
   errors=[];
   try{
    await page.goto(new URL(name,base).href,{waitUntil:'domcontentloaded'});
    await page.locator('.nav-shell').waitFor();
    if(name==='people.html')await page.locator('.team-card').first().waitFor();
    if(name==='projects.html')await page.locator('.project-card').first().waitFor();
    if(name==='publications.html')await page.locator('[data-publication-list] .project-paper').first().waitFor();
    if(name==='index.html')await page.locator('[data-home-stats] a').first().waitFor();
    if(name.startsWith('project-'))await page.locator('.project-team').first().waitFor();
    const layout=await page.evaluate(()=>{
     const w=document.documentElement.clientWidth, sw=document.documentElement.scrollWidth;
     const outside=[...document.querySelectorAll('main *,header *,footer *')].filter(el=>{const r=el.getBoundingClientRect();const cs=getComputedStyle(el);return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none'&&(r.right>w+2||r.left< -2)&&!el.closest('.equipment-table-wrap,.sr-only,.skip-link,.feedback-honeypot')}).slice(0,8).map(el=>[el.tagName,el.className?.baseVal||String(el.className),Math.round(el.getBoundingClientRect().right)]);
     return {w,sw,outside};
    });
    if(layout.sw>layout.w+2)issues.push(width+' '+name+' horizontal overflow '+JSON.stringify(layout));
    const menu=page.locator('.menu-toggle');
    if(await menu.isVisible()){
      await menu.click();await page.locator('#mobile-menu').waitFor({state:'visible'});
      const links=await page.locator('#mobile-menu a').count();
      if(links!==8)issues.push(width+' '+name+' menu has '+links+' links');
      const last=page.locator('#mobile-menu a').last();
      await last.scrollIntoViewIfNeeded();
      if(!(await last.isVisible()))issues.push(width+' '+name+' last menu link unavailable');
      await menu.click();
    }
    await page.locator('.header-search-toggle').click();
    await page.locator('#header-search-input').fill('MORFEO');
    await page.locator('.header-search-close').click();
    if(name==='projects.html'){
      await page.locator('[data-portfolio-filter="delivered"]').click();
      if(await page.locator('[data-project-lifecycle="delivered"] .project-card').count()!==2)issues.push(width+' portfolio filter mismatch');
    }
    if(name==='people.html'){
      await page.locator('#people-project').selectOption('MORFEO');
      if(await page.locator('.team-card').count()!==13)issues.push(width+' people project filter mismatch');
    }
    if(name==='publications.html'){
      const years=await page.locator('#publication-year option').allTextContents();
      if(years.length<2)issues.push(width+' publication year options missing');
      await page.locator('#publication-year').selectOption({index:1});
    }
    if(name==='contact.html'){
      await page.locator('#feedback-message').fill('Layout test only – not submitted');
    }
    if(errors.length)issues.push(width+' '+name+' script errors: '+errors.join('; '));
   }catch(e){issues.push(width+' '+name+' '+e.message.slice(0,250));}
  }
  console.log('VIEWPORT '+width+'x'+height+' tested '+pages.length+' pages');
  await context.close();
 }
 console.log('ISSUES '+JSON.stringify(issues));
 assert.equal(issues.length,0,'Responsive smoke tests detected issues');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
