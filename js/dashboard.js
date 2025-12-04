// js/dashboard.js
(function(){
  // utilities
  function parseToISO(dateStr){
    // Accepts ISO (YYYY-MM-DD) or DD/MM/YYYY or YYYY/MM/DD
    if(!dateStr) return null;
    dateStr = String(dateStr).trim();
    if(/\d{4}-\d{2}-\d{2}/.test(dateStr)){
      // YYYY-MM-DD
      return dateStr.slice(0,10);
    }
    if(/\d{2}\/\d{2}\/\d{4}/.test(dateStr)){
      // DD/MM/YYYY -> convert to ISO
      const [d,m,y] = dateStr.split('/');
      return `${y}-${m.padStart(2,'0')}-${d.padStart(2,'0')}`;
    }
    if(/\d{4}\/\d{2}\/\d{2}/.test(dateStr)){
      // YYYY/MM/DD
      return dateStr.replace(/\//g,'-').slice(0,10);
    }
    // fallback: attempt to parse with Date
    const d = new Date(dateStr);
    if(!isNaN(d)) {
      const y = d.getFullYear();
      const m = String(d.getMonth()+1).padStart(2,'0');
      const day = String(d.getDate()).padStart(2,'0');
      return `${y}-${m}-${day}`;
    }
    return null;
  }

  // Read state from GTracker if available
  function readGTrackerRows(){
    try{
      if(window.GTracker && typeof window.GTracker.getState === 'function'){
        const st = window.GTracker.getState();
        if(st && Array.isArray(st.rows)) return st.rows.map(r => Object.assign({}, r));
      }
    }catch(e){ console.warn('GTracker read failed', e) }
    return [];
  }

  // Read legacy journalData from localStorage (array of objects)
  function readLegacyJournal(){
    try{
      const raw = localStorage.getItem('journalData');
      if(!raw) return [];
      const arr = JSON.parse(raw);
      if(Array.isArray(arr)) return arr.map(r => Object.assign({}, r));
    }catch(e){ console.warn('legacy journal parse failed', e) }
    return [];
  }

  // Normalize rows to a common shape: {dateISO, pips, wl, pair, type, raw}
  function normalizeRows(rows){
    return rows.map(r => {
      // possible keys: date / TradeDate / Trade Date / dateISO etc
      const dateRaw = r.date || r['Trade Date'] || r.TradeDate || r.TradeDateString || r.TradeDate || r.TradeDateString || r.TradeDateFormatted || r.TradeDateFormatted;
      const otherRawDateCandidates = [r.date, r.dateISO, r.TradeDate, r['Trade Date'], r.TradeDateString, r.trade_date, r.TradeDateFormatted, r.TradeDateString];
      let dateCandidate = null;
      for(const c of otherRawDateCandidates) if(c) { dateCandidate = c; break; }
      const rawDate = dateCandidate || r.TradeDate || r['Trade Date'] || r.date || r.trade_date || r.dateISO || r.Date || null;
      const dateISO = parseToISO(rawDate) || parseToISO(r.date) || parseToISO(r.TradeDate) || parseToISO(r['Trade Date']) || null;

      // possible pips keys
      const pipsRaw = r.pips ?? r['Profit In Pips'] ?? r.PnlPips ?? r.pnl ?? r.Profit ?? r.ProfitPips ?? r.profit;
      const pips = Number(pipsRaw) || 0;

      // W/L labeling
      const wlRaw = (r.wl || r.WL || r['W/L'] || r.result || '').toString().toUpperCase();
      const wl = wlRaw || (pips > 0 ? 'W' : (pips < 0 ? 'L' : (pips === 0 ? 'BE' : '')));

      return {
        dateISO, // 'YYYY-MM-DD' or null
        pips,
        wl,
        pair: r.pair || r.Pair || r.symbol || '',
        type: r.type || r['Trade Type'] || '',
        raw: r
      };
    }).filter(x => x.dateISO); // drop rows without parsable date
  }

  // Aggregate rows into per-day buckets for a specified month
  function aggregateByDay(normalizedRows, year, monthZeroBased){
    // create map dateKey -> {sum, count, wins, losses, be}
    const map = {};
    normalizedRows.forEach(r => {
      // r.dateISO is YYYY-MM-DD
      if(!r.dateISO) return;
      const [y,m,d] = r.dateISO.split('-').map(s => Number(s));
      if(y !== year || (m - 1) !== monthZeroBased) return;
      const key = r.dateISO;
      if(!map[key]) map[key] = {sum:0,count:0,wins:0,losses:0,be:0,items:[]};
      map[key].sum += Number(r.pips || 0);
      map[key].count += 1;
      if(r.pips > 0) map[key].wins++;
      else if(r.pips < 0) map[key].losses++;
      else map[key].be++;
      map[key].items.push(r);
    });
    return map;
  }

  // DOM helpers
  const calendarGrid = document.getElementById('calendarGrid');
  const calendarWeekdays = document.getElementById('calendarWeekdays');
  const calendarTitle = document.getElementById('calendarTitle');
  const prevBtn = document.getElementById('prevMonth');
  const nextBtn = document.getElementById('nextMonth');
  const recentWrap = document.getElementById('recentTrades');
  const importBtn = document.getElementById('importBtn');
  const exportBtn = document.getElementById('exportBtn');
  const fileInput = document.getElementById('fileInput');
  const addTradeBtn = document.getElementById('addTradeBtn');

  // State for calendar navigation
  let viewDate = new Date(); // current visible month
  viewDate.setDate(1);

  // Render weekday labels
  function renderWeekdays(){
    const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    calendarWeekdays.innerHTML = '';
    days.forEach(d => {
      const el = document.createElement('div');
      el.innerText = d;
      calendarWeekdays.appendChild(el);
    });
  }

  // Render the monthly calendar for viewDate using rows aggregated
  function renderCalendar() {
    // Read data from both sources
    const gRows = readGTrackerRows();
    const legacy = readLegacyJournal();
    const allRaw = gRows.concat(legacy);

    // Normalize and aggregate
    const normalized = normalizeRows(allRaw);

    const year = viewDate.getFullYear();
    const month = viewDate.getMonth(); // 0-based
    const monthName = viewDate.toLocaleString(undefined, {month:'long', year:'numeric'});
    calendarTitle.innerText = monthName;

    const agg = aggregateByDay(normalized, year, month);

    // Build grid
    calendarGrid.innerHTML = '';

    // day of week of first day
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    // Add empty tiles for previous month blanks to align
    for(let i=0;i<firstDay;i++){
      const tile = document.createElement('div');
      tile.className = 'calendar-tile tile-empty';
      tile.setAttribute('role','gridcell');
      tile.innerHTML = `<div class="inner"><div class="day-number muted"></div><div class="pnl-display"></div></div>`;
      calendarGrid.appendChild(tile);
    }

    // Create tiles for each day
    for(let d=1; d<=daysInMonth; d++){
      const isoKey = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const bucket = agg[isoKey];
      const tile = document.createElement('div');
      tile.className = 'calendar-tile';
      tile.setAttribute('role','gridcell');
      const inner = document.createElement('div'); inner.className = 'inner';

      const dayNum = document.createElement('div'); dayNum.className = 'day-number'; dayNum.innerText = d;
      const pnlDisp = document.createElement('div'); pnlDisp.className = 'pnl-display';

      if(bucket){
        const sum = bucket.sum;
        pnlDisp.innerText = (sum !== 0) ? (sum > 0 ? `+${sum}` : `${sum}`) : '0';

        if(sum > 0) tile.classList.add('tile-win');
        else if(sum < 0) tile.classList.add('tile-loss');
        else tile.classList.add('tile-be');

        // tooltip / accessible label
        const titleParts = [];
        titleParts.push(`${bucket.count} trade${bucket.count>1?'s':''}`);
        if(bucket.wins) titleParts.push(`${bucket.wins} win${bucket.wins>1?'s':''}`);
        if(bucket.losses) titleParts.push(`${bucket.losses} loss${bucket.losses>1?'s':''}`);
        titleParts.push(`${sum} pips`);
        tile.title = titleParts.join(' • ');

        // click to show details (quick)
        tile.style.cursor = 'pointer';
        tile.addEventListener('click', ()=> showDayDetail(isoKey, bucket));
      } else {
        pnlDisp.innerText = '';
        tile.classList.add('tile-empty');
        tile.title = 'No trades';
      }

      inner.appendChild(dayNum);
      inner.appendChild(pnlDisp);
      tile.appendChild(inner);
      calendarGrid.appendChild(tile);
    }
  }

  // Show day details in a quick modal-like list (lightweight)
  function showDayDetail(isoKey, bucket){
    // create overlay panel
    const overlay = document.createElement('div');
    overlay.style.position = 'fixed';
    overlay.style.inset = 0;
    overlay.style.background = 'rgba(0,0,0,0.6)';
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.zIndex = 9999;

    const card = document.createElement('div');
    card.style.width = '90%';
    card.style.maxWidth = '720px';
    card.style.background = 'linear-gradient(180deg,#0e1020,#0b0d16)';
    card.style.border = '1px solid rgba(255,255,255,0.06)';
    card.style.borderRadius = '12px';
    card.style.padding = '16px';
    card.style.color = 'var(--text)';

    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    header.innerHTML = `<div><strong>${isoKey}</strong> — ${bucket.count} trade${bucket.count>1?'s':''}</div><button class="btn btn-ghost">Close</button>`;
    card.appendChild(header);

    const list = document.createElement('div');
    list.style.marginTop = '12px';
    bucket.items.forEach((it, idx) => {
      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.justifyContent = 'space-between';
      row.style.padding = '8px 6px';
      row.style.borderBottom = '1px dashed rgba(255,255,255,0.03)';
      row.innerHTML = `<div><strong>${it.pair||it.raw?.pair||''}</strong> <span class="muted">• ${it.type||it.raw?.type||''}</span></div><div>${it.pips>0? '+'+it.pips: it.pips} pips</div>`;
      list.appendChild(row);
    });
    card.appendChild(list);

    overlay.appendChild(card);
    document.body.appendChild(overlay);
    header.querySelector('button').addEventListener('click', ()=> overlay.remove());
    overlay.addEventListener('click', (e)=> { if(e.target === overlay) overlay.remove(); });
  }

  // Render recent trades list (top 8)
  function renderRecent(){
    recentWrap.innerHTML = '';
    const gRows = readGTrackerRows();
    const legacy = readLegacyJournal();
    const allRaw = gRows.concat(legacy);
    // normalize to get dateISO & pips
    const normalized = normalizeRows(allRaw);
    // sort descending by date
    normalized.sort((a,b) => b.dateISO.localeCompare(a.dateISO));
    normalized.slice(0,8).forEach(r=>{
      const el = document.createElement('div');
      el.className = 'recent-item';
      const left = document.createElement('div');
      left.innerHTML = `<strong>${r.pair || r.raw?.pair || '—'}</strong> <div class="small muted">${r.type||''}</div>`;
      const right = document.createElement('div');
      right.innerHTML = `<div class="small muted">${r.dateISO}</div><div><strong>${r.pips>0? '+'+r.pips : r.pips} pips</strong></div>`;
      el.appendChild(left); el.appendChild(right);
      recentWrap.appendChild(el);
    });
  }

  // KPI summary: compute totals across all data
  function renderKpis(){
    const gRows = readGTrackerRows();
    const legacy = readLegacyJournal();
    const allRaw = gRows.concat(legacy);
    const normalized = normalizeRows(allRaw);

    let totalPips = 0, wins = 0, losses = 0, be = 0;
    normalized.forEach(r=> { totalPips += Number(r.pips||0); if(r.pips>0) wins++; else if(r.pips<0) losses++; else be++; });

    const winRate = (wins + losses) ? Math.round((wins / (wins + losses)) * 100) : 0;

    document.getElementById('totalPnl').innerText = totalPips.toFixed(1);
    document.getElementById('totalWins').innerText = wins;
    document.getElementById('totalLosses').innerText = losses;
    document.getElementById('totalBE').innerText = be;
    document.getElementById('winRate').innerText = winRate + '%';
  }

  // Import/export handling (uses app.js API if available)
  function setupImportExport(){
    importBtn.addEventListener('click', ()=> fileInput.click());
    fileInput.addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if(!f) return;
      // Prefer GTracker.importFile if available (preserves mapping)
      if(window.GTracker && typeof window.GTracker.importFile === 'function'){
        try{
          await window.GTracker.importFile(f);
          alert('Import finished');
          rerenderAll();
        }catch(err){ alert('Import failed: ' + err.message); }
      } else {
        // fallback: parse csv/xlsx to localStorage 'journalData' (simple)
        const reader = new FileReader();
        if(f.name.toLowerCase().endsWith('.csv')){
          reader.onload = (ev) => {
            const text = ev.target.result;
            const parsed = Papa.parse(text, {header:true, skipEmptyLines:true});
            const existing = JSON.parse(localStorage.getItem('journalData') || '[]');
            const merged = existing.concat(parsed.data);
            localStorage.setItem('journalData', JSON.stringify(merged));
            alert('Imported CSV to journalData');
            rerenderAll();
          };
          reader.readAsText(f);
        } else {
          // xlsx
          reader.onload = (ev) => {
            const wb = XLSX.read(ev.target.result, {type:'array'});
            const sheet = wb.Sheets[wb.SheetNames[0]];
            const csv = XLSX.utils.sheet_to_csv(sheet);
            const parsed = Papa.parse(csv, {header:true, skipEmptyLines:true});
            const existing = JSON.parse(localStorage.getItem('journalData') || '[]');
            const merged = existing.concat(parsed.data);
            localStorage.setItem('journalData', JSON.stringify(merged));
            alert('Imported XLSX to journalData');
            rerenderAll();
          };
          reader.readAsArrayBuffer(f);
        }
      }
    });

    exportBtn.addEventListener('click', ()=>{
      // Prefer GTracker.exportCSV
      if(window.GTracker && typeof window.GTracker.exportCSV === 'function'){
        const csv = window.GTracker.exportCSV();
        if(!csv){ alert('No rows to export'); return; }
        downloadBlob(csv, 'gtracker_export.csv', 'text/csv');
      } else {
        // fallback: export legacy journalData
        const data = localStorage.getItem('journalData') || '[]';
        downloadBlob(data, 'journal_export.json', 'application/json');
      }
    });

    addTradeBtn.addEventListener('click', ()=> {
      // Open the default modal if GTracker provides one, otherwise prompt
      if(window.GTracker && typeof window.GTracker.addRow === 'function'){
        // basic prompt flow
        const date = prompt('Trade Date (DD/MM/YYYY or YYYY-MM-DD):');
        if(!date) return;
        const pair = prompt('Pair (e.g. XAUUSD):');
        const tf = prompt('Entry TF (in minutes):','15');
        const pips = prompt('Profit in pips:','0');
        const position = prompt('Position (Buy/Sell):','Buy');
        const type = prompt('Trade Type:','');
        const discord = prompt('Discord Link (optional):','');
        const notes = prompt('Notes:','');
        const row = {
          date: date,
          pair: pair,
          tf: tf,
          pips: Number(pips) || 0,
          position: position,
          type: type,
          discord: discord,
          notes: notes,
          wl: (Number(pips) >= 0) ? 'W' : 'L'
        };
        window.GTracker.addRow(row);
        rerenderAll();
      } else {
        // fallback: push to localStorage journalData
        const date = prompt('Trade Date (DD/MM/YYYY or YYYY-MM-DD):');
        if(!date) return;
        const pair = prompt('Pair (e.g. XAUUSD):');
        const pips = prompt('Profit in pips:','0');
        const obj = { TradeDate: date, PnlPips: Number(pips) || 0, Pair: pair, WL: (Number(pips) >= 0) ? 'W' : 'L' };
        const existing = JSON.parse(localStorage.getItem('journalData') || '[]');
        existing.unshift(obj);
        localStorage.setItem('journalData', JSON.stringify(existing));
        rerenderAll();
      }
    });
  }

  function downloadBlob(text, filename, mime){
    const blob = new Blob([text], {type: mime});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=> URL.revokeObjectURL(url), 1000);
  }

  // navigation
  prevBtn.addEventListener('click', ()=> {
    viewDate.setMonth(viewDate.getMonth() - 1);
    renderCalendar();
  });
  nextBtn.addEventListener('click', ()=> {
    viewDate.setMonth(viewDate.getMonth() + 1);
    renderCalendar();
  });

  // rerender convenience
  function rerenderAll(){
    renderKpis();
    renderRecent();
    renderCalendar();
    // also trigger charts if present
    if(window._G_graphs_rerender) window._G_graphs_rerender();
  }

  // initial render
  renderWeekdays();
  setupImportExport();
  rerenderAll();

  // Expose rerender for external updates
  window._G_dashboard_rerender = rerenderAll;

})();
