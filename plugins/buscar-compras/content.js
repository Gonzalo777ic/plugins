(() => {
  if (window.__fdBuscar) return;
  window.__fdBuscar = true;

  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const fold = s => norm(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483646;';
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    *{box-sizing:border-box;font-family:Segoe UI,Roboto,Arial,sans-serif}
    button,input{font:inherit}
    .open{border:0;border-radius:20px;background:#0d6efd;color:#fff;padding:8px 14px;cursor:pointer;box-shadow:0 2px 8px #0003}
    .box{display:none;width:420px;max-width:92vw;max-height:70vh;overflow:auto;background:#fff;color:#222;border-radius:8px;padding:12px;box-shadow:0 8px 28px #0004;font-size:12.5px}
    h3{margin:0 0 6px;font-size:14px}
    .hint{margin:0 0 8px;color:#555;font-size:11.5px}
    .row{display:flex;gap:6px}
    input{flex:1;padding:6px;border:1px solid #bbb;border-radius:4px}
    button.go{border:0;border-radius:4px;background:#0d6efd;color:#fff;padding:6px 10px;cursor:pointer}
    button.x{border:0;background:transparent;color:#666;cursor:pointer;float:right}
    .st{margin:8px 0;padding:5px 8px;border-radius:4px;background:#e7f1ff}
    .st.ok{background:#d1e7dd}.st.warn{background:#fff3cd}
    a.hit{display:block;text-decoration:none;color:inherit;border-top:1px solid #eee;padding:6px 0}
    a.hit:hover{background:#f6f9ff}
    .meta{color:#333;font-weight:600}
    .tag{display:inline-block;margin-left:6px;padding:0 5px;border-radius:8px;background:#e7f1ff;color:#0d6efd;font-weight:500;font-size:11px}
    .snip{color:#444;margin-top:2px}
  </style>
  <button class="open" id="open">Buscar en compras</button>
  <div class="box" id="box">
    <button class="x" id="close" title="Cerrar">✕</button>
    <h3>Buscar en compras</h3>
    <p class="hint">Todas las palabras, en la descripción de la línea o en las observaciones. <span id="scope"></span></p>
    <div class="row">
      <input id="q" placeholder="palabras, todas deben aparecer">
      <button class="go" id="go">Buscar</button>
    </div>
    <div class="st" id="st" hidden></div>
    <div id="out"></div>
  </div>`;
  const $ = id => root.getElementById(id);

  let abort = null;
  const setSt = (m, c) => {
    $('st').hidden = !m;
    $('st').textContent = m || '';
    $('st').className = 'st ' + (c || '');
  };
  function scopeText() {
    const f = filters();
    const emp = f.empresa === '1' ? 'GEXIM' : f.empresa === '2' ? 'FCM' : 'GEXIM y FCM';
    return `${emp} · ${f.desde || 'sin desde'} a ${f.hasta || 'sin hasta'}. Usa el filtro de esta pantalla.`;
  }
  $('open').onclick = () => {
    const open = $('box').style.display !== 'block';
    $('box').style.display = open ? 'block' : 'none';
    $('open').style.display = open ? 'none' : '';
    if (open) { $('scope').textContent = scopeText(); $('q').focus(); }
  };
  $('close').onclick = () => {
    if (abort) abort.abort();
    $('box').style.display = 'none';
    $('open').style.display = '';
  };
  $('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });
  $('go').onclick = () => run($('q').value);

  function filters() {
    const form = document.querySelector('form[name="filtro"]');
    const val = name => {
      const el = form && form.querySelector(`[name="${name}"]`);
      return el ? el.value : '';
    };
    return { empresa: val('filtro_empresa'), desde: val('Desde'), hasta: val('Hasta') };
  }
  function pageUrl(path, extra) {
    const f = filters();
    const q = new URLSearchParams({
      filtro_empresa: f.empresa,
      Desde: f.desde,
      Hasta: f.hasta,
      filtro_nombre: '',
      filtro_codigo: '',
      filtro_id: '',
      referencia: '',
      filtro_estado: '',
      Page: String(extra.page),
      SelPag: '100',
      ilist: '1'
    });
    return `${location.origin}${path}?${q}`;
  }
  async function getDoc(url, signal) {
    const res = await fetch(url, { credentials: 'include', signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const html = await res.text();
    if (/\/Account\/Login/i.test(res.url) || /name="Password"|Ingresar con google/.test(html.slice(0, 4000))) {
      throw new Error('la sesión no está activa');
    }
    return new DOMParser().parseFromString(html, 'text/html');
  }
  function totalOf(doc) {
    const m = norm(doc.body ? doc.body.textContent : '').match(/(\d+)\s*-\s*\d+\s+de\s+(\d+)/);
    return m ? Number(m[2]) : 0;
  }
  function tableByHead(doc, needle) {
    return [...doc.querySelectorAll('table')].find(t =>
      [...t.querySelectorAll('th')].some(th => fold(th.textContent) === needle));
  }
  function colMap(table) {
    const names = [];
    [...table.querySelectorAll('th')].forEach(th => {
      const n = fold(th.textContent);
      for (let i = 0; i < (th.colSpan || 1); i++) names.push(i === 0 ? n : '');
    });
    return names;
  }
  function cell(td, names, key) {
    const i = names.indexOf(key);
    return i >= 0 && td[i] ? norm(td[i].textContent) : '';
  }
  async function eachPage(path, needle, mapRow, signal, onPage) {
    const rows = [];
    for (let page = 1; page <= 30; page++) {
      const doc = await getDoc(pageUrl(path, { page }), signal);
      const table = tableByHead(doc, needle);
      const batch = [];
      if (table) {
        const names = colMap(table);
        [...table.querySelectorAll('tr')].forEach(tr => {
          const td = [...tr.querySelectorAll('td')];
          if (!td.length) return;
          const row = mapRow(td, names);
          if (row) batch.push(row);
        });
      }
      rows.push(...batch);
      const total = totalOf(doc);
      onPage(rows.length, total || rows.length);
      if (!batch.length || rows.length >= total) break;
    }
    return rows;
  }

  function termsOf(q) {
    return [...new Set(fold(q).split(/[^a-z0-9]+/).filter(t => t.length >= 2))];
  }
  function hasAll(text, terms) {
    const h = fold(text);
    return terms.every(t => h.includes(t));
  }
  function snippet(text, terms) {
    const raw = norm(text);
    const h = fold(raw);
    let at = -1;
    terms.forEach(t => {
      const i = h.indexOf(t);
      if (i >= 0 && (at < 0 || i < at)) at = i;
    });
    if (at < 0) return raw.slice(0, 180);
    const start = Math.max(0, at - 50);
    const end = Math.min(raw.length, at + 130);
    return (start ? '…' : '') + raw.slice(start, end) + (end < raw.length ? '…' : '');
  }
  async function pool(items, n, fn) {
    let cursor = 0;
    const out = new Array(items.length);
    async function worker() {
      while (cursor < items.length) {
        const i = cursor++;
        out[i] = await fn(items[i], i);
      }
    }
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
    return out;
  }

  function editUrl(id) {
    return `/OrdenCompra/Edit/?id=${encodeURIComponent(id)}&id2=0&tab=1&Page=1&idpv=0&blank=0&ref=&UrlBase=OrdenCompra`;
  }
  async function readObs(id, signal) {
    const doc = await getDoc(location.origin + editUrl(id), signal);
    const ta = doc.querySelector('#ordencompra_observaciones');
    return norm(ta ? (ta.value || ta.textContent) : '');
  }

  function render(hits) {
    if (!hits.length) {
      $('out').textContent = '';
      return;
    }
    $('out').innerHTML = hits.map(h => `
      <a class="hit" target="_blank" rel="noopener" href="${esc(editUrl(h.id))}">
        <div class="meta">OC ${esc(h.id)} · ${esc(h.empresa || '—')} · ${esc(h.fecha || '')} · ${esc(h.proveedor || '')}<span class="tag">${esc(h.donde)}</span></div>
        <div class="snip">${esc(h.texto)}</div>
      </a>`).join('');
  }

  async function run(raw) {
    const terms = termsOf(raw);
    if (!terms.length) { setSt('Escribe al menos una palabra de 2 letras.', 'warn'); return; }
    if (abort) abort.abort();
    abort = new AbortController();
    const signal = abort.signal;
    $('go').disabled = true;
    $('out').textContent = '';
    $('scope').textContent = scopeText();
    try {
      setSt('Leyendo descripciones del reporte…');
      const lines = await eachPage('/OrdenCompra/ReporteDetallado', 'descripcion', (td, names) => ({
        id: cell(td, names, 'oc'),
        fecha: cell(td, names, 'fecha'),
        proveedor: cell(td, names, 'proveedor'),
        codigo: cell(td, names, 'codigo'),
        descripcion: cell(td, names, 'descripcion')
      }), signal, (n, total) => setSt(`Descripciones: ${n} de ${total}…`));

      setSt('Leyendo la lista de órdenes…');
      const orders = await eachPage('/OrdenCompra/Index', 'observacion', (td, names) => ({
        id: cell(td, names, 'id'),
        empresa: cell(td, names, 'empresa'),
        fecha: cell(td, names, 'fecha'),
        proveedor: cell(td, names, 'proveedor'),
        obsCorta: cell(td, names, 'observacion')
      }), signal, (n, total) => setSt(`Órdenes: ${n} de ${total}…`));

      const byId = new Map(orders.filter(o => o.id).map(o => [o.id, o]));
      const ids = [...byId.keys()];
      const cap = 200;
      const slice = ids.slice(0, cap);
      let done = 0;
      const obsList = await pool(slice, 3, async id => {
        const obs = await readObs(id, signal);
        done++;
        if (done % 3 === 0 || done === slice.length) setSt(`Observaciones ${done} de ${slice.length}…`);
        return obs;
      });
      const obsOf = new Map(slice.map((id, i) => [id, obsList[i] || '']));

      const hits = [];
      lines.forEach(line => {
        if (!line.id || !hasAll(`${line.codigo} ${line.descripcion}`, terms)) return;
        const order = byId.get(line.id) || {};
        hits.push({
          id: line.id,
          empresa: order.empresa || '',
          fecha: line.fecha || order.fecha || '',
          proveedor: line.proveedor || order.proveedor || '',
          donde: 'Descripción',
          texto: snippet(`${line.codigo} ${line.descripcion}`.trim(), terms)
        });
      });
      ids.forEach(id => {
        const obs = obsOf.get(id) || '';
        if (!obs || !hasAll(obs, terms)) return;
        const order = byId.get(id);
        hits.push({
          id,
          empresa: order.empresa || '',
          fecha: order.fecha || '',
          proveedor: order.proveedor || '',
          donde: 'Observación',
          texto: snippet(obs, terms)
        });
      });

      const extra = ids.length > cap ? ` Revisé observaciones completas de ${cap} de ${ids.length}; acota las fechas para el resto.` : '';
      if (!hits.length) setSt('Ninguna compra de este filtro contiene esas palabras.' + extra, 'warn');
      else setSt(`${hits.length} coincidencia(s) en ${lines.length} líneas y ${ids.length} órdenes.` + extra, 'ok');
      render(hits.slice(0, 80));
      if (hits.length > 80) setSt($('st').textContent + ' Mostrando 80.', 'ok');
    } catch (e) {
      if (e.name === 'AbortError') setSt('Búsqueda cancelada.', 'warn');
      else setSt('No se pudo buscar (' + e.message + ').', 'warn');
    } finally {
      $('go').disabled = false;
      if (abort && abort.signal === signal) abort = null;
    }
  }
})();
