// performance.js
(function(){
  const GT = window.GTracker;
  if(!GT) return;

  function getRandomColor(seed){
    // deterministic-ish color from string
    let hash = 0;
    for(let i=0;i<seed.length;i++) hash = seed.charCodeAt(i) + ((hash<<5)-hash);
    const c = (hash & 0x00FFFFFF).toString(16).toUpperCase();
    return '#' + '00000'.substring(0,6-c.length) + c;
  }

  function makeTableBy(key, highlightPairs=false){
    const groups = {};
    GT.getState().rows.forEach(r=>{
      const k = r[key] || 'Unknown';
      groups[k] = groups[k] || {count:0, sum:0, wins:0, losses:0, be:0};
      const p = Number(r.pips) || 0;
      groups[k].sum += p;
      if(p > 0) groups[k].wins++;
      else if(p < 0) groups[k].losses++;
      else groups[k].be++;
      groups[k].count++;
    });

    const tbl = document.createElement('table'); 
    tbl.className='data-table';
    tbl.style.width='100%';

    const thead = document.createElement('thead'); 
    thead.innerHTML = '<tr><th>Name</th><th>Count</th><th>Avg Return (pips)</th><th>Wins</th><th>Losses</th><th>Win %</th></tr>';
    tbl.appendChild(thead);

    const tbody = document.createElement('tbody');

    Object.entries(groups).forEach(([k,v])=>{
      const tr = document.createElement('tr');
      const avg = (v.sum / (v.count||1)).toFixed(2);
      const tradesForWinRate = v.wins + v.losses;
      const winp = tradesForWinRate ? Math.round((v.wins / tradesForWinRate) * 100) : 0;

      tr.innerHTML = `<td>${k}</td><td>${v.count}</td><td>${avg}</td><td>${v.wins}</td><td>${v.losses}</td><td>${winp}%</td>`;

      if(highlightPairs){
        // last table: only highlight XAUUSD or GBPJPY
        if(k === 'XAUUSD' || k === 'GBPJPY'){
          tr.style.background = '#3ab0ff33';
          tr.style.color = '#fff';
        }
      } else {
        // highlight rows with win % >=70%
        if(winp >= 70){
          tr.style.background = getRandomColor(k) + '33'; // light transparency
          tr.style.color = '#fff';
        }
      }

      tbody.appendChild(tr);
    });

    tbl.appendChild(tbody);
    return tbl;
  }

  // Tables
  const tableMap = [
    {id:'tableTradeType', key:'type'},
    {id:'tableTimeFrame', key:'tf'},
    {id:'tablePosition', key:'position'},
    {id:'tablePairs', key:'pair', highlightPairs:true} // last table
  ];

  tableMap.forEach(t=>{
    const container = document.getElementById(t.id);
    container.innerHTML='';
    container.appendChild(makeTableBy(t.key, t.highlightPairs));
  });

})();
