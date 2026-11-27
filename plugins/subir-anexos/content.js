(() => {
  if (window.__fdAnexos) return;
  window.__fdAnexos = true;

  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const LS = 'fdAnexos.v1';
  const mem = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch { return {}; } };
  const saveMem = o => { try { localStorage.setItem(LS, JSON.stringify(o)); } catch {} };

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483643;display:none;';
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    *{box-sizing:border-box;font-family:Segoe UI,Roboto,Arial,sans-serif}
    .bg{position:absolute;inset:0;background:#0006;display:flex;align-items:center;justify-content:center}
    .box{background:#fff;width:820px;max-width:96vw;max-height:92vh;overflow:auto;border-radius:8px;padding:14px;font-size:12.5px;color:#222}
    h3{margin:0 0 6px;font-size:15px}
    .hint{margin:0 0 8px;color:#666;font-size:11.5px}
    .top{display:flex;gap:8px;align-items:end;flex-wrap:wrap;margin-bottom:8px}
    label{font-size:11px;color:#555;display:block;margin-bottom:2px}
    select,input[type=text]{padding:5px;border:1px solid #bbb;border-radius:4px;font-size:12.5px}
    .pick{border:1px dashed #8aa;border-radius:6px;padding:8px;background:#f7fafc}
    table{width:100%;border-collapse:collapse;margin-top:8px}
    th,td{border-bottom:1px solid #eee;padding:4px;text-align:left;vertical-align:middle}
    th{font-size:11px;color:#555}
    .name{max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .st{font-size:11px}
    .st.ok{color:#0f7b3a}.st.bad{color:#a30d0d}.st.run{color:#0d6efd}
    .btns{display:flex;gap:8px;justify-content:flex-end;margin-top:8px;align-items:center}
    button{border:0;border-radius:4px;padding:8px 14px;cursor:pointer;color:#fff;background:#0d6efd;font-size:13px}
    button.x{background:#6c757d} button.g{background:#198754} button:disabled{opacity:.55;cursor:default}
    button.link{background:transparent;color:#a30d0d;padding:2px 6px}
    .msg{margin-right:auto;font-weight:600}
    .bar{margin-top:8px;padding:5px 8px;border-radius:4px;background:#e7f1ff}
    .bar.ok{background:#d1e7dd}.bar.warn{background:#fff3cd}.bar.bad{background:#f8d7da}
  </style>
  <div class="bg" id="bg"><div class="box">
    <h3>Subir varios anexos</h3>
    <p class="hint" id="hint">Cada archivo lleva su etiqueta. No se envía nada hasta que pulses Subir.</p>
    <div class="top">
      <div><label>Etiqueta para todos</label><select id="tipoTodos"></select></div>
      <div class="pick"><label>Archivos</label><input id="files" type="file" multiple disabled></div>
    </div>
    <table><thead><tr><th>Archivo</th><th>Etiqueta</th><th>Comentario</th><th></th><th></th></tr></thead>
    <tbody id="rows"></tbody></table>
    <div class="bar" id="bar">Elige los archivos.</div>
    <div class="btns"><span class="msg" id="msg"></span>
      <button class="x" id="close">Cerrar</button>
      <button class="g" id="go">Subir</button></div>
  </div></div>`;
  const $ = id => root.getElementById(id);

  let recipe = null;
  let items = [];
  let seq = 0;
  let busy = false;
  let lastUrl = '';

  function uploadAction() {
    const form = [...document.forms].find(f => /\/Srvcs\/UploadAnexo\//i.test(f.getAttribute('action') || ''));
    if (form) return form.getAttribute('action');
    if (/\/Srvcs\/UploadAnexo\//i.test(location.pathname)) return location.pathname;
    return '';
  }
  function setBar(text, kind) {
    $('bar').textContent = text;
    $('bar').className = 'bar' + (kind ? ' ' + kind : '');
  }
  function extOk(file) {
    const parts = (recipe.accept || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return true;
    const name = file.name.toLowerCase();
    const ext = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
    return parts.some(p => p.includes('/') ? file.type === p : ext === (p.startsWith('.') ? p : '.' + p));
  }
  function problem(file) {
    const max = recipe.maxMb * 1024 * 1024;
    if (file.size > max) return `pasa de ${recipe.maxMb} MB`;
    if (!extOk(file)) return 'extensión no aceptada';
    return '';
  }
  function sizeOf(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function tipoOptions(selected) {
    return recipe.tipos.map(t => `<option value="${esc(t.v)}"${t.v === selected ? ' selected' : ''}>${esc(t.t)}</option>`).join('');
  }
  function paint() {
    const pending = items.filter(i => i.status !== 'ok' && !i.problem).length;
    $('go').textContent = pending ? `Subir ${pending}` : 'Subir';
    $('go').disabled = busy || !pending;
    $('files').disabled = busy;
    $('rows').innerHTML = items.map(i => `
      <tr data-id="${i.id}">
        <td class="name" title="${esc(i.file.name)}">${esc(i.file.name)}<div class="st">${sizeOf(i.file.size)}</div></td>
        <td><select data-k="tipo" ${i.problem || busy ? 'disabled' : ''}>${tipoOptions(i.tipo)}</select></td>
        <td><input data-k="comentarios" type="text" value="${esc(i.comentarios)}" placeholder="opcional" ${busy ? 'disabled' : ''}></td>
        <td class="st ${i.status === 'ok' ? 'ok' : i.status === 'subiendo' ? 'run' : (i.problem || i.status === 'error' ? 'bad' : '')}">${esc(i.detail)}</td>
        <td>${busy ? '' : `<button class="link" data-k="del" type="button">Quitar</button>`}</td>
      </tr>`).join('');
  }
  function defaultTipo() {
    const saved = mem().tipo;
    if (recipe.tipos.some(t => t.v === saved)) return saved;
    return recipe.tipos[0] ? recipe.tipos[0].v : '';
  }
  function addFiles(list) {
    for (const file of list) {
      const why = problem(file);
      items.push({
        id: ++seq,
        file,
        tipo: defaultTipo(),
        comentarios: '',
        status: why ? 'bloqueado' : 'pendiente',
        problem: why,
        detail: why || 'pendiente'
      });
    }
    paint();
    const blocked = items.filter(i => i.problem).length;
    setBar(blocked ? `${items.length} archivo(s). ${blocked} no se pueden subir.` : `${items.length} archivo(s) listos para etiquetar.`, blocked ? 'warn' : '');
  }

  $('rows').addEventListener('change', e => {
    const tr = e.target.closest('tr');
    if (!tr) return;
    const item = items.find(i => String(i.id) === tr.dataset.id);
    if (!item) return;
    if (e.target.dataset.k === 'tipo') item.tipo = e.target.value;
    if (e.target.dataset.k === 'comentarios') item.comentarios = e.target.value;
  });
  $('rows').addEventListener('input', e => {
    const tr = e.target.closest('tr');
    if (!tr || e.target.dataset.k !== 'comentarios') return;
    const item = items.find(i => String(i.id) === tr.dataset.id);
    if (item) item.comentarios = e.target.value;
  });
  $('rows').addEventListener('click', e => {
    if (e.target.dataset.k !== 'del' || busy) return;
    const tr = e.target.closest('tr');
    items = items.filter(i => String(i.id) !== tr.dataset.id);
    paint();
  });
  $('tipoTodos').addEventListener('change', () => {
    const v = $('tipoTodos').value;
    items.forEach(i => { i.tipo = v; });
    saveMem({ tipo: v });
    paint();
  });
  $('files').addEventListener('change', () => {
    addFiles([...$('files').files]);
    $('files').value = '';
  });

  function fieldsOf(form) {
    return [...form.elements].filter(e => e.name && e.type !== 'file' && e.type !== 'button' && e.type !== 'submit').map(e => ({
      name: e.name,
      tag: e.tagName,
      value: e.value
    }));
  }
  async function loadRecipe() {
    const action = uploadAction();
    if (!action) throw new Error('esta pantalla no tiene subida de anexos');
    const res = await fetch(action, { credentials: 'include' });
    const html = await res.text();
    if (/\/Account\/Login/i.test(res.url) || /name="Password"|Ingresar con google/.test(html.slice(0, 4000))) {
      throw new Error('la sesión no está activa');
    }
    const doc = new DOMParser().parseFromString(html, 'text/html');
    // Pantalla /Srvcs/UploadAnexo: el formulario real es POST /Srvcs/ConfirmUpload.
    const form = [...doc.forms].find(f => (f.getAttribute('action') || '') === '/Srvcs/ConfirmUpload');
    if (!form) throw new Error('no encontré el formulario de subida');
    const select = form.querySelector('select[name="Id_tipo"]');
    const tipos = [...select.options].filter(o => o.value).map(o => ({ v: o.value, t: norm(o.textContent) }));
    if (!tipos.length) throw new Error('el ERP no ofreció tipos de archivo');
    const file = form.querySelector('input[type=file][name="File"]');
    return {
      tipos,
      accept: file ? (file.getAttribute('accept') || '') : '',
      maxMb: Number(form.querySelector('#PesoMaximoUpload')?.value || 10) || 10,
      fields: fieldsOf(form)
    };
  }
  function toFormData(item) {
    const fd = new FormData();
    for (const f of recipe.fields) {
      if (f.name === 'Id_tipo' && f.tag === 'SELECT') fd.append('Id_tipo', item.tipo);
      else if (f.name === 'Comentarios' && f.tag === 'TEXTAREA') fd.append('Comentarios', item.comentarios);
      else fd.append(f.name, f.value);
    }
    fd.append('File', item.file, item.file.name);
    return fd;
  }
  function judge(res, html) {
    if (/\/Account\/Login/i.test(res.url)) return 'la sesión no está activa';
    if (res.status >= 400) return 'el ERP rechazó el envío (HTTP ' + res.status + ')';
    if (!/action="\/Srvcs\/ConfirmUpload"/i.test(html)) return '';
    const err = html.match(/field-validation-error[^>]*>([^<]+)/i);
    if (err && err[1].trim()) return norm(err[1]);
    const msg = html.match(/id="msg"[^>]*>([^<]+)/i);
    if (msg && msg[1].trim()) return norm(msg[1]);
    return 'el ERP no confirmó la subida';
  }
  async function postOne(item) {
    let res = await fetch('/Srvcs/ConfirmUpload', { method: 'POST', body: toFormData(item), credentials: 'include' });
    let html = await res.text();
    if (res.status === 400) {
      recipe = await loadRecipe();
      res = await fetch('/Srvcs/ConfirmUpload', { method: 'POST', body: toFormData(item), credentials: 'include' });
      html = await res.text();
    }
    const err = judge(res, html);
    if (!err) lastUrl = res.url;
    return err;
  }
  async function run() {
    if (busy) return;
    const queue = items.filter(i => i.status !== 'ok' && !i.problem);
    if (!queue.length) return;
    if (queue.some(i => !i.tipo)) { setBar('Falta la etiqueta de algún archivo.', 'warn'); return; }
    busy = true;
    saveMem({ tipo: $('tipoTodos').value });
    paint();
    let done = 0;
    for (const item of queue) {
      done++;
      item.status = 'subiendo';
      item.detail = `enviando ${done} de ${queue.length}`;
      paint();
      setBar(`Enviando ${done} de ${queue.length}: ${item.file.name}`);
      try {
        const err = await postOne(item);
        item.status = err ? 'error' : 'ok';
        item.detail = err || 'subido';
      } catch (e) {
        item.status = 'error';
        item.detail = e.message;
      }
    }
    busy = false;
    paint();
    const ok = items.filter(i => i.status === 'ok').length;
    const bad = items.filter(i => i.status === 'error').length;
    if (bad) setBar(`Subidos ${ok}. ${bad} con error: puedes corregir y volver a pulsar Subir.`, 'warn');
    else {
      setBar(`Listos ${ok} archivo(s). Actualizando la lista…`, 'ok');
      setTimeout(() => {
        if (lastUrl && /\/Srvcs\/UploadAnexo\//i.test(location.pathname)) location.href = lastUrl;
        else location.reload();
      }, 600);
    }
  }

  $('go').onclick = run;
  $('close').onclick = () => { if (!busy) host.style.display = 'none'; };
  $('bg').addEventListener('mousedown', e => { if (e.target === $('bg') && !busy) host.style.display = 'none'; });

  async function open() {
    host.style.display = 'block';
    if (recipe) return;
    setBar('Leyendo las etiquetas del ERP…');
    $('go').disabled = true;
    try {
      recipe = await loadRecipe();
      $('files').accept = recipe.accept;
      $('files').disabled = false;
      $('hint').textContent = `Máximo ${recipe.maxMb} MB por archivo. Cada uno lleva su etiqueta. No se envía nada hasta que pulses Subir.`;
      $('tipoTodos').innerHTML = tipoOptions(defaultTipo());
      setBar('Elige los archivos.');
    } catch (e) {
      setBar(e.message, 'bad');
    }
  }

  // Pedido, pestaña Anexos: form GET /Srvcs/UploadAnexo/{tipo}/{id}/…
  function place() {
    if (!document.body || document.querySelector('[data-fd-anexo-btn]')) return;
    const linkForm = [...document.forms].find(f => /\/Srvcs\/UploadAnexo\//i.test(f.getAttribute('action') || ''));
    const uploadForm = document.querySelector('form[action="/Srvcs/ConfirmUpload"]');
    if (!linkForm && !uploadForm) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.fdAnexoBtn = '1';
    btn.className = 'btn btn-primary';
    btn.style.marginLeft = '8px';
    btn.textContent = 'Subir varios';
    btn.title = 'Elegir varios archivos y etiquetar cada uno';
    btn.onclick = e => { e.preventDefault(); e.stopPropagation(); open(); };
    if (linkForm) linkForm.insertAdjacentElement('afterend', btn);
    else (uploadForm.querySelector('#btn_submit') || uploadForm).insertAdjacentElement('afterend', btn);
  }
  let timer;
  new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(place, 250); })
    .observe(document.body, { childList: true, subtree: true });
  place();
})();
