/* Public code only. Reports are encrypted before publication. No credentials in source. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const form = byId('stats-login'), period = byId('stats-period');
  if (!form || !period) return;
  const number = new Intl.NumberFormat('en');
  const valid = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  const colors = ['#1d7d86','#4e97ac','#e0a45f','#6677a6','#a85f82','#65936e','#8493a3','#b7c3ca'];
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  let reports = null, attempt = 0;
  function status(message) { byId('stats-status').querySelector('p').textContent = message; }
  function cleanRows(rows) {
    return Array.isArray(rows) ? rows.filter(r => r && typeof r.label === 'string' && valid(r.count)).slice(0,366) : [];
  }
  function table(id, rows) {
    const body = byId(id); body.replaceChildren();
    if (!rows.length) {
      const row = body.insertRow(), cell = row.insertCell();
      cell.colSpan=2; cell.className='stats-empty'; cell.textContent='No data available.';
    } else for (const entry of rows) {
      const row=body.insertRow();row.insertCell().textContent=entry.label;row.insertCell().textContent=number.format(entry.count);
    }
  }
  function graphic(key,rows,kind) {
    const host=byId('viz-'+key);host.replaceChildren();
    const sorted=rows.filter(r=>r.count>0).sort((a,b)=>b.count-a.count);
    if (!sorted.length) {host.textContent='No chart data available.';return;}
    if(kind==='bar') {
      const max=sorted[0].count;
      for(const row of sorted.slice(0,10)) {
        const item=document.createElement('div');item.className='stats-bar-row';
        const label=document.createElement('div');label.className='stats-bar-label';
        const name=document.createElement('span');name.textContent=row.label;
        const count=document.createElement('strong');count.textContent=number.format(row.count);
        label.append(name,count);
        const track=document.createElement('div');track.className='stats-bar-track';
        const bar=document.createElement('div');bar.style.width=(100*row.count/max)+'%';
        track.append(bar);item.append(label,track);host.append(item);
      }
    } else {
      const top=sorted.slice(0,7);if(sorted.length>7)top.push({label:'Other reported categories',count:sorted.slice(7).reduce((s,r)=>s+r.count,0)});
      const total=top.reduce((s,r)=>s+r.count,0);let angle=0;
      const pie=document.createElement('div');pie.className='stats-donut';pie.setAttribute('aria-hidden','true');
      const slices=top.map((row,i)=>{const start=angle;angle+=100*row.count/total;return colors[i]+' '+start+'% '+angle+'%';});
      pie.style.background='conic-gradient('+slices.join(',')+')';
      const center=document.createElement('span');center.textContent=number.format(total);pie.append(center);
      const legend=document.createElement('ul');legend.className='stats-legend';
      top.forEach((row,i)=>{const li=document.createElement('li'),swatch=document.createElement('span'),label=document.createElement('span');swatch.className='stats-swatch';swatch.style.background=colors[i];label.textContent=row.label+' — '+(100*row.count/total).toFixed(1)+'%';li.append(swatch,label);legend.append(li);});
      const wrap=document.createElement('div');wrap.className='stats-donut-wrap';wrap.append(pie,legend);host.append(wrap);
      const note=document.createElement('p');note.className='stats-empty';note.textContent='Share of reported categories.';host.append(note);
    }
  }
  function trend(rows) {
    const chart=byId('stats-chart');chart.replaceChildren();chart.hidden=!rows.length;chart.style.display=rows.length?'block':'none';
    byId('stats-trend-empty').hidden=!!rows.length;byId('stats-trend-details').hidden=!rows.length;
    if(!rows.length)return;
    const ns='http://www.w3.org/2000/svg', make=(name,attrs,text)=>{const el=document.createElementNS(ns,name);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;return el;};
    const svg=make('svg',{viewBox:'0 0 760 240',width:'100%',role:'img','aria-label':'Daily visits line chart. Exact counts are in the daily data table.'});
    const left=64,right=732,top=18,bottom=204,max=Math.max(1,...rows.map(r=>r.count));
    const x=i=>rows.length===1?(left+right)/2:left+(right-left)*i/(rows.length-1),y=n=>bottom-(bottom-top)*n/max;
    for(let i=0;i<=4;i++){const value=max*i/4,py=y(value);svg.append(make('line',{x1:left,x2:right,y1:py,y2:py,stroke:'#dbe3e3'}),make('text',{x:left-8,y:py+4,'text-anchor':'end',fill:'#5e7281','font-size':11},number.format(Math.round(value*10)/10)));}
    const points=rows.map((r,i)=>x(i)+','+y(r.count)).join(' ');
    svg.append(make('polyline',{points,fill:'none',stroke:'#1d7d86','stroke-width':3,'stroke-linejoin':'round','stroke-linecap':'round'}));
    if(rows.length<=40)rows.forEach((r,i)=>{const dot=make('circle',{cx:x(i),cy:y(r.count),r:3,fill:'#1d7d86'});dot.append(make('title',{},r.label+': '+number.format(r.count)));svg.append(dot);});
    const indexes=[...new Set([0,Math.floor((rows.length-1)/2),rows.length-1])];indexes.forEach(i=>svg.append(make('text',{x:x(i),y:bottom+21,'text-anchor':i===0&&rows.length>1?'start':i===rows.length-1&&rows.length>1?'end':'middle',fill:'#5e7281','font-size':11},rows[i].label)));
    chart.append(svg);
  }
  function render(data={}) {
    const totals=data.totals||{};
    for(const [id,key] of [['stats-visits','visits'],['stats-visitors','visitors'],['stats-views','pageViews']])byId(id).textContent=valid(totals[key])?number.format(totals[key]):'—';
    for(const key of ['countries','pages','sources','devices','browsers','systems']){const rows=cleanRows(data[key]);table('stats-'+key,rows);graphic(key,rows,['countries','pages'].includes(key)?'bar':'donut');}
    const daily=cleanRows(data.daily);table('stats-trend',daily);trend(daily);
  }
  function showPeriod(){
    const data=reports?.reports?.[period.value];
    render(data||{});
    status(!reports?.configured?'Google Analytics tracking is configured on the public website. No encrypted GA4 report has been imported yet. Open Google Analytics to view available live reports.':data?'Aggregate website statistics for the selected period (latest imported report).':'No report is available for this period.');
  }
  function lock(){
    ++attempt;reports=null;render();byId('stats-dashboard').hidden=true;form.hidden=false;period.disabled=true;byId('stats-password').value='';byId('stats-error').textContent='';byId('stats-unlock').disabled=false;
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();const password=byId('stats-password').value;byId('stats-password').value='';
    const current=++attempt;byId('stats-error').textContent='';byId('stats-unlock').disabled=true;
    try{
      const response=await fetch('statistics-report.json',{cache:'no-store',credentials:'same-origin'});
      if(!response.ok)throw new Error('Report unavailable');
      const envelope=await response.json();if(envelope.version!==1)throw new Error('Unsupported report');
      const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
      const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:bytes(envelope.salt),iterations:600000},material,{name:'AES-GCM',length:256},false,['decrypt']);
      const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(envelope.iv)},key,bytes(envelope.ciphertext));
      const data=JSON.parse(new TextDecoder().decode(raw));if(data.version!==1||!data.reports||typeof data.reports!=='object')throw new Error('Invalid report');
      if(current!==attempt)return;
      reports=data;form.hidden=true;byId('stats-dashboard').hidden=false;period.disabled=false;showPeriod();byId('stats-lock').focus();
    }catch(error){if(current===attempt)byId('stats-error').textContent=error.name==='OperationError'?'Incorrect password.':'Unable to unlock the report. Check your connection and try again.';}
    finally{if(current===attempt)byId('stats-unlock').disabled=false;}
  });
  period.addEventListener('change',showPeriod);
  byId('stats-lock').addEventListener('click',()=>{lock();byId('stats-password').focus();});
  window.addEventListener('pagehide',lock);
  lock();
})();
