// app.js - core data model and utilities
(function(){
  const STORAGE_KEY = 'gtracker_v2';
  const defaultColumns = [
    {key:'date', label:'Trade Date'},
    {key:'pair', label:'Pair'},
    {key:'tf', label:'Entry TF'},
    {key:'pips', label:'Profit In Pips'},
    {key:'position', label:'Position'},
    {key:'type', label:'Trade Type'},
    {key:'time_img', label:'Time & Image'},
    {key:'wl', label:'W/L'},
    {key:'profit_pct', label:'Profit %'},
    {key:'discord', label:'Discord Link'},
    {key:'notes', label:'Notes'}
  ];

  let state = {columns: defaultColumns.slice(), rows: []};

  function load(){
    try{
      const raw = localStorage.getItem(STORAGE_KEY);
      if(raw) state = JSON.parse(raw);
    }catch(e){ console.error('load error',e) }
  }

  function save(){
    try{
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }catch(e){ console.error('save error',e)}
  }

  function reset(){
    state = {columns: defaultColumns.slice(), rows: []};
    save();
  }

  // Rows API
  function addRow(row){ // row is plain object matching columns keys
    state.rows.unshift(row);
    save();
  }

  function updateRow(index, row){
    state.rows[index] = row;
    save();
  }

  function deleteRow(index){
    state.rows.splice(index,1);
    save();
  }

  // ✅ Clear all rows
  function clearAllRows(){
    state.rows = [];
    save();
    // optional: clear localStorage if you want
    // localStorage.removeItem(STORAGE_KEY);
  }

  // Columns API
  function addColumn(label){
    const key = label.trim().toLowerCase().replace(/[^a-z0-9_]/g,'_') + '_' + Date.now().toString(36);
    state.columns.push({key,label});
    state.rows.forEach(r=>{ if(!(key in r)) r[key]=''; });
    save();
    return key;
  }

  function removeColumn(key){
    state.columns = state.columns.filter(c=>c.key!==key);
    state.rows.forEach(r=> delete r[key]);
    save();
  }

  // Import (CSV/XLSX) - maps common names to our keys
  function importCSVText(csvText){
    const parsed = Papa.parse(csvText, {header:true,skipEmptyLines:true});
    parsed.data.forEach(r=>{
      const mapped = mapRowKeys(r);
      state.rows.push(mapped);
    });
    save();
  }

  function mapRowKeys(row){
    // simple heuristics - map known header names to internal keys
    const map = {};
    map.date = row['Trade Date'] || row['Date'] || row['trade_date'] || row['date'] || '';
    map.pair = row['Pair'] || row['pair'] || row['symbol'] || '';
    map.tf = row['Entry TF'] || row['tf'] || '';
    map.pips = row['Profit In Pips'] || row['pips'] || row['Profit'] || row['profit'] || 0;
    map.position = row['Position'] || row['position'] || '';
    map.type = row['Trade Type'] || row['type'] || '';
    map.time_img = row['Time & Image'] || row['time_img'] || row['image'] || '';
    map.wl = row['W/L'] || row['wl'] || (Number(map.pips) >= 0 ? 'W' : 'L');
    map.profit_pct = row['Profit %'] || row['profit_pct'] || '';
    map.discord = row['Discord Link'] || row['discord'] || '';
    map.notes = row['Notes'] || row['notes'] || '';
    return map;
  }

  // File import wrapper (File object)
  function importFile(file){
    return new Promise((resolve,reject)=>{
      const name = file.name.toLowerCase();
      if(name.endsWith('.csv')){
        const reader = new FileReader();
        reader.onload = e => { importCSVText(e.target.result); resolve(); };
        reader.onerror = reject;
        reader.readAsText(file);
      } else if(name.endsWith('.xls') || name.endsWith('.xlsx')){
        const reader = new FileReader();
        reader.onload = e=>{
          const wb = XLSX.read(e.target.result, {type:'array'});
          const sheet = wb.Sheets[wb.SheetNames[0]];
          const csv = XLSX.utils.sheet_to_csv(sheet);
          importCSVText(csv);
          resolve();
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
      } else reject(new Error('Unsupported file'));
    });
  }

  // export CSV
  function exportCSV(){
    if(!state.rows.length) return null;
    const csv = Papa.unparse(state.rows);
    return csv;
  }

  // Filters & stats
  function filterRows({from, to, pair} = {}){
    return state.rows.filter(r=>{
      if(from){
        if(!r.date) return false;
        if(new Date(r.date) < new Date(from)) return false;
      }
      if(to){
        if(!r.date) return false;
        if(new Date(r.date) > new Date(to)) return false;
      }
      if(pair && pair !== '') if((r.pair||'') !== pair) return false;
      return true;
    });
  }

  function computeStats(rows = state.rows){
    let wins = 0, losses = 0, be = 0, total = 0, totalPips = 0;
    rows.forEach(r=>{
      const p = Number(r.pips) || 0;
      totalPips += p;
      total++;
      if(p > 0) wins++;
      else if(p < 0) losses++;
      else be++;
    });
    const winRate = total ? Math.round((wins/total)*100) : 0;
    const winsSum = rows.filter(r=>Number(r.pips) > 0).reduce((s,x)=>s+Number(x.pips||0),0);
    const lossesSum = Math.abs(rows.filter(r=>Number(r.pips) < 0).reduce((s,x)=>s+Number(x.pips||0),0));
    const profitFactor = lossesSum === 0 ? (winsSum === 0 ? 0 : Infinity) : (winsSum / lossesSum);
    return {wins, losses, be, total, totalPips, winRate, profitFactor, winsSum, lossesSum};
  }

  // public API
  window.GTracker = {
    load, save, reset,
    getState: ()=>state,
    addRow, updateRow, deleteRow,
    clearAllRows,        // ✅ added
    addColumn, removeColumn,
    importFile, importCSVText, exportCSV,
    filterRows, computeStats
  };

  // initialize
  load();
})();
