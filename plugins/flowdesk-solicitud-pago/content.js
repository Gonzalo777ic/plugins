(() => {
  if (window.__fdPago) return;
  window.__fdPago = true;

  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const low = s => norm(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const LS = 'fdPago.v1';
  const mem = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } };
  const saveMem = o => { try { localStorage.setItem(LS, JSON.stringify(o)); } catch {} };
  const EMP_DEFAULT = {
    GEXIM: 'GEXIM S.A.C.',
    FCM: 'FIBRAS CORTADAS Y MONOFILAMENTOS S.A.C.'
  };

  // ---------- Modal (Shadow DOM) ----------
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:none;';
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    *{box-sizing:border-box;font-family:Segoe UI,Roboto,Arial,sans-serif}
    .bg{position:absolute;inset:0;background:#0006;display:flex;align-items:center;justify-content:center}
    .box{background:#fff;width:640px;max-width:95vw;max-height:92vh;overflow:auto;border-radius:8px;padding:14px;font-size:12.5px;color:#222}
    h3{margin:0 0 8px;font-size:15px}
    .hint{margin:0 0 8px;color:#666;font-size:11.5px}
    .g{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px}
    .f{display:flex;flex-direction:column} .f.w{grid-column:1/3}
    label{font-size:11px;color:#555;margin-bottom:2px}
    input,select,textarea{padding:5px;border:1px solid #bbb;border-radius:4px;font-size:12.5px}
    textarea{width:100%;height:230px;font-family:Consolas,monospace;margin-top:8px}
    .row{display:flex;gap:6px;align-items:center}
    .btns{display:flex;gap:8px;justify-content:flex-end;margin-top:8px;align-items:center}
    button{border:0;border-radius:4px;padding:8px 14px;cursor:pointer;color:#fff;background:#198754;font-size:13px}
    button.x{background:#6c757d}
    .msg{margin-right:auto;color:#198754;font-weight:600}
    .st{margin:8px 0 0;padding:5px 8px;border-radius:4px;background:#e7f1ff;font-size:12px}
    .st.ok{background:#d1e7dd}.st.warn{background:#fff3cd}
    button.s{background:#0d6efd;padding:4px 10px;font-size:12px}
  </style>
  <div class="bg" id="bg"><div class="box">
    <h3 id="title">Solicitud de pago</h3>
    <div id="panePago"><div class="g">
      <div class="f"><label>N° OC</label><input id="oc"></div>
      <div class="f"><label>Condición</label><input id="cond" value="al contado"></div>
      <div class="f w"><label>Empresa</label><input id="emp"></div>
      <div class="f w"><label>Proveedor</label><input id="prov"></div>
      <div class="f"><label>Importe total</label>
        <div class="row"><select id="cur"><option>S/</option><option>US$</option></select><input id="monto" style="flex:1"></div></div>
      <div class="f" style="justify-content:flex-end"><label style="font-size:12.5px"><input type="checkbox" id="igv" checked> Incluye IGV</label></div>
      <div class="f w"><label>Concepto (editable; viene de la Observación)</label><input id="conc"></div>
      <div class="f"><label>CC</label><input id="cc"></div>
      <div class="f"><label>Sub CC(s)</label><input id="sub"></div>
    </div></div>
    <div id="paneReem" style="display:none">
      <p class="hint">El monto queda en blanco. Envío y concepto salen de las Observaciones de Datos generales, con el número de OC.</p>
      <div class="g">
        <div class="f"><label>N° OC</label><input id="ocR"></div>
        <div class="f"><label>Monto a reembolsar (S/)</label><input id="montoR" placeholder="en blanco"></div>
        <div class="f w"><label>Envío (observaciones)</label><input id="envio"></div>
        <div class="f w"><label>Beneficiario</label><input id="ben" placeholder="Nombre completo"></div>
        <div class="f w"><label>Empresa</label><input id="empR"></div>
        <div class="f w"><label>Proveedor</label><input id="provR"></div>
        <div class="f w"><label>Concepto (observaciones)</label><input id="epps"></div>
      </div>
    </div>
    <div class="st" id="st"></div>
    <textarea id="out"></textarea>
    <div class="btns"><span class="msg" id="msg"></span>
      <button class="s" id="diag">🛠 Diagnóstico</button>
      <button class="s" id="reread">↻ Releer CC / Sub CC</button>
      <button class="x" id="close">Cerrar</button>
      <button id="copy">📋 Copiar solicitud</button></div>
  </div></div>`;
  const $ = id => root.getElementById(id);
  const fields = ['oc', 'cond', 'emp', 'prov', 'cur', 'monto', 'igv', 'conc', 'cc', 'sub', 'ocR', 'envio', 'ben', 'empR', 'provR', 'montoR', 'epps'];
  let mode = 'pago';

  function build() {
    const v = id => $(id).value.trim();
    if (mode === 'reem') {
      const obs = v('envio');
      $('out').value =
`SOLICITUD DE REEMBOLSO
Se solicita el reembolso por envío de ${obs} de la OC ${v('ocR')}.
Beneficiario: ${v('ben')}
Empresa: ${v('empR')}
Proveedor: ${v('provR')}
Monto a Reembolsar: S/ ${v('montoR')}
Concepto: Pago de transporte para el envío de EPPs (${v('epps') || obs}).`;
      return;
    }
    $('out').value =
`SOLICITUD DE PAGO - ${v('prov').toUpperCase()}
Se solicita el pago de la OC ${v('oc')} bajo condición ${v('cond')}

* Empresa: ${v('emp')}
* Proveedor: ${v('prov')}
* Importe Total: ${v('cur')} ${v('monto')}${$('igv').checked ? ' (Incluye IGV)' : ''}
* Concepto: ${v('conc')}

Clasificación de Gasto:

* CC: ${v('cc')}
* Sub CC(s): ${v('sub')}`;
  }
  function setMode(next) {
    mode = next;
    const pago = next === 'pago';
    $('panePago').style.display = pago ? '' : 'none';
    $('paneReem').style.display = pago ? 'none' : '';
    $('diag').style.display = $('reread').style.display = pago ? '' : 'none';
    $('title').textContent = pago ? 'Solicitud de pago' : 'Solicitud de reembolso';
    $('st').textContent = '';
  }
  fields.forEach(id => { $(id).addEventListener('input', build); $(id).addEventListener('change', build); });
  const dirty = { cc: false, sub: false, conc: false, envio: false, epps: false };
  ['cc', 'sub', 'conc', 'envio', 'epps'].forEach(k => $(k).addEventListener('input', () => (dirty[k] = true)));
  const setSt = (m, c) => { $('st').textContent = m; $('st').className = 'st ' + (c || ''); };
  $('reread').onclick = () => { dirty.cc = dirty.sub = dirty.conc = false; cache.delete($('oc').value.trim()); autoFill($('oc').value.trim()); };
  $('diag').onclick = async () => { const t = JSON.stringify(lastDiag, null, 1); try { await navigator.clipboard.writeText(t); } catch { $('out').value = t; $('out').select(); document.execCommand('copy'); build(); } setSt('Diagnóstico copiado al portapapeles. Pégalo en el chat.', 'ok'); };
  $('close').onclick = () => (host.style.display = 'none');
  $('bg').addEventListener('mousedown', e => { if (e.target === $('bg')) host.style.display = 'none'; });
  $('copy').onclick = async () => {
    const txt = $('out').value;
    try { await navigator.clipboard.writeText(txt); }
    catch { $('out').select(); document.execCommand('copy'); }
    const m = mem(); m.emp = m.emp || {}; m.prov = m.prov || {};
    if (mode === 'reem') {
      m.beneficiario = $('ben').value.trim();
    } else {
      if (current.empAbbr) m.emp[current.empAbbr] = $('emp').value.trim();
      m.prov[$('prov').value.trim()] = { cc: $('cc').value.trim(), sub: $('sub').value.trim() };
    }
    saveMem(m);
    $('msg').textContent = '¡Copiado!';
    setTimeout(() => ($('msg').textContent = ''), 2500);
  };

  let current = {};
  function empresaFull(abbr, memEmp) {
    return (memEmp && memEmp[abbr]) || EMP_DEFAULT[(abbr || '').toUpperCase()] || abbr || '';
  }
  function openModal(d) {
    const m = mem();
    setMode('pago');
    current = { empAbbr: d.empresa };
    const pm = (m.prov && m.prov[d.proveedor]) || {};
    $('oc').value = d.id;
    $('cond').value = 'al contado';
    $('emp').value = empresaFull(d.empresa, m.emp);
    $('prov').value = d.proveedor;
    $('cur').value = d.moneda;
    $('monto').value = d.total;
    $('igv').checked = true;
    $('conc').value = d.concepto;
    $('cc').value = pm.cc || '';
    $('sub').value = pm.sub || '';
    build();
    host.style.display = 'block';
    dirty.cc = dirty.sub = dirty.conc = false;
    autoFill(d.id);
  }
  function openReembolso(d) {
    const m = mem();
    setMode('reem');
    current = { empAbbr: d.empresa };
    $('ocR').value = d.id || '';
    $('envio').value = d.concepto || '';
    $('ben').value = m.beneficiario || '';
    $('empR').value = empresaFull(d.empresa, m.emp);
    $('provR').value = d.proveedor || '';
    $('montoR').value = '';
    $('epps').value = d.concepto || '';
    dirty.envio = dirty.epps = false;
    build();
    host.style.display = 'block';
    loadObs(d.id);
  }

  // ---------- Lectura de la tabla de OC ----------
  function headerInfo(t) {
    const ths = [...t.querySelectorAll('th')];
    const names = []; // expandido por colspan
    ths.forEach(th => { const n = low(th.textContent); for (let i = 0; i < (th.colSpan || 1); i++) names.push(i === 0 ? n : ''); });
    const has = n => names.includes(n);
    if (!(has('id') && has('empresa') && has('proveedor') && has('total'))) return null;
    return { ths, names };
  }
  function cleanConcept(s) {
    return norm(s).replace(/\s*\(?\s*REQ\s*:.*$/i, '').replace(/\.{3}$|…$/, '').trim();
  }
  function readRow(tr, names) {
    const td = [...tr.querySelectorAll('td')].filter(x => !x.dataset.fd && !x.dataset.fdPago && !x.dataset.fdGuia);
    const shift = Math.max(0, td.length - names.length);
    const iT = names.indexOf('total');
    const idx = n => { const i = names.indexOf(n); return i < 0 ? -1 : (i >= iT ? i + shift : i); };
    const txt = n => { const i = idx(n); return i >= 0 && td[i] ? norm(td[i].textContent) : ''; };
    const obsCell = td[idx('observacion')];
    const obsFull = obsCell ? norm(obsCell.getAttribute('title') || obsCell.getAttribute('data-original-title') || obsCell.textContent) : '';
    let moneda = 'S/';
    td.forEach(c => { const t = norm(c.textContent); if (/^(S\/|US\$)$/.test(t)) moneda = t; });
    return {
      id: txt('id'), empresa: txt('empresa'), proveedor: txt('proveedor'),
      total: txt('total'), moneda, concepto: cleanConcept(obsFull)
    };
  }


  // ---------- Lectura automática de CC / Sub CC / ítems desde la OC ----------
  const cache = new Map();
  let fillToken = 0;
  let lastDiag = [];

  function dates() {
    const inp = [...document.querySelectorAll('input[type=date]')];
    const f = v => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v.replace(/-/g, '') : '');
    const pad = n => String(n).padStart(2, '0');
    const ymd = dt => `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}`;
    let d = f(inp[0] && inp[0].value), h = f(inp[1] && inp[1].value);
    if (!h) h = ymd(new Date());
    if (!d) { const x = new Date(); x.setDate(x.getDate() - 21); d = ymd(x); }
    return { d, h };
  }
  const editUrl = oc => { const { d, h } = dates();
    return `${location.origin}/OrdenCompra/Edit/?id=${oc}&id2=0&tab=2&Page=1&idpv=0&blank=0&ref=&UrlBase=OrdenCompra&filtro_estado=0&filtro_area=&referencia2=&Referer=&Desde=${d}&Hasta=${h}`; };
  const itemUrl = (oc, id) => { const { d, h } = dates();
    return `${location.origin}/OrdenCompra/Edititem/?id=${oc}&id2=${id}&tab=undefined&Page=1&idpv=0&blank=0&ref=&UrlBase=OrdenCompra%2FEdit&filtro_estado=0&filtro_area=&referencia2=&Referer=&Desde=${d}&Hasta=${h}`; };

  let obsToken = 0;
  async function loadObs(oc) {
    const token = ++obsToken;
    setSt('Leyendo observaciones de Datos generales…');
    try {
      const html = await getHtml(editUrl(oc));
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const ta = doc.querySelector('#ordencompra_observaciones');
      const obs = norm(ta ? (ta.value || ta.textContent) : '');
      if (token !== obsToken || mode !== 'reem') return;
      if (obs && !dirty.envio) $('envio').value = obs;
      if (obs && !dirty.epps) $('epps').value = obs;
      build();
      if (obs) setSt('Observaciones leídas de Datos generales.', 'ok');
      else setSt($('envio').value.trim() ? 'No pude leer Datos generales; quedó la observación de la lista.' : 'La OC no tiene observaciones en Datos generales.', 'warn');
    } catch (e) {
      if (token !== obsToken) return;
      setSt('No se pudieron leer las observaciones (' + e.message + ').', 'warn');
    }
  }

  async function getHtml(url) {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.text();
  }
  // Abre la URL en un iframe oculto (mismo origen) para que corra el JavaScript de la página
  function viaFrame(url, extract, ok) {
    return new Promise(resolve => {
      const f = document.createElement('iframe');
      f.style.cssText = 'position:fixed;left:-10000px;top:0;width:1280px;height:900px;border:0;opacity:0;pointer-events:none';
      let done = false, last = { ids: [], diag: 'iframe sin acceso' };
      const t0 = Date.now();
      const finish = () => { if (done) return; done = true; clearInterval(iv); f.remove(); resolve(last); };
      const iv = setInterval(() => {
        try {
          const doc = f.contentDocument;
          if (doc && doc.body && doc.readyState !== 'loading' && doc.location.href !== 'about:blank') {
            last = extract(doc);
            if (ok(last)) return finish();
          }
        } catch (e) { last = { ids: [], diag: 'iframe error: ' + e.message }; }
        if (Date.now() - t0 > 12000) finish();
      }, 400);
      f.src = url;
      document.body.appendChild(f);
    });
  }
  async function readPage(url, extract, ok, log, step) {
    try {
      const html = await getHtml(url);
      const r = extract(new DOMParser().parseFromString(html, 'text/html'));
      log.push({ step, how: 'fetch', ok: ok(r), diag: r.diag });
      if (ok(r)) return r;
    } catch (e) { log.push({ step, how: 'fetch', error: e.message }); }
    const r = await viaFrame(url, extract, ok);
    log.push({ step, how: 'iframe', ok: ok(r), diag: r.diag });
    return r;
  }

  // IDs de ítems en la página Edit
  function extractIds(doc, oc) {
    const html = doc.documentElement.outerHTML;
    const set = new Set();
    for (const m of html.matchAll(/Edititem[^"'<>]*?id2=(\d+)/gi)) set.add(m[1]);
    // La fila del detalle no tiene enlace: onclick="SelRow('/OrdenCompra/Edititem/', 2172, 69656)"
    for (const m of html.matchAll(/Edititem\/['"]\s*,\s*\d+\s*,\s*(\d+)/gi)) set.add(m[1]);
    if (!set.size) for (const m of html.matchAll(/(?:edit\w*item|item\w*)\(\s*['"]?(\d{4,})/gi)) set.add(m[1]);
    if (!set.size) for (const m of html.matchAll(/data-(?:id|item)[\w-]*=["'](\d{4,})["']/gi)) set.add(m[1]);
    set.delete('0'); set.delete(String(oc));
    const sample = [...doc.querySelectorAll('a,tr,td,button,[onclick]')]
      .filter(e => /\d{5}/.test(e.outerHTML.slice(0, 400))).slice(0, 12).map(e => e.outerHTML.slice(0, 300));
    return { ids: [...set], diag: { title: doc.title, text: norm(doc.body ? doc.body.textContent : '').slice(0, 200), sample } };
  }

  // Lectura de campos en la página Edititem
  const selText = e => { const o = e.options[e.selectedIndex]; const t = o ? norm(o.textContent) : ''; return /^(-|seleccion)/i.test(t) ? '' : t; };
  const ctrlVal = e => e.tagName === 'SELECT' ? selText(e) : norm(e.value || (e.tagName === 'TEXTAREA' ? e.textContent : ''));
  const isText = e => e.tagName !== 'INPUT' || !['radio', 'checkbox', 'hidden', 'button', 'submit'].includes((e.type || 'text').toLowerCase());
  function ctrlAfter(doc, label) {
    const all = [...doc.body.querySelectorAll('*')];
    const i = all.findIndex(el => !['SCRIPT', 'STYLE', 'OPTION', 'SELECT', 'TEXTAREA'].includes(el.tagName) &&
      low(el.textContent).replace(/\*/g, '').trim() === label);
    if (i < 0) return '';
    for (let j = i + 1; j < all.length; j++) {
      const e = all[j];
      if (['SELECT', 'TEXTAREA', 'INPUT'].includes(e.tagName) && isText(e)) return ctrlVal(e);
    }
    return '';
  }
  function ctrlByName(doc, test) {
    for (const e of doc.querySelectorAll('select,input,textarea')) {
      if (!isText(e)) continue;
      if (test(low((e.id || '') + ' ' + (e.name || '')))) { const v = ctrlVal(e); if (v) return v; }
    }
    return '';
  }
  const fmtQty = q => { const n = parseFloat(String(q).replace(/,/g, '')); return isNaN(n) ? q : n.toLocaleString('en-US', { maximumFractionDigits: 4 }); };
  function selectedOf(doc, sel) {
    const e = doc.querySelector(sel);
    return e && e.tagName === 'SELECT' ? selText(e) : '';
  }
  function parseItem(doc) {
    const text = norm(doc.body ? doc.body.textContent : '');
    const prod = doc.querySelector('#Item_Producto');
    let desc = prod ? norm(prod.value || prod.textContent) : '';
    if (!desc) desc = (/Item\s*\d+\s*\|\s*(.+?)\s+Volver al detalle/i.exec(text) || [])[1] || '';
    if (!desc) desc = (/C[oó]digo:\s*\S+\s+\S+\s*-\s*(.+?)\s+Unidad de medida/i.exec(text) || [])[1] || '';
    // Pantalla OrdenCompra/Edititem: #Item_Id_centro_costo y #Item_Id_sub_centrocosto
    const cc = selectedOf(doc, '#Item_Id_centro_costo') || ctrlAfter(doc, 'centro de costo') || ctrlByName(doc, k => /centro.?(de.?)?costo|(^|[^a-z])cc([^a-z]|$)/.test(k) && !/sub|lista/.test(k));
    const sub = selectedOf(doc, '#Item_Id_sub_centrocosto') || ctrlAfter(doc, 'sub centro de costo') || ctrlByName(doc, k => /sub.?(centro|cc|costo)|subcc/.test(k));
    const controls = [...doc.querySelectorAll('select,input,textarea')].slice(0, 60).map(e =>
      `${e.tagName} id=${e.id} name=${e.name} type=${e.type || ''} value="${(e.value || '').slice(0, 50)}"` +
      (e.tagName === 'SELECT' ? ` sel="${selText(e)}"` : ''));
    return {
      desc: norm(desc), unit: ctrlAfter(doc, 'unidad de medida'), qty: ctrlAfter(doc, 'cantidad'), cc, sub,
      diag: { title: doc.title, text: text.slice(0, 200), controls }
    };
  }

  async function fetchOC(oc) {
    const log = []; lastDiag = log;
    const er = await readPage(editUrl(oc), d => extractIds(d, oc), r => r.ids.length > 0, log, 'Edit OC ' + oc);
    const ids = er.ids.slice(0, 10);
    if (!ids.length) throw new Error('no encontré los ítems de la OC');
    const items = [];
    for (let i = 0; i < ids.length; i += 3) {
      const part = await Promise.all(ids.slice(i, i + 3).map(id =>
        readPage(itemUrl(oc, id), parseItem, r => r.cc && r.sub, log, 'Edititem ' + id)));
      items.push(...part);
    }
    const uniq = a => [...new Set(a.filter(Boolean))];
    return {
      n: items.length,
      cc: uniq(items.map(i => i.cc)),
      sub: uniq(items.map(i => i.sub)),
      conc: items.filter(i => i.desc).map(i =>
        `${fmtQty(i.qty)} ${i.unit && !/^unidad(es)?$/i.test(i.unit) ? i.unit + ' ' : ''}${i.desc}`.trim()).join('; ')
    };
  }
  async function autoFill(oc) {
    const token = ++fillToken;
    setSt('Leyendo CC / Sub CC e ítems desde la OC… (puede tardar unos segundos)');
    try {
      const r = cache.get(oc) || await fetchOC(oc);
      if (r.cc.length) cache.set(oc, r);
      if (token !== fillToken) return;
      if (r.cc.length && !dirty.cc) $('cc').value = r.cc.join(' / ');
      if (r.sub.length && !dirty.sub) $('sub').value = r.sub.join(', ');
      if (r.conc && !dirty.conc && !$('conc').value.trim()) $('conc').value = r.conc;
      build();
      if (r.cc.length && r.sub.length) setSt(`✔ CC y Sub CC leídos de ${r.n} ítem(s) de la OC.`, 'ok');
      else setSt('Leí los ítems pero no pude obtener CC/Sub CC. Completa a mano o pulsa 🛠 Diagnóstico.', 'warn');
    } catch (e) {
      if (token !== fillToken) return;
      setSt('No se pudo leer automáticamente (' + e.message + '). Completa a mano o pulsa 🛠 Diagnóstico.', 'warn');
    }
  }

  // ---------- Inyección de botones ----------
  function inject() {
    document.querySelectorAll('table').forEach(t => {
      const h = headerInfo(t); if (!h) return;
      const headRow = h.ths[0].parentElement;
      if (!headRow.querySelector('th[data-fd-pago]')) {
        const th = document.createElement('th');
        th.dataset.fd = '1';
        th.dataset.fdPago = '1';
        th.textContent = 'Pago';
        headRow.appendChild(th);
      }
      t.querySelectorAll('tr').forEach(tr => {
        if (tr.querySelector('th') || tr.querySelector('td[data-fd-pago]') || !tr.querySelector('td')) return;
        const td = document.createElement('td');
        td.dataset.fd = '1';
        td.dataset.fdPago = '1';
        const b = document.createElement('button');
        b.textContent = '💵 Solicitud'; b.title = 'Generar solicitud de pago';
        b.style.cssText = 'border:0;border-radius:4px;background:#198754;color:#fff;padding:2px 8px;font-size:11px;cursor:pointer;white-space:nowrap';
        b.onclick = e => { e.preventDefault(); e.stopPropagation(); openModal(readRow(tr, h.names)); };
        const r = document.createElement('button');
        r.textContent = 'Reembolso'; r.title = 'Generar solicitud de reembolso';
        r.style.cssText = 'border:0;border-radius:4px;background:#0d6efd;color:#fff;padding:2px 8px;font-size:11px;cursor:pointer;white-space:nowrap;margin-left:4px';
        r.onclick = e => { e.preventDefault(); e.stopPropagation(); openReembolso(readRow(tr, h.names)); };
        td.appendChild(b); td.appendChild(r); tr.appendChild(td);
      });
    });
  }
  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(inject, 250); })
    .observe(document.body, { childList: true, subtree: true });
  inject();
})();
