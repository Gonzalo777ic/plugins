(() => {
  if (window.__fdNomina) return;
  window.__fdNomina = true;

  const HEAD = ['15. NOMBRES Y APELLIDOS', '16. DNI', '17. ÁREA', '18. FIRMA', '19. OBSERVACIONES'];
  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const low = s => norm(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // ---------- Lectura de la tabla ----------
  function findTable() {
    for (const t of document.querySelectorAll('table')) {
      const hs = [...t.querySelectorAll('th')].map(x => low(x.textContent));
      if (hs.includes('empresa') && hs.includes('documento')) return t;
    }
    return null;
  }
  function parseDate(s) {
    const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || '');
    return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
  }
  function readData(areaFrom) {
    const t = findTable();
    if (!t) throw new Error('No encontré la tabla de contratos en esta página.');
    const heads = [...t.querySelectorAll('thead th, tr th')].map(x => low(x.textContent));
    const ix = n => heads.indexOf(n);
    const iE = ix('empresa'), iT = ix('tipo'), iG = ix('grupo'), iD = ix('documento'), iN = ix('nombre'), iC = ix('cese');
    if ([iE, iD, iN, iC].includes(-1)) throw new Error('Faltan columnas esperadas (Empresa, Documento, Nombre, Cese).');
    const iA = areaFrom === 'tipo' ? iT : iG;
    const today = new Date(); today.setHours(23, 59, 59, 999);
    const seen = new Set(); const rows = []; let total = 0, ceased = 0, dup = 0;
    t.querySelectorAll('tbody tr').forEach(tr => {
      const td = tr.querySelectorAll('td');
      if (td.length <= iC) return;
      total++;
      const ceseTxt = norm(td[iC].textContent);
      const ceseDate = parseDate(ceseTxt);
      // Cesado = tiene fecha de cese igual o anterior a hoy
      if (ceseTxt && (!ceseDate || ceseDate <= today)) { ceased++; return; }
      const r = {
        empresa: norm(td[iE].textContent),
        nombre: norm(td[iN].textContent),
        dni: norm(td[iD].textContent),
        area: iA >= 0 ? norm(td[iA].textContent) : ''
      };
      const key = r.empresa + '|' + r.dni;
      if (seen.has(key)) { dup++; return; }
      seen.add(key);
      rows.push(r);
    });
    return { rows, total, ceased, dup };
  }

  // ---------- UI (Shadow DOM) ----------
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647;';
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    *{box-sizing:border-box;font-family:Segoe UI,Roboto,Arial,sans-serif}
    .fab{background:#0d6efd;color:#fff;border:0;border-radius:24px;padding:10px 16px;font-size:13px;cursor:pointer;box-shadow:0 2px 8px #0004}
    .panel{display:none;width:420px;max-height:80vh;overflow:auto;background:#fff;border:1px solid #ccc;border-radius:8px;box-shadow:0 4px 16px #0004;padding:12px;font-size:12.5px;color:#222;margin-bottom:8px}
    .panel.open{display:block}
    h3{margin:0 0 8px;font-size:14px}
    label{display:block;margin:4px 0}
    select{width:100%;padding:4px;margin:2px 0 6px}
    .btns{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
    button.b{border:0;border-radius:4px;padding:7px 10px;font-size:12px;cursor:pointer;color:#fff;background:#198754}
    button.b.alt{background:#0d6efd} button.b.gr{background:#6c757d}
    .st{margin:6px 0;padding:6px;border-radius:4px;background:#eef;font-size:12px}
    .st.warn{background:#fff3cd} .st.err{background:#f8d7da} .st.ok{background:#d1e7dd}
    table{border-collapse:collapse;width:100%;font-size:11px}
    td,th{border:1px solid #ddd;padding:2px 4px;text-align:left}
    th{background:#f1f1f1}
  </style>
  <div class="panel" id="p">
    <h3>Personal activo (sin cesados)</h3>
    <label>Empresa
      <select id="emp"></select>
    </label>
    <label>Columna ÁREA tomada de
      <select id="area"><option value="grupo">Grupo</option><option value="tipo">Tipo</option></select>
    </label>
    <label><input type="checkbox" id="blank" checked> Incluir columnas vacías FIRMA y OBSERVACIONES</label>
    <label><input type="checkbox" id="hdr"> Incluir encabezados al copiar</label>
    <div class="btns">
      <button class="b gr" id="refresh">↻ Releer tabla</button>
      <button class="b alt" id="copy">📋 Copiar (para pegar en Excel)</button>
      <button class="b" id="xall">⬇ Excel: 1 hoja por empresa</button>
      <button class="b" id="xsep">⬇ Excel: 1 archivo por empresa</button>
    </div>
    <div class="st" id="st"></div>
    <div id="prev"></div>
  </div>
  <button class="fab" id="fab">📋 Listado personal</button>`;
  const $ = id => root.getElementById(id);
  let data = null;

  function status(msg, cls) { const s = $('st'); s.textContent = msg; s.className = 'st ' + (cls || ''); }
  function groups() {
    const g = {};
    data.rows.forEach(r => (g[r.empresa] = g[r.empresa] || []).push(r));
    return g;
  }
  function selectedRows() {
    const e = $('emp').value;
    return e === '__all' ? data.rows : data.rows.filter(r => r.empresa === e);
  }
  function toAoa(rows, withHeader) {
    const blank = $('blank').checked;
    const h = blank ? HEAD : HEAD.slice(0, 3);
    const out = rows.map(r => { const a = [r.nombre, r.dni, r.area]; if (blank) a.push('', ''); return a; });
    return withHeader ? [h, ...out] : out;
  }

  function load() {
    try {
      data = readData($('area').value);
    } catch (e) { data = null; status(e.message, 'err'); $('prev').innerHTML = ''; return false; }
    const prev = $('emp').value;
    const names = Object.keys(groups()).sort();
    $('emp').innerHTML = '<option value="__all">Todas las empresas (' + data.rows.length + ')</option>' +
      names.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${n} (${groups()[n].length})</option>`).join('');
    if ([...$('emp').options].some(o => o.value === prev)) $('emp').value = prev;
    let msg = `Leídos ${data.total} · activos ${data.rows.length} · cesados excluidos ${data.ceased}` + (data.dup ? ` · duplicados ${data.dup}` : '') + '.';
    let cls = 'ok';
    if (data.total >= 100) { msg += ' ⚠ La pantalla muestra máx. 100 registros: puede faltar gente. Marca "Solo activos" o filtra por Empresa y vuelve a leer.'; cls = 'warn'; }
    status(msg, cls);
    renderPrev();
    return true;
  }
  function renderPrev() {
    const rows = selectedRows().slice(0, 8);
    $('prev').innerHTML = '<table><tr><th>Nombres y apellidos</th><th>DNI</th><th>Área</th></tr>' +
      rows.map(r => `<tr><td>${r.nombre}</td><td>${r.dni}</td><td>${r.area}</td></tr>`).join('') + '</table>' +
      (selectedRows().length > 8 ? `<div style="margin-top:4px;color:#666">… y ${selectedRows().length - 8} más</div>` : '');
  }

  const safeSheet = (n, used) => {
    let s = n.replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || 'Hoja';
    let k = s, i = 2; while (used.has(k)) k = s.slice(0, 28) + ' ' + i++;
    used.add(k); return k;
  };
  const mkSheet = rows => {
    const ws = XLSX.utils.aoa_to_sheet(toAoa(rows, true));
    ws['!cols'] = [{ wch: 42 }, { wch: 14 }, { wch: 20 }, { wch: 22 }, { wch: 30 }];
    return ws;
  };
  const stamp = () => new Date().toISOString().slice(0, 10);
  const safeFile = s => s.replace(/[\\/:*?"<>|]/g, '').trim();

  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); }
    catch {
      const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta);
      ta.select(); document.execCommand('copy'); ta.remove();
    }
  }

  $('fab').onclick = () => { $('p').classList.toggle('open'); if ($('p').classList.contains('open')) load(); };
  $('refresh').onclick = load;
  $('emp').onchange = renderPrev;
  $('area').onchange = load;
  $('blank').onchange = renderPrev;

  $('copy').onclick = async () => {
    if (!load()) return;
    const rows = selectedRows();
    const txt = toAoa(rows, $('hdr').checked).map(r => r.map(c => String(c).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
    await copyText(txt);
    status(`Copiadas ${rows.length} filas. Pega con Ctrl+V en Excel.`, 'ok');
  };
  $('xall').onclick = () => {
    if (!load()) return;
    const g = groups(), wb = XLSX.utils.book_new(), used = new Set();
    const names = $('emp').value === '__all' ? Object.keys(g).sort() : [$('emp').value];
    names.forEach(n => XLSX.utils.book_append_sheet(wb, mkSheet(g[n]), safeSheet(n, used)));
    XLSX.writeFile(wb, `Personal_activo_${stamp()}.xlsx`);
    status(`Excel generado con ${names.length} hoja(s).`, 'ok');
  };
  $('xsep').onclick = () => {
    if (!load()) return;
    const g = groups();
    const names = $('emp').value === '__all' ? Object.keys(g).sort() : [$('emp').value];
    names.forEach((n, i) => setTimeout(() => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, mkSheet(g[n]), safeSheet(n, new Set()));
      XLSX.writeFile(wb, `Personal_${safeFile(n)}_${stamp()}.xlsx`);
    }, i * 400));
    status(`Descargando ${names.length} archivo(s). Si Chrome pregunta, permite descargas múltiples.`, 'ok');
  };
})();
