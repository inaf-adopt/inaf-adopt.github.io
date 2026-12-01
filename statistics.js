/* Optional approved analytics backend. Keep empty until an INAF-approved
   aggregate reporting endpoint is ready. Never put API tokens or passwords here.
   The endpoint must enforce authentication server-side when access is restricted. */
(() => {
  'use strict';
  const endpoint = '';
  const period = document.getElementById('stats-period');
  if (!period || !endpoint) return;
  const byId = id => document.getElementById(id);
  const number = new Intl.NumberFormat('en');
  const valid = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  let request;
  function status(message) { byId('stats-status').querySelector('p').textContent = message; }
  function table(id, rows, empty = 'No data available.') {
    const body = byId(id);
    body.replaceChildren();
    const clean = Array.isArray(rows) ? rows.filter(r => r && typeof r.label === 'string' && valid(r.count)).slice(0, 366) : [];
    if (!clean.length) {
      const row = body.insertRow(), cell = row.insertCell();
      cell.colSpan = 2; cell.className = 'stats-empty'; cell.textContent = empty;
    } else {
      for (const entry of clean) {
        const row = body.insertRow();
        row.insertCell().textContent = entry.label;
        row.insertCell().textContent = number.format(entry.count);
      }
    }
    return clean;
  }
  function render(data = {}) {
    const totals = data.totals || {};
    for (const [id,key] of [['stats-visits','visits'],['stats-visitors','visitors'],['stats-views','pageViews']]) {
      byId(id).textContent = valid(totals[key]) ? number.format(totals[key]) : '—';
    }
    for (const key of ['countries','pages','sources','devices','browsers','systems']) table('stats-'+key, data[key]);
    const daily = table('stats-trend',data.daily);
    const chart = byId('stats-chart');
    chart.replaceChildren();
    chart.hidden = !daily.length;
    chart.style.display = daily.length ? 'flex' : 'none';
    byId('stats-trend-empty').hidden = !!daily.length;
    byId('stats-trend-details').hidden = !daily.length;
    const max = Math.max(1,...daily.map(r=>r.count));
    for (const entry of daily) {
      const bar = document.createElement('span');
      bar.style.height = (entry.count/max*110)+'px';
      bar.title = entry.label+': '+number.format(entry.count)+' visits';
      chart.append(bar);
    }
  }
  async function load() {
    if(request) request.abort();
    const current = new AbortController();
    request = current;
    render();
    status('Loading aggregate website statistics…');
    try {
      const url = new URL(endpoint,location.href);
      if (url.protocol !== 'https:') throw new Error('HTTPS required');
      url.searchParams.set('days',period.value);
      const response = await fetch(url,{credentials:'include',cache:'no-store',signal:current.signal,headers:{Accept:'application/json'}});
      if (current !== request) return;
      if (response.status === 401 || response.status === 403) {
        status('Sign in to the approved analytics service to view statistics.');
        return;
      }
      if (!response.ok) throw new Error('Report unavailable');
      const data = await response.json();
      if (current !== request) return;
      if (!data || typeof data !== 'object' || !data.totals || typeof data.totals !== 'object') throw new Error('Invalid report');
      render(data);
      status('Aggregate statistics for the selected reporting period.');
    } catch (error) {
      if (current !== request || error.name === 'AbortError') return;
      render();
      status('Statistics are temporarily unavailable. Please try another reporting period or contact the website administrator.');
    }
  }
  period.disabled = false;
  period.addEventListener('change',load);
  load();
  window.addEventListener('pagehide',()=>{ if(request) request.abort(); render(); });
})();
