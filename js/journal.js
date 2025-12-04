// journal.js
(function() {
  const GT = window.GTracker;
  if(!GT) return;

  const head = document.getElementById('journalHead');
  const body = document.getElementById('journalBody');

  function buildTable() {
    head.innerHTML = '';
    body.innerHTML = '';

    // Build header
    const trh = document.createElement('tr');
    GT.getState().columns.forEach(col => {
      const th = document.createElement('th'); th.innerText = col.label;
      trh.appendChild(th);
    });
    const thActions = document.createElement('th'); thActions.innerText = 'Actions';
    trh.appendChild(thActions);
    head.appendChild(trh);

    // Build rows
    GT.getState().rows.forEach((r, idx) => {
      const tr = document.createElement('tr');
      GT.getState().columns.forEach(col => {
        const td = document.createElement('td');
        const v = r[col.key] || '';
        if(col.key === 'time_img' && v){
          const a = document.createElement('a'); a.href=v; a.target='_blank'; a.innerText='View'; td.appendChild(a);
        } else if(col.key === 'discord' && v){
          const a = document.createElement('a'); a.href=v; a.target='_blank'; a.innerText='Link'; td.appendChild(a);
        } else td.innerText = v;
        tr.appendChild(td);
      });

      const tdActions = document.createElement('td');
      const edit = document.createElement('button'); edit.className='btn btn-ghost'; edit.innerText='Edit';
      edit.onclick = ()=> openEdit(idx);
      const del = document.createElement('button'); del.className='btn btn-ghost'; del.innerText='Delete';
      del.onclick = ()=> { if(confirm('Delete?')){ GT.deleteRow(idx); buildTable(); } };
      tdActions.appendChild(edit); tdActions.appendChild(del);
      tr.appendChild(tdActions);
      body.appendChild(tr);
    });
  }

  function openEdit(idx) {
    const r = GT.getState().rows[idx];
    const newRow = {};
    GT.getState().columns.forEach(col => {
      const val = prompt(`Edit ${col.label}`, r[col.key] || '');
      newRow[col.key] = (col.key === 'pips' ? Number(val) : val);
    });
    GT.updateRow(idx, newRow);
    buildTable();
  }

  // Add row wizard
  document.getElementById('addRowBtn_j').addEventListener('click', () => {
    const newRow = {};
    GT.getState().columns.forEach(col => {
      const val = prompt(`Value for ${col.label} (leave blank for empty)`);
      newRow[col.key] = (col.key === 'pips') ? (Number(val)||0) : (val||'');
    });
    GT.addRow(newRow);
    buildTable();
  });

  // Add column
  document.getElementById('colBtn').addEventListener('click', () => {
    const label = prompt('New column label');
    if(!label) return;
    GT.addColumn(label);
    buildTable();
  });

  // Export button
  document.getElementById('exportBtn_j').addEventListener('click', () => {
    const csv = GT.exportCSV();
    if(!csv){ alert('No rows to export'); return; }
    const blob = new Blob([csv], {type:'text/csv'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href=url; a.download='gtracker_export.csv'; document.body.appendChild(a); a.click(); a.remove();
  });

  // Import button (CSV/XLS/XLSX)
  document.getElementById('importBtn_j').addEventListener('click', () => {
    const f = document.createElement('input'); f.type='file'; f.accept='.csv,.xls,.xlsx';
    f.onchange = async e => {
      const file = e.target.files[0];
      if(!file) return;

      const reader = new FileReader();
      reader.onload = async evt => {
        const data = evt.target.result;
        let rows = [];
        if(file.name.endsWith('.csv')){
          rows = Papa.parse(data, {header:true, skipEmptyLines:true}).data;
        } else {
          const workbook = XLSX.read(data, {type:'binary'});
          const sheet = workbook.Sheets[workbook.SheetNames[0]];
          rows = XLSX.utils.sheet_to_json(sheet);
        }

        // auto map columns
        rows.forEach(row => {
          const mappedRow = {};
          GT.getState().columns.forEach(col => {
            mappedRow[col.key] = row[col.label] || row[col.key] || '';
          });
          GT.addRow(mappedRow);
        });

        buildTable();
        location.reload();
      };

      if(file.name.endsWith('.csv')) reader.readAsText(file);
      else reader.readAsBinaryString(file);
    };
    f.click();
  });

  // Enable paste from Excel into table directly
  body.addEventListener('paste', (e) => {
    const clipboardData = e.clipboardData || window.clipboardData;
    const pastedData = clipboardData.getData('text/plain');
    const lines = pastedData.split(/\r\n|\n/).filter(l => l.trim());
    lines.forEach(line => {
      const values = line.split('\t');
      const newRow = {};
      GT.getState().columns.forEach((col, idx) => {
        newRow[col.key] = (col.key === 'pips' ? Number(values[idx]||0) : values[idx]||'');
      });
      GT.addRow(newRow);
    });
    buildTable();
  });

  // Initial render
  buildTable();
})();
// Clear Journal button
document.getElementById('clearBtn_j').addEventListener('click', () => {
    if(confirm("Are you sure you want to clear the entire journal? This cannot be undone.")) {
        // clear all rows in GTracker
        if (window.GTracker && typeof window.GTracker.clearAllRows === 'function') {
            window.GTracker.clearAllRows();
        } else if (window.GTracker && typeof window.GTracker.reset === 'function') {
            // fallback: reset everything (columns + rows)
            window.GTracker.reset();
        }
        // rebuild the table to reflect changes
        buildTable();
    }
});
