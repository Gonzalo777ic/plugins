(() => {
  if (window.__fdGuia) return;
  window.__fdGuia = true;

  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const low = s => norm(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const EMP_DEFAULT = {
    GEXIM: 'GEXIM S.A.C.',
    FCM: 'FIBRAS CORTADAS Y MONOFILAMENTOS S.A.C.'
  };

  function saludoDe(date) {
    const h = date.getHours();
    if (h >= 5 && h < 12) return 'Buenos días';
    if (h >= 12 && h < 19) return 'Buenas tardes';
    return 'Buenas noches';
  }

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483644;display:none;';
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
    textarea{width:100%;height:180px;font-family:Consolas,monospace;margin-top:8px}
    .btns{display:flex;gap:8px;justify-content:flex-end;margin-top:8px;align-items:center}
    button{border:0;border-radius:4px;padding:8px 14px;cursor:pointer;color:#fff;background:#198754;font-size:13px}
    button.x{background:#6c757d}
    .msg{margin-right:auto;color:#198754;font-weight:600}
    .st{margin:8px 0 0;padding:5px 8px;border-radius:4px;background:#e7f1ff;font-size:12px}
    .st.ok{background:#d1e7dd}.st.warn{background:#fff3cd}
  </style>
  <div class="bg" id="bg"><div class="box">
    <h3>Envío de factura y guía</h3>
    <p class="hint">Para reenviar al correo de compras. El saludo sigue la hora y la compra sale de las Observaciones de Datos generales.</p>
    <div class="g">
      <div class="f"><label>Saludo</label>
        <select id="saludo">
          <option>Buenos días</option>
          <option>Buenas tardes</option>
          <option>Buenas noches</option>
        </select>
      </div>
      <div class="f"><label>Nro OC</label><input id="oc"></div>
      <div class="f w"><label>Compra (observaciones)</label><input id="obs"></div>
      <div class="f w"><label>Razón social</label><input id="prov"></div>
      <div class="f w"><label>Empresa</label><input id="emp"></div>
    </div>
    <div class="st" id="st"></div>
    <textarea id="out"></textarea>
    <div class="btns"><span class="msg" id="msg"></span>
      <button class="x" id="close">Cerrar</button>
      <button id="copy">Copiar mensaje</button></div>
  </div></div>`;
  const $ = id => root.getElementById(id);

  function build() {
    const v = id => $(id).value.trim();
    const oc = v('oc');
    const obs = v('obs');
    $('out').value =
`${v('saludo')}, se adjunta factura y guía de remisión correspondiente a la compra de ${obs} de la OC número ${oc}.
Razón social: ${v('prov')}
Nro OC: ${oc}
Empresa: ${v('emp')}`;
  }
  ['saludo', 'oc', 'obs', 'prov', 'emp'].forEach(id => {
    $(id).addEventListener('input', build);
    $(id).addEventListener('change', build);
  });
  let obsDirty = false;
  $('obs').addEventListener('input', () => { obsDirty = true; });
  const setSt = (m, c) => { $('st').textContent = m; $('st').className = 'st ' + (c || ''); };
  $('close').onclick = () => { host.style.display = 'none'; };
  $('bg').addEventListener('mousedown', e => { if (e.target === $('bg')) host.style.display = 'none'; });
  $('copy').onclick = async () => {
    const txt = $('out').value;
    try { await navigator.clipboard.writeText(txt); }
    catch { $('out').select(); document.execCommand('copy'); }
    $('msg').textContent = '¡Copiado!';
    setTimeout(() => { $('msg').textContent = ''; }, 2500);
  };

  // Consulta de órdenes de compra (/OrdenCompra/Index): columnas ID, Empresa, Proveedor, Observacion.
  function headerInfo(t) {
    const ths = [...t.querySelectorAll('th')];
    const names = [];
    ths.forEach(th => {
      const n = low(th.textContent);
      for (let i = 0; i < (th.colSpan || 1); i++) names.push(i === 0 ? n : '');
    });
    const has = n => names.includes(n);
    if (!(has('id') && has('empresa') && has('proveedor') && has('total') && has('observacion'))) return null;
    return { ths, names };
  }
  function readRow(tr, names) {
    const td = [...tr.querySelectorAll('td')].filter(x => !x.dataset.fd && !x.dataset.fdPago && !x.dataset.fdGuia);
    const shift = Math.max(0, td.length - names.length);
    const iT = names.indexOf('total');
    const idx = n => { const i = names.indexOf(n); return i < 0 ? -1 : (i >= iT ? i + shift : i); };
    const txt = n => { const i = idx(n); return i >= 0 && td[i] ? norm(td[i].textContent) : ''; };
    const cell = td[idx('observacion')];
    const obs = cell ? norm(cell.getAttribute('title') || cell.textContent) : '';
    return {
      id: txt('id'),
      empresa: txt('empresa'),
      proveedor: txt('proveedor'),
      obs: obs.replace(/\.{3}$|…$/, '').trim()
    };
  }
  function empresaFull(abbr) {
    return EMP_DEFAULT[(abbr || '').toUpperCase()] || abbr || '';
  }

  let obsToken = 0;
  function editUrl(oc) {
    return `${location.origin}/OrdenCompra/Edit/?id=${encodeURIComponent(oc)}&id2=0&tab=1&Page=1&idpv=0&blank=0&ref=&UrlBase=OrdenCompra`;
  }
  async function loadObs(oc) {
    const token = ++obsToken;
    setSt('Leyendo observaciones de Datos generales…');
    try {
      const res = await fetch(editUrl(oc), { credentials: 'include' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const html = await res.text();
      if (/\/Account\/Login/i.test(res.url) || /name="Password"|Ingresar con google/.test(html.slice(0, 4000))) {
        throw new Error('la sesión no está activa');
      }
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const ta = doc.querySelector('#ordencompra_observaciones');
      const obs = norm(ta ? (ta.value || ta.textContent) : '');
      if (token !== obsToken) return;
      if (obs && !obsDirty) $('obs').value = obs;
      build();
      if (obs) setSt('Observaciones leídas de Datos generales.', 'ok');
      else setSt($('obs').value.trim() ? 'No pude leer Datos generales; quedó la observación de la lista.' : 'La OC no tiene observaciones en Datos generales.', 'warn');
    } catch (e) {
      if (token !== obsToken) return;
      setSt('No se pudieron leer las observaciones (' + e.message + '). Quedó el texto de la lista.', 'warn');
    }
  }

  function open(d) {
    obsDirty = false;
    $('saludo').value = saludoDe(new Date());
    $('oc').value = d.id || '';
    $('obs').value = d.obs || '';
    $('prov').value = d.proveedor || '';
    $('emp').value = empresaFull(d.empresa);
    $('msg').textContent = '';
    build();
    host.style.display = 'block';
    if (d.id) loadObs(d.id);
  }

  function inject() {
    document.querySelectorAll('table').forEach(t => {
      const h = headerInfo(t);
      if (!h) return;
      const headRow = h.ths[0].parentElement;
      if (!headRow.querySelector('th[data-fd-guia]')) {
        const th = document.createElement('th');
        th.dataset.fdGuia = '1';
        th.textContent = 'Mensaje';
        headRow.appendChild(th);
      }
      t.querySelectorAll('tr').forEach(tr => {
        if (tr.querySelector('th') || tr.querySelector('td[data-fd-guia]') || !tr.querySelector('td')) return;
        const td = document.createElement('td');
        td.dataset.fdGuia = '1';
        // data-fd: celda ajena a la tabla del ERP. data-fd-guia: esta fila ya tiene el botón.
        td.dataset.fd = '1';
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = 'Guía';
        b.title = 'Mensaje para reenviar factura y guía de remisión';
        b.style.cssText = 'border:0;border-radius:4px;background:#6f42c1;color:#fff;padding:2px 8px;font-size:11px;cursor:pointer;white-space:nowrap';
        b.onclick = e => { e.preventDefault(); e.stopPropagation(); open(readRow(tr, h.names)); };
        td.appendChild(b);
        tr.appendChild(td);
      });
    });
  }

  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(inject, 250); })
    .observe(document.body, { childList: true, subtree: true });
  inject();
})();
