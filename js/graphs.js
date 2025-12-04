// graphs.js
(function(){
  const GT = window.GTracker;
  if(!GT) return;

  const ctxProgress = document.getElementById('progressWorm')?.getContext('2d');
  const ctxSetup = document.getElementById('winBySetup')?.getContext('2d');
  const ctxTF = document.getElementById('timeframeChart')?.getContext('2d');

  let chartProgress, chartSetup, chartTF;

  function render(){
    const rows = [...GT.getState().rows].sort((a,b)=> (a.date||'').localeCompare(b.date||''));
    // progress cumulative
    let cum = 0; const labels = [], data = [];
    rows.forEach(r=>{ cum += Number(r.pips||0); labels.push(r.date||''); data.push(cum); });
    if(chartProgress) chartProgress.destroy();
    chartProgress = new Chart(ctxProgress, {
      type:'line',
      data:{labels, datasets:[{label:'Cumulative PnL', data, fill:true, tension:0.3}]},
      options:{plugins:{legend:{display:false}}}
    });

    // winrate by setup
    const setups = {};
    rows.forEach(r=>{
      const k = r.type || 'Unknown';
      setups[k] = setups[k] || {wins:0,total:0};
      setups[k].total++;
      if(Number(r.pips) > 0) setups[k].wins++;
    });
    const sLabels = Object.keys(setups);
    const sValues = sLabels.map(k => Math.round((setups[k].wins / (setups[k].total||1))*100));
    if(chartSetup) chartSetup.destroy();
    chartSetup = new Chart(ctxSetup, {type:'bar', data:{labels:sLabels, datasets:[{label:'Win %', data:sValues}]}, options:{indexAxis:'y'}});

    // timeframe profit
    const tfs = {};
    rows.forEach(r=>{ const k = r.tf || 'Unknown'; tfs[k] = (tfs[k]||0) + Number(r.pips||0); });
    const tfLabels = Object.keys(tfs);
    const tfValues = tfLabels.map(k=>tfs[k]);
    if(chartTF) chartTF.destroy();
    chartTF = new Chart(ctxTF, {type:'bar', data:{labels:tfLabels, datasets:[{label:'Total pips', data:tfValues}]}, options:{}});
  }

  render();

  // expose for rerender
  window._G_graphs_rerender = render;
})();
