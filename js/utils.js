/* ==========================================================================
   AutoGarage Pro — Utilitaires (formatage, sécurité, UI de base)
   ========================================================================== */
(function () {
  const U = {};

  /* ---------- DOM ---------- */
  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  U.byId = (id) => document.getElementById(id);

  /** Échappe le HTML : à utiliser pour TOUTE donnée saisie par un utilisateur. */
  U.esc = function (v) {
    if (v === null || v === undefined) return '';
    return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  };

  U.uid = function () {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  };
  U.token = function (len) {
    const a = new Uint8Array(len || 24);
    (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => (a[i] = Math.random() * 256));
    return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  };

  /* ---------- Dates (toujours en heure locale, jamais en UTC) ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  U.isoDate = (d) => { d = d || new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  U.today = () => U.isoDate(new Date());
  U.nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  U.nowISO = () => new Date().toISOString();
  /** Convertit 'YYYY-MM-DD' ou un horodatage ISO en Date locale fiable. */
  U.toDate = function (v) {
    if (!v) return null;
    if (v instanceof Date) return v;
    const s = String(v);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); }
    const d = new Date(s.replace(' ', 'T'));
    return isNaN(d) ? null : d;
  };
  U.dateFormat = 'DD/MM/YYYY';
  U.fmtDate = function (v) {
    const d = U.toDate(v);
    if (!d) return '—';
    const dd = pad(d.getDate()), mm = pad(d.getMonth() + 1), yy = d.getFullYear();
    if (U.dateFormat === 'YYYY-MM-DD') return `${yy}-${mm}-${dd}`;
    if (U.dateFormat === 'MM/DD/YYYY') return `${mm}/${dd}/${yy}`;
    return `${dd}/${mm}/${yy}`;
  };
  U.fmtDateTime = function (v) {
    const d = U.toDate(v);
    if (!d) return '—';
    return `${U.fmtDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  U.fmtLongDate = (v) => { const d = U.toDate(v); return d ? d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '—'; };
  U.relTime = function (v) {
    const d = U.toDate(v); if (!d) return '';
    const s = (Date.now() - d.getTime()) / 1000;
    if (s < 60) return "à l'instant";
    if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
    if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
    if (s < 86400 * 7) return `il y a ${Math.floor(s / 86400)} j`;
    return U.fmtDate(d);
  };
  U.daysBetween = (a, b) => { const x = U.toDate(a), y = U.toDate(b); if (!x || !y) return null; return Math.round((y - x) / 86400000); };
  U.monthKey = (v) => { const d = U.toDate(v); return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}` : ''; };
  U.monthLabel = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '') + ' ' + String(y).slice(2); };

  /* ---------- Nombres / argent ---------- */
  U.currency = 'FCFA';
  U.num = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };
  U.fmtNum = (v) => U.num(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  U.fmtMoney = function (v, opts) {
    if ((v === null || v === undefined || v === '') && !(opts && opts.zero)) return '—';
    const cur = U.currency;
    const n = U.num(v).toLocaleString('fr-FR', { maximumFractionDigits: cur === 'FCFA' || cur === 'XOF' || cur === 'XAF' ? 0 : 2 });
    if (cur === 'EUR') return `${n} €`;
    if (cur === 'USD') return `$${n}`;
    return `${n} ${cur}`;
  };
  U.parseNum = (v) => { if (v === '' || v === null || v === undefined) return null; const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : null; };

  /* ---------- Texte ---------- */
  U.initials = (name) => String(name || '?').trim().split(/\s+/).map((p) => p[0] || '').join('').slice(0, 2).toUpperCase() || '?';
  const AV = ['#0E9F6E', '#0284C7', '#7C3AED', '#D97706', '#E11D48', '#0891B2', '#4F46E5', '#059669'];
  U.avatarColor = (s) => { let h = 0; String(s || '').split('').forEach((c) => (h = (h * 31 + c.charCodeAt(0)) >>> 0)); return AV[h % AV.length]; };
  U.normalize = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  U.matches = (q, ...fields) => { const n = U.normalize(q).trim(); if (!n) return true; return fields.some((f) => U.normalize(f).includes(n)); };
  U.debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms || 250); }; };
  U.plural = (n, s, p) => `${n} ${n > 1 ? (p || s + 's') : s}`;

  /* ---------- SHA-256 (UTF-8, fonctionne aussi hors HTTPS) ---------- */
  function sha256Bytes(bytes) {
    const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    let H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const l = bytes.length, bitLen = l * 8;
    const withPad = new Uint8Array(((l + 9 + 63) >> 6) << 6);
    withPad.set(bytes); withPad[l] = 0x80;
    const dv = new DataView(withPad.buffer);
    dv.setUint32(withPad.length - 4, bitLen >>> 0); dv.setUint32(withPad.length - 8, Math.floor(bitLen / 0x100000000));
    const W = new Uint32Array(64);
    const rot = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < withPad.length; off += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(off + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rot(W[i - 15], 7) ^ rot(W[i - 15], 18) ^ (W[i - 15] >>> 3);
        const s1 = rot(W[i - 2], 17) ^ rot(W[i - 2], 19) ^ (W[i - 2] >>> 10);
        W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const S1 = rot(e, 6) ^ rot(e, 11) ^ rot(e, 25), ch = (e & f) ^ (~e & g);
        const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
        const S0 = rot(a, 2) ^ rot(a, 13) ^ rot(a, 22), mj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + mj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H = H.map((x, i) => (x + [a, b, c, d, e, f, g, h][i]) >>> 0);
    }
    return H.map((x) => x.toString(16).padStart(8, '0')).join('');
  }
  U.sha256 = async function (text) {
    const bytes = new TextEncoder().encode(String(text));
    if (window.crypto && crypto.subtle && window.isSecureContext) {
      try {
        const buf = await crypto.subtle.digest('SHA-256', bytes);
        return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
      } catch (e) { /* repli ci-dessous */ }
    }
    return sha256Bytes(bytes);
  };
  /** Hachage salé et étiré (2 000 tours) pour le mode local. */
  U.hashPassword = async function (password, salt) {
    let h = await U.sha256(salt + '|' + password);
    for (let i = 0; i < 2000; i++) h = sha256Bytes(new TextEncoder().encode(h + salt));
    return h;
  };
  U.passwordIssues = function (pw) {
    const out = [];
    if (!pw || pw.length < 8) out.push('8 caractères minimum');
    if (!/[A-Za-z]/.test(pw || '')) out.push('au moins une lettre');
    if (!/\d/.test(pw || '')) out.push('au moins un chiffre');
    return out;
  };

  /* ---------- Toasts ---------- */
  const TICO = { success: 'check-circle', error: 'alert', warn: 'alert', info: 'info' };
  U.toast = function (msg, type, ms) {
    type = type || 'success';
    const root = U.byId('toasts');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `<span class="t-ico">${icon(TICO[type] || 'info')}</span><span>${U.esc(msg)}</span>`;
    root.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, ms || (type === 'error' ? 5200 : 3200));
  };

  /* ---------- Modales ---------- */
  const stack = [];
  U.modal = function (opts) {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `
      <div class="modal ${opts.size || ''}" role="dialog" aria-modal="true" aria-labelledby="mh-${stack.length}">
        ${opts.rawHead ? opts.rawHead : `
        <div class="modal-head">
          ${opts.icon ? `<div class="mh-ico" style="${opts.iconStyle || ''}">${icon(opts.icon)}</div>` : ''}
          <div style="min-width:0"><h3 id="mh-${stack.length}">${U.esc(opts.title || '')}</h3>${opts.subtitle ? `<p>${U.esc(opts.subtitle)}</p>` : ''}</div>
          <button class="btn btn-ghost btn-icon" data-close aria-label="Fermer">${icon('x')}</button>
        </div>`}
        <div class="modal-body">${opts.body || ''}</div>
        ${opts.foot !== undefined ? `<div class="modal-foot">${opts.foot}</div>` : ''}
      </div>`;
    document.body.appendChild(back);
    const prevFocus = document.activeElement;
    const ctl = {
      el: back,
      body: back.querySelector('.modal-body'),
      close() {
        if (ctl.closed) return; ctl.closed = true;
        back.classList.remove('show');
        const i = stack.indexOf(ctl); if (i >= 0) stack.splice(i, 1);
        setTimeout(() => back.remove(), 220);
        if (!stack.length) document.body.style.overflow = '';
        if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) { /* ignore */ }
        opts.onClose && opts.onClose();
      },
    };
    back.addEventListener('mousedown', (e) => { if (e.target === back && opts.dismissible !== false) ctl.close(); });
    back.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) ctl.close(); });
    stack.push(ctl);
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => back.classList.add('show'));
    setTimeout(() => { const f = back.querySelector('[autofocus], .modal-body input:not([type=hidden]):not([type=checkbox]), .modal-body select, .modal-body textarea'); if (f && window.innerWidth > 720) f.focus(); }, 60);
    opts.onOpen && opts.onOpen(ctl);
    return ctl;
  };
  U.closeTopModal = () => { const m = stack[stack.length - 1]; if (m) m.close(); return !!m; };
  U.closeAllModals = () => { while (stack.length) stack[stack.length - 1].close(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stack.length) { e.preventDefault(); U.closeTopModal(); } });

  /** Boîte de confirmation (Promise<boolean>). */
  U.confirm = function (o) {
    return new Promise((resolve) => {
      let done = false;
      const m = U.modal({
        size: 'sm', title: o.title || 'Confirmer', icon: o.icon || (o.danger ? 'trash' : 'info'),
        iconStyle: o.danger ? 'background:var(--rose-50);color:var(--rose)' : '',
        body: `<p style="margin:0;color:var(--text-2)">${o.html || U.esc(o.message || '')}</p>`,
        foot: `<button class="btn btn-secondary" data-close>Annuler</button>
               <button class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}" data-ok>${o.danger ? icon('trash') : icon('check')} ${U.esc(o.okLabel || 'Confirmer')}</button>`,
        onClose: () => { if (!done) resolve(false); },
      });
      m.el.querySelector('[data-ok]').addEventListener('click', () => { done = true; resolve(true); m.close(); });
    });
  };

  /* ---------- Formulaires génériques ---------- */
  /**
   * Construit un formulaire à partir d'une description de champs.
   * field = { name, label, type, required, options:[[v,l]], placeholder, span, hint, min, step, value }
   */
  U.formHTML = function (fields, values) {
    values = values || {};
    return fields.map((f) => {
      if (f.section) return `<div class="section-lbl ${f.cls || ''}" style="grid-column:1/-1">${U.esc(f.section)}</div>`;
      if (f.html) return `<div style="grid-column:1/-1">${f.html}</div>`;
      const v = values[f.name] !== undefined && values[f.name] !== null ? values[f.name] : (f.value !== undefined ? f.value : '');
      const id = 'f_' + f.name;
      const req = f.required ? ' required' : '';
      let input;
      if (f.type === 'select') {
        input = `<select class="select" id="${id}" name="${f.name}"${req}>${(f.options || []).map(([ov, ol]) => `<option value="${U.esc(ov)}"${String(ov) === String(v) ? ' selected' : ''}>${U.esc(ol)}</option>`).join('')}</select>`;
      } else if (f.type === 'textarea') {
        input = `<textarea class="textarea" id="${id}" name="${f.name}" placeholder="${U.esc(f.placeholder || '')}" rows="${f.rows || 3}"${req}>${U.esc(v)}</textarea>`;
      } else {
        const t = f.type || 'text';
        input = `<input class="input${f.mono ? ' mono' : ''}" id="${id}" name="${f.name}" type="${t}" value="${U.esc(v)}" placeholder="${U.esc(f.placeholder || '')}"${f.min !== undefined ? ` min="${f.min}"` : ''}${f.max !== undefined ? ` max="${f.max}"` : ''}${f.step ? ` step="${f.step}"` : t === 'number' ? ' step="any"' : ''}${t === 'number' ? ' inputmode="decimal"' : ''}${f.autocomplete ? ` autocomplete="${f.autocomplete}"` : ''}${f.upper ? ' style="text-transform:uppercase"' : ''}${req}>`;
      }
      return `<div class="field ${f.span === 2 ? 'span-2' : f.span === 3 ? 'span-3' : ''}"><label for="${id}">${U.esc(f.label)}${f.required ? ' <span class="req">*</span>' : ''}</label>${input}${f.hint ? `<span class="hint">${U.esc(f.hint)}</span>` : ''}</div>`;
    }).join('');
  };
  /** Lit et valide un formulaire. Renvoie null si invalide. */
  U.readForm = function (root, fields) {
    const out = {}; let firstBad = null;
    fields.forEach((f) => {
      if (!f.name) return;
      const el = root.querySelector(`[name="${f.name}"]`);
      if (!el) return;
      let v = el.value;
      if (typeof v === 'string') v = v.trim();
      if (f.upper && v) v = v.toUpperCase();
      el.classList.remove('invalid');
      if (f.required && (v === '' || v === null)) { el.classList.add('invalid'); firstBad = firstBad || el; }
      if (f.type === 'number') { v = U.parseNum(v); if (v !== null && f.min !== undefined && v < f.min) { el.classList.add('invalid'); firstBad = firstBad || el; } }
      if (f.type === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { el.classList.add('invalid'); firstBad = firstBad || el; }
      out[f.name] = v === '' ? null : v;
    });
    if (firstBad) { firstBad.focus(); U.toast('Vérifiez les champs signalés en rouge', 'error'); return null; }
    return out;
  };
  /** Modale de formulaire standard. onSubmit(data) peut renvoyer false pour garder la modale ouverte. */
  U.formModal = function (o) {
    const m = U.modal({
      title: o.title, subtitle: o.subtitle, icon: o.icon, size: o.size,
      body: `${o.before || ''}<form novalidate class="${o.cols === 1 ? '' : 'grid-2'}" data-form>${U.formHTML(o.fields, o.values)}</form>${o.after || ''}`,
      foot: `${o.extraFoot || ''}<button class="btn btn-secondary" data-close type="button">Annuler</button>
             <button class="btn btn-primary" data-submit type="button">${icon(o.submitIcon || 'check')} ${U.esc(o.submitLabel || 'Enregistrer')}</button>`,
      onOpen: o.onOpen,
    });
    const form = m.el.querySelector('[data-form]');
    const btn = m.el.querySelector('[data-submit]');
    const submit = async () => {
      const data = U.readForm(form, o.fields);
      if (!data) return;
      btn.disabled = true; const html = btn.innerHTML; btn.innerHTML = '<span class="spinner"></span> Enregistrement…';
      try {
        const r = await o.onSubmit(data, m);
        if (r !== false) m.close();
      } catch (e) {
        if (!(e && e.userFacing)) console.error(e); U.toast(U.errMsg(e), 'error');
      } finally { btn.disabled = false; btn.innerHTML = html; }
    };
    btn.addEventListener('click', submit);
    form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); submit(); } });
    return m;
  };

  U.errMsg = function (e) {
    const m = (e && (e.message || e.error_description || e.msg)) || String(e || 'Erreur inconnue');
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Connexion impossible. Vérifiez votre accès Internet.';
    if (/duplicate key|unique/i.test(m)) return 'Cette valeur existe déjà (doublon).';
    if (/row-level security|permission denied|42501/i.test(m)) return "Action non autorisée pour votre rôle.";
    if (/JWT|token is expired/i.test(m)) return 'Session expirée, reconnectez-vous.';
    return m;
  };

  /* ---------- Excel ---------- */
  U.excel = function (fileBase, sheets) {
    if (!window.XLSX) { U.toast("Module Excel indisponible (hors ligne ?)", 'error'); return; }
    const wb = XLSX.utils.book_new();
    sheets.forEach((s) => {
      const ws = XLSX.utils.aoa_to_sheet([s.headers, ...s.rows]);
      ws['!cols'] = s.headers.map((h, i) => ({ wch: Math.min(48, Math.max(String(h).length + 2, ...s.rows.slice(0, 200).map((r) => String(r[i] === null || r[i] === undefined ? '' : r[i]).length + 2))) }));
      if (s.rows.length) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: s.rows.length, c: s.headers.length - 1 } }) };
      XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
    });
    XLSX.writeFile(wb, `${fileBase}_${U.today()}.xlsx`);
    U.toast('Fichier Excel téléchargé', 'success');
  };

  U.download = function (filename, content, type) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: type || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };

  U.copy = async function (text) {
    try { await navigator.clipboard.writeText(text); U.toast('Copié dans le presse-papiers', 'success'); }
    catch (e) { const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); U.toast('Copié', 'success'); } catch (x) { U.toast('Copie impossible', 'error'); } t.remove(); }
  };

  /** Imprime un fragment HTML isolé (facture, bon de sortie…). */
  U.printHTML = function (html) {
    const root = U.byId('print-root');
    root.innerHTML = html;
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); root.innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { window.print(); setTimeout(done, 1500); }, 120);
  };

  U.emptyState = (ic, title, text, btnHtml) => `<div class="empty"><div class="em">${icon(ic)}</div><h4>${U.esc(title)}</h4><p>${U.esc(text || '')}</p>${btnHtml || ''}</div>`;

  /** En-tête de page homogène (titre, description, actions à droite). */
  U.pageHead = (ic, title, desc, right, color) => `
    <div class="page-head">
      <div class="ph-left"><div class="ph-ico" style="${color ? `background:${color};box-shadow:0 8px 18px -8px ${color}` : ''}">${icon(ic)}</div>
        <div style="min-width:0"><h2>${U.esc(title)}</h2><p>${desc}</p></div></div>
      ${right ? `<div class="ph-right">${right}</div>` : ''}
    </div>`;
  U.kpi = (o) => `
    <${o.go ? 'button' : 'div'} class="kpi tone-${o.tone || 'green'}" ${o.go ? `data-go="${o.go}"${o.params ? ` data-params='${U.esc(JSON.stringify(o.params))}'` : ''} title="Voir le détail"` : ''}>
      <div class="kpi-top"><div class="kpi-ico">${icon(o.icon)}</div>${o.go ? `<span class="kpi-go">${icon('arrow-right', 16)}</span>` : ''}</div>
      <div><div class="kpi-lbl">${U.esc(o.label)}</div><div class="kpi-val">${o.value}</div></div>
      ${o.sub ? `<div class="kpi-sub">${o.sub}</div>` : ''}
    </${o.go ? 'button' : 'div'}>`;
  U.badge = (map, key) => { const m = map[key]; return m ? `<span class="badge ${m.c}">${U.esc(m.l)}</span>` : '<span class="muted">—</span>'; };
  U.choiceGrid = (name, items, selected) => `<div class="choice-grid" data-choice="${name}">${items.map(([v, em, l]) => `<button type="button" class="choice${v === selected ? ' on' : ''}" data-v="${v}"><span class="em">${em}</span>${U.esc(l)}</button>`).join('')}</div>`;
  U.bindChoice = (root, name, onChange) => {
    const g = root.querySelector(`[data-choice="${name}"]`);
    g.addEventListener('click', (e) => { const b = e.target.closest('.choice'); if (!b) return; g.querySelectorAll('.choice').forEach((x) => x.classList.toggle('on', x === b)); onChange && onChange(b.dataset.v); });
    return () => { const on = g.querySelector('.choice.on'); return on ? on.dataset.v : null; };
  };

  window.U = U;
  window.App = window.App || {};
  window.Pages = window.Pages || {};
})();
