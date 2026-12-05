/* ==========================================================================
   Page Véhicules — entrées, suivi, sortie du garage, paiements, factures
   ========================================================================== */
(function () {
  const esc = U.esc;
  const state = { filter: 'active', q: '', sort: 'recent', view: localStorage.getItem('agp_veh_view') || 'table' };

  const FIELDS = [
    { section: 'Véhicule' },
    { name: 'plate', label: 'Immatriculation', required: true, upper: true, mono: true, placeholder: 'TG-1234-AB' },
    { name: 'brand', label: 'Marque', required: true, placeholder: 'Toyota' },
    { name: 'model', label: 'Modèle', required: true, placeholder: 'Corolla' },
    { name: 'year', label: 'Année', type: 'number', min: 1950, max: 2100, placeholder: '2019' },
    { name: 'km', label: 'Kilométrage', type: 'number', min: 0, placeholder: '85000' },
    { name: 'color', label: 'Couleur', placeholder: 'Gris' },
    { section: 'Client' },
    { name: 'owner_name', label: 'Nom du client', required: true, placeholder: 'Nom et prénom ou société' },
    { name: 'owner_phone', label: 'Téléphone', type: 'tel', placeholder: '+228 90 00 00 00' },
    { name: 'owner_email', label: 'Email', type: 'email', span: 2, placeholder: 'client@exemple.com' },
    { section: 'Intervention' },
    { name: 'entry_date', label: "Date d'entrée", type: 'date', required: true },
    { name: 'status', label: 'Statut', type: 'select', options: [['present', 'Au garage'], ['repair', 'En réparation'], ['waiting', 'En attente (pièces / accord client)']] },
    { name: 'estimate', label: 'Devis estimé', type: 'number', min: 0, placeholder: '0' },
    { name: 'work_description', label: 'Travaux à réaliser', type: 'textarea', span: 2, placeholder: 'Vidange, freins, diagnostic…' },
    { name: 'notes', label: 'Observations internes', type: 'textarea', span: 2, rows: 2 },
  ];

  /* ---------- Formulaire ajout / modification ---------- */
  function openForm(v) {
    U.formModal({
      title: v ? 'Modifier le véhicule' : 'Nouvelle entrée au garage', subtitle: v ? `${v.brand} ${v.model} · ${v.plate}` : "Enregistrez l'arrivée d'un véhicule",
      icon: v ? 'edit' : 'car', fields: FIELDS, size: 'lg',
      values: v || { entry_date: U.today(), status: 'present' },
      submitLabel: v ? 'Mettre à jour' : "Enregistrer l'entrée",
      onSubmit: async (d) => {
        d.plate = d.plate.replace(/\s+/g, '-');
        const r = await S.saveVehicle(d, v && v.id);
        U.toast(v ? 'Véhicule mis à jour' : `${r.brand} ${r.model} enregistré au garage`, 'success');
        App.changed();
      },
    });
  }

  /* ---------- Sortie du garage ---------- */
  function openDeparture(v) {
    const final0 = v.final_amount || v.estimate || '';
    const m = U.modal({
      title: 'Sortie du garage', subtitle: 'Contrôle de sortie, facturation et encaissement', icon: 'flag', size: 'lg',
      body: `
        <div class="summary"><div class="s-ico">${icon('car')}</div><div style="min-width:0"><div class="s-t">${esc(v.brand)} ${esc(v.model)} <span class="plate">${esc(v.plate)}</span></div>
          <div class="s-s">${esc(v.owner_name)}${v.owner_phone ? ' · ' + esc(v.owner_phone) : ''} · entré le ${U.fmtDate(v.entry_date)}</div>
          ${v.work_description ? `<div class="s-s">🔧 ${esc(v.work_description)}</div>` : ''}</div></div>
        <div class="grid-2">
          <div class="field"><label>Date de sortie <span class="req">*</span></label><input class="input" type="date" name="exit_date" value="${U.today()}"></div>
          <div class="field"><label>Heure</label><input class="input" type="time" name="exit_time" value="${U.nowTime()}"></div>
          <div class="field"><label>Montant facturé</label><input class="input" type="number" min="0" step="any" inputmode="decimal" name="final_amount" value="${esc(final0)}"></div>
          <div class="field"><label>Payé maintenant</label><input class="input" type="number" min="0" step="any" inputmode="decimal" name="paid_now" value="${esc(final0)}"><span class="hint">Mettez 0 si le client paiera plus tard.</span></div>
        </div>
        <div class="field"><label>Mode de paiement</label>${U.choiceGrid('pm', Object.entries(S.PAY_METHODS).map(([k, [em, l]]) => [k, em, l]), 'cash')}</div>
        <div class="section-lbl">Contrôle de sortie</div>
        <div class="checks" data-checks>${S.CHECKLIST.map((l, i) => `<label class="check"><input type="checkbox" data-i="${i}"> ${esc(l)}</label>`).join('')}</div>
        <div class="row" style="margin:10px 0 14px"><button type="button" class="btn btn-ghost btn-sm" data-all>${icon('check')} Tout cocher</button><span class="muted" data-count style="font-size:12.5px"></span></div>
        <div class="field"><label>Observations de sortie</label><textarea class="textarea" name="exit_notes" rows="2" placeholder="État du véhicule, remarques du client…"></textarea></div>`,
      foot: `<button class="btn btn-secondary" data-close>Annuler</button><button class="btn btn-primary" data-ok>${icon('flag')} Confirmer la sortie</button>`,
    });
    const b = m.body;
    const getPm = U.bindChoice(b, 'pm', (val) => { if (val === 'credit') b.querySelector('[name=paid_now]').value = 0; });
    const count = () => { const n = U.$$('[data-checks] input:checked', b).length; b.querySelector('[data-count]').textContent = `${n} / ${S.CHECKLIST.length} points validés`; };
    b.addEventListener('change', count); count();
    b.querySelector('[data-all]').onclick = () => { U.$$('[data-checks] input', b).forEach((c) => (c.checked = true)); count(); };
    b.querySelector('[name=final_amount]').addEventListener('input', (e) => { const p = b.querySelector('[name=paid_now]'); if (getPm() !== 'credit') p.value = e.target.value; });
    m.el.querySelector('[data-ok]').onclick = async () => {
      const exit_date = b.querySelector('[name=exit_date]').value;
      if (!exit_date) return U.toast('Indiquez la date de sortie', 'error');
      const final_amount = U.parseNum(b.querySelector('[name=final_amount]').value) || 0;
      const paid_now = U.parseNum(b.querySelector('[name=paid_now]').value) || 0;
      if (paid_now > final_amount && final_amount > 0) return U.toast('Le montant payé dépasse le montant facturé', 'error');
      const checklist = S.CHECKLIST.map((label, i) => ({ label, checked: b.querySelector(`[data-i="${i}"]`).checked }));
      const missing = checklist.filter((c) => !c.checked).length;
      if (missing && !(await U.confirm({ title: 'Contrôle incomplet', message: `${missing} point(s) du contrôle de sortie ne sont pas cochés. Confirmer quand même la sortie ? Cela sera tracé dans le journal.`, okLabel: 'Confirmer la sortie', icon: 'alert' }))) return;
      const btn = m.el.querySelector('[data-ok]'); btn.disabled = true;
      try {
        const r = await S.departVehicle(v, { exit_date, exit_time: b.querySelector('[name=exit_time]').value, final_amount, paid_now, payment_method: getPm() || 'cash', checklist, exit_notes: b.querySelector('[name=exit_notes]').value.trim() });
        m.close(); App.changed();
        U.toast(`${v.brand} ${v.model} est sorti du garage`, 'success');
        afterDeparture(r);
      } catch (e) { U.toast(U.errMsg(e), 'error'); btn.disabled = false; }
    };
  }
  function afterDeparture(v) {
    const bal = S.balance(v);
    U.modal({
      size: 'sm', title: 'Sortie enregistrée', icon: 'check-circle',
      body: `<div class="big-amount"><small>Facture ${esc(v.invoice_number || '')}</small><div>${U.fmtMoney(v.final_amount, { zero: true })}</div><div class="sub">${bal > 0 ? `Reste à payer : ${U.fmtMoney(bal)}` : 'Soldée ✔'}</div></div>
             <p class="muted" style="margin:0">La sortie est tracée dans le journal avec la checklist, la date, l'heure et l'utilisateur.</p>`,
      foot: `<button class="btn btn-secondary" data-close>Fermer</button><button class="btn btn-primary" data-print>${icon('printer')} Imprimer la facture</button>`,
      onOpen: (m) => (m.el.querySelector('[data-print]').onclick = () => printInvoice(v)),
    });
  }

  /* ---------- Encaissement ---------- */
  function openPayment(v) {
    const bal = S.balance(v) || U.num(v.final_amount || v.estimate);
    const m = U.modal({
      title: 'Encaisser un paiement', subtitle: `${v.brand} ${v.model} · ${v.owner_name}`, icon: 'banknote', iconStyle: 'background:var(--violet-50);color:var(--violet)',
      body: `
        <div class="big-amount"><small>Reste à encaisser</small><div>${U.fmtMoney(bal, { zero: true })}</div><div class="sub">Facturé ${U.fmtMoney(v.final_amount, { zero: true })} · déjà payé ${U.fmtMoney(v.amount_paid, { zero: true })}</div></div>
        <div class="field"><label>Montant reçu <span class="req">*</span></label><input class="input" type="number" min="0" step="any" inputmode="decimal" name="amount" value="${bal || ''}"></div>
        <div class="field"><label>Mode de paiement</label>${U.choiceGrid('pm', Object.entries(S.PAY_METHODS).filter(([k]) => k !== 'credit').map(([k, [em, l]]) => [k, em, l]), 'cash')}</div>
        <div class="field"><label>Référence (n° transaction, chèque…)</label><input class="input" name="ref" placeholder="Facultatif"></div>`,
      foot: `<button class="btn btn-secondary" data-close>Annuler</button><button class="btn btn-primary" data-ok>${icon('check')} Enregistrer le paiement</button>`,
    });
    const getPm = U.bindChoice(m.body, 'pm');
    m.el.querySelector('[data-ok]').onclick = async () => {
      const amount = U.parseNum(m.body.querySelector('[name=amount]').value);
      if (!amount || amount <= 0) return U.toast('Saisissez un montant valide', 'error');
      if (bal > 0 && amount > bal + 0.01 && !(await U.confirm({ title: 'Montant supérieur au reste dû', message: `Le montant saisi dépasse le reste à payer (${U.fmtMoney(bal)}). Le montant facturé sera augmenté. Continuer ?` }))) return;
      try {
        await S.collectPayment(v, amount, getPm() || 'cash', m.body.querySelector('[name=ref]').value.trim());
        m.close(); App.changed();
        U.toast(`Paiement de ${U.fmtMoney(amount)} enregistré`, 'success');
      } catch (e) { U.toast(U.errMsg(e), 'error'); }
    };
  }

  /* ---------- Facture imprimable ---------- */
  function printInvoice(v) {
    const s = S.settings, bal = S.balance(v);
    const pm = v.payment_method && S.PAY_METHODS[v.payment_method] ? S.PAY_METHODS[v.payment_method][1] : '—';
    const checks = Array.isArray(v.checklist) ? v.checklist : [];
    U.printHTML(`
      <div class="inv">
        <div class="inv-head">
          <div style="display:flex;gap:12px;align-items:center"><img src="icons/logo.svg" style="width:54px;height:54px;border-radius:14px">
            <div><div style="font-weight:800;font-size:18px">${esc(s.company_name || 'Mon garage')}</div>
            <div class="muted">${esc(s.company_address || '')}</div><div class="muted">${esc([s.company_phone, s.company_email].filter(Boolean).join(' · '))}</div>
            ${s.company_taxid ? `<div class="muted">${esc(s.company_taxid)}</div>` : ''}</div></div>
          <div style="text-align:right"><h1>FACTURE</h1><div><b>${esc(v.invoice_number || 'N° —')}</b></div><div class="muted">Date : ${U.fmtDate(v.exit_date || U.today())}</div></div>
        </div>
        <div class="inv-cols">
          <div class="inv-box"><div class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:.08em">Client</div><b>${esc(v.owner_name)}</b><div>${esc(v.owner_phone || '')}</div><div>${esc(v.owner_email || '')}</div></div>
          <div class="inv-box"><div class="muted" style="font-size:11px;text-transform:uppercase;letter-spacing:.08em">Véhicule</div><b>${esc(v.brand)} ${esc(v.model)} ${v.year ? '(' + v.year + ')' : ''}</b><div>Immatriculation : <b>${esc(v.plate)}</b></div><div>Kilométrage : ${v.km ? U.fmtNum(v.km) + ' km' : '—'}</div></div>
        </div>
        <table><thead><tr><th>Désignation</th><th style="text-align:right">Montant</th></tr></thead>
          <tbody><tr><td>${esc(v.work_description || 'Prestations atelier')}<div class="muted">Entrée le ${U.fmtDate(v.entry_date)} — sortie le ${U.fmtDate(v.exit_date)} ${esc(v.exit_time || '')}</div></td><td style="text-align:right">${U.fmtMoney(v.final_amount, { zero: true })}</td></tr></tbody>
          <tfoot><tr class="tot"><td>Total</td><td style="text-align:right">${U.fmtMoney(v.final_amount, { zero: true })}</td></tr>
            <tr><td>Déjà payé (${esc(pm)})</td><td style="text-align:right">${U.fmtMoney(v.amount_paid, { zero: true })}</td></tr>
            <tr><td><b>Reste à payer</b></td><td style="text-align:right"><b>${U.fmtMoney(bal, { zero: true })}</b></td></tr></tfoot></table>
        ${checks.length ? `<div style="margin-top:8px"><b>Contrôle de sortie :</b> ${checks.map((c) => `${c.checked ? '☑' : '☐'} ${esc(c.label)}`).join(' &nbsp; ')}</div>` : ''}
        ${v.exit_notes ? `<p><b>Observations :</b> ${esc(v.exit_notes)}</p>` : ''}
        <div class="inv-foot"><div class="inv-sign">Signature du client</div><div class="inv-sign">Cachet et signature du garage</div></div>
        <p class="muted" style="text-align:center;margin-top:24px">${esc(s.invoice_footer || 'Merci de votre confiance.')}<br>Document généré par AutoGarage Pro</p>
      </div>`);
  }

  /* ---------- Détail ---------- */
  function openDetail(id) {
    const v = S.vehicle(id); if (!v) return U.toast('Véhicule introuvable', 'error');
    const st = S.VEH_STATUS[v.status] || S.VEH_STATUS.present;
    const logs = S.data.activity_log.filter((l) => l.vehicle_id === v.id).slice(0, 30);
    const checks = Array.isArray(v.checklist) ? v.checklist : [];
    const days = U.daysBetween(v.entry_date, v.exit_date || U.today());
    const bal = S.balance(v);
    const m = U.modal({
      size: 'lg',
      rawHead: `<div class="detail-hero" style="background:linear-gradient(135deg,#0B1628,${st.accent})">
          <span class="plate">${esc(v.plate)}</span> <span class="badge plain" style="background:rgba(255,255,255,.16);color:#fff">${esc(st.l)}</span>
          <h3>${esc(v.brand)} ${esc(v.model)}${v.year ? ' · ' + v.year : ''}</h3>
          <div style="color:#C9D4E5;font-size:13px">${esc(v.owner_name)}${v.owner_phone ? ' · ' + esc(v.owner_phone) : ''} · ${days === 0 ? "entré aujourd'hui" : U.plural(days, 'jour') + ' au garage'}</div>
          <button class="btn btn-icon" data-close aria-label="Fermer">${icon('x')}</button></div>`,
      body: `
        <div class="kv">
          <div><div class="k">Entrée</div><div class="v">${U.fmtDate(v.entry_date)}</div></div>
          <div><div class="k">Sortie</div><div class="v">${v.exit_date ? U.fmtDate(v.exit_date) + ' ' + esc(v.exit_time || '') : '—'}</div></div>
          <div><div class="k">Kilométrage</div><div class="v">${v.km ? U.fmtNum(v.km) + ' km' : '—'}</div></div>
          <div><div class="k">Couleur</div><div class="v">${esc(v.color || '—')}</div></div>
          <div><div class="k">Email client</div><div class="v">${esc(v.owner_email || '—')}</div></div>
          <div><div class="k">Facture</div><div class="v">${esc(v.invoice_number || '—')}</div></div>
        </div>
        ${v.work_description ? `<div class="callout amber"><b>Travaux :</b> ${esc(v.work_description)}</div>` : ''}
        ${v.notes ? `<div class="callout sky"><b>Observations :</b> ${esc(v.notes)}</div>` : ''}
        ${v.exit_notes ? `<div class="callout green"><b>À la sortie :</b> ${esc(v.exit_notes)}</div>` : ''}
        <div class="kv">
          <div><div class="k">Devis</div><div class="v">${U.fmtMoney(v.estimate)}</div></div>
          <div><div class="k">Facturé</div><div class="v">${U.fmtMoney(v.final_amount)}</div></div>
          <div><div class="k">Payé</div><div class="v" style="color:var(--primary)">${U.fmtMoney(v.amount_paid, { zero: true })}</div></div>
          <div><div class="k">Reste dû</div><div class="v" style="color:${bal > 0 ? 'var(--rose)' : 'inherit'}">${U.fmtMoney(bal, { zero: true })}</div></div>
        </div>
        ${checks.length ? `<div class="section-lbl">Contrôle de sortie</div><div class="tags" style="margin-bottom:16px">${checks.map((c) => `<span class="badge plain ${c.checked ? 'b-green' : 'b-rose'}">${c.checked ? '✓' : '✗'} ${esc(c.label)}</span>`).join('')}</div>` : ''}
        <div class="section-lbl">Historique</div>
        <div class="feed" style="margin:0 -22px">${logs.length ? logs.map(feedItem).join('') : '<p class="muted" style="padding:0 22px">Aucun évènement.</p>'}</div>`,
      foot: `${S.can('delete') ? `<button class="btn btn-soft-danger left" data-a="del">${icon('trash')} Supprimer</button>` : ''}
        ${v.status !== 'departed' ? `
          ${v.status !== 'repair' ? `<button class="btn btn-amber" data-a="st-repair">${icon('wrench')} En réparation</button>` : ''}
          ${v.status !== 'waiting' ? `<button class="btn btn-secondary" data-a="st-waiting">${icon('clock')} En attente</button>` : ''}
          ${v.status !== 'present' ? `<button class="btn btn-secondary" data-a="st-present">${icon('check')} Prêt / au garage</button>` : ''}
          <button class="btn btn-secondary" data-a="edit">${icon('edit')} Modifier</button>
          <button class="btn btn-primary" data-a="dep">${icon('flag')} Sortie</button>`
        : `<button class="btn btn-secondary" data-a="print">${icon('printer')} Facture</button>
           ${bal > 0 ? `<button class="btn btn-violet" data-a="pay">${icon('banknote')} Encaisser</button>` : ''}
           <button class="btn btn-secondary" data-a="reenter">${icon('refresh')} Nouvelle entrée</button>`}`,
    });
    m.el.querySelector('.modal-foot').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'edit') { m.close(); openForm(v); }
      else if (a === 'dep') { m.close(); openDeparture(v); }
      else if (a === 'pay') { m.close(); openPayment(v); }
      else if (a === 'print') printInvoice(v);
      else if (a === 'del') { m.close(); confirmDelete(v); }
      else if (a === 'reenter') {
        m.close();
        openForm(null);
        setTimeout(() => { ['plate', 'brand', 'model', 'year', 'color', 'owner_name', 'owner_phone', 'owner_email'].forEach((k) => { const el = document.querySelector(`.modal [name="${k}"]`); if (el && v[k]) el.value = v[k]; }); }, 50);
      } else if (a.startsWith('st-')) {
        try { await S.setVehicleStatus(v, a.slice(3)); m.close(); App.changed(); U.toast(`Statut : ${S.VEH_STATUS[a.slice(3)].l}`, 'success'); }
        catch (err) { U.toast(U.errMsg(err), 'error'); }
      }
    });
  }
  async function confirmDelete(v) {
    if (!(await U.confirm({ danger: true, title: 'Supprimer ce véhicule ?', html: `La fiche <b>${esc(v.plate)} — ${esc(v.brand)} ${esc(v.model)}</b> sera supprimée définitivement. L'historique du journal est conservé.`, okLabel: 'Supprimer' }))) return;
    try { await S.deleteVehicle(v); App.changed(); U.toast('Véhicule supprimé', 'success'); } catch (e) { U.toast(U.errMsg(e), 'error'); }
  }

  function feedItem(l) {
    return `<div class="feed-item"><div class="feed-ico f-${esc(l.type)}">${esc(l.emoji || '•')}</div><div style="min-width:0">
      <div class="feed-txt">${esc(l.message)}</div>
      <div class="feed-meta">${l.plate ? `<span class="plate" style="font-size:10.5px;padding:1px 6px">${esc(l.plate)}</span>` : ''}<span>${U.fmtDateTime(l.created_at)}</span>${l.actor ? `<span>· ${esc(l.actor)}</span>` : ''}</div></div></div>`;
  }

  /* ---------- Liste ---------- */
  function filtered() {
    let list = S.data.vehicles.slice();
    if (state.filter === 'active') list = list.filter((v) => v.status !== 'departed');
    else if (state.filter === 'today') list = list.filter((v) => v.status === 'departed' && v.exit_date === U.today());
    else if (state.filter) list = list.filter((v) => v.status === state.filter);
    if (state.q) list = list.filter((v) => U.matches(state.q, v.plate, v.brand, v.model, v.owner_name, v.owner_phone, v.work_description, v.invoice_number));
    const s = state.sort;
    list.sort((a, b) => s === 'plate' ? a.plate.localeCompare(b.plate) : s === 'owner' ? a.owner_name.localeCompare(b.owner_name) : s === 'old' ? String(a.entry_date).localeCompare(String(b.entry_date)) : String(b.entry_date + b.created_at).localeCompare(String(a.entry_date + a.created_at)));
    return list;
  }
  function payCell(v) {
    if (v.status !== 'departed') return `<span class="muted">${v.estimate ? 'Devis ' + U.fmtMoney(v.estimate) : '—'}</span>`;
    const ps = S.PAY_STATUS[v.payment_status];
    return `${ps ? `<span class="badge ${ps.c}">${ps.l}</span>` : '—'}<div class="cell-sub">${U.fmtMoney(v.final_amount)}</div>`;
  }
  function actions(v) {
    return `<div class="acts">
      <button class="btn btn-secondary btn-icon sm" data-act="detail" data-id="${v.id}" title="Voir la fiche">${icon('eye')}</button>
      ${v.status !== 'departed' ? `<button class="btn btn-secondary btn-icon sm" data-act="edit" data-id="${v.id}" title="Modifier">${icon('edit')}</button>
        <button class="btn btn-primary btn-sm" data-act="dep" data-id="${v.id}">${icon('flag')} Sortie</button>`
      : `${S.balance(v) > 0 ? `<button class="btn btn-violet btn-sm" data-act="pay" data-id="${v.id}">${icon('banknote')} Encaisser</button>` : ''}
        <button class="btn btn-secondary btn-icon sm" data-act="print" data-id="${v.id}" title="Facture">${icon('printer')}</button>`}
      ${S.can('delete') ? `<button class="btn btn-soft-danger btn-icon sm" data-act="del" data-id="${v.id}" title="Supprimer">${icon('trash')}</button>` : ''}
    </div>`;
  }
  function card(v) {
    const st = S.VEH_STATUS[v.status];
    return `<div class="ecard" style="--accent:${st.accent}" data-act="detail" data-id="${v.id}" tabindex="0" role="button">
      <div class="ec-head"><div style="min-width:0"><div class="ec-title">${esc(v.brand)} ${esc(v.model)}</div><span class="plate">${esc(v.plate)}</span></div>${U.badge(S.VEH_STATUS, v.status)}</div>
      <div class="ec-meta"><div><div class="k">Client</div><div class="v">${esc(v.owner_name)}</div></div><div><div class="k">Entrée</div><div class="v">${U.fmtDate(v.entry_date)}</div></div>
        <div><div class="k">${v.status === 'departed' ? 'Facturé' : 'Devis'}</div><div class="v">${U.fmtMoney(v.status === 'departed' ? v.final_amount : v.estimate)}</div></div><div><div class="k">Kilométrage</div><div class="v">${v.km ? U.fmtNum(v.km) + ' km' : '—'}</div></div></div>
      ${v.work_description ? `<div class="ec-note">${icon('wrench')}<span>${esc(v.work_description)}</span></div>` : ''}
      <div class="ec-foot" data-stop>${actions(v).replace('<div class="acts">', '<div class="acts" style="flex-wrap:wrap">')}</div>
    </div>`;
  }

  function render(root, params) {
    if (params && params.q !== undefined) state.q = params.q;
    if (params && params.filter !== undefined) state.filter = params.filter;
    const all = S.data.vehicles;
    const cnt = { active: all.filter((v) => v.status !== 'departed').length, present: 0, repair: 0, waiting: 0, departed: 0, today: all.filter((v) => v.status === 'departed' && v.exit_date === U.today()).length, '': all.length };
    all.forEach((v) => (cnt[v.status] = (cnt[v.status] || 0) + 1));
    const chips = [['active', 'Au garage (tous)'], ['present', 'Prêts / garés'], ['repair', 'En réparation'], ['waiting', 'En attente'], ['today', "Sortis aujourd'hui"], ['departed', 'Sortis'], ['', 'Tout']];
    const list = filtered();
    root.innerHTML = `
      ${U.pageHead('car', 'Véhicules', `${cnt.active} véhicule(s) actuellement au garage · ${cnt.departed} sortie(s) enregistrée(s)`, `
        <div class="tabs" role="tablist"><button class="${state.view === 'table' ? 'on' : ''}" data-view="table">${icon('menu', 15)} Liste</button><button class="${state.view === 'cards' ? 'on' : ''}" data-view="cards">${icon('grid', 15)} Cartes</button></div>`)}
      <div class="card">
        <div class="toolbar">
          <div class="chips">${chips.map(([k, l]) => `<button class="chip${state.filter === k ? ' on' : ''}" data-filter="${k}">${l}<span class="n">${cnt[k] || 0}</span></button>`).join('')}</div>
          <div class="grow"></div>
          <div class="input-icon" style="min-width:200px;flex:1;max-width:280px">${icon('search')}<input class="input" style="min-height:36px" data-q placeholder="Plaque, client, travaux…" value="${esc(state.q)}"></div>
          <select class="select" data-sort aria-label="Trier"><option value="recent">Plus récents</option><option value="old">Plus anciens</option><option value="plate">Par plaque</option><option value="owner">Par client</option></select>
        </div>
        <div data-list>${listHTML(list)}</div>
      </div>`;
    root.querySelector('[data-sort]').value = state.sort;
    root.onclick = onClick;
    root.onkeydown = (e) => { if (e.key === 'Enter' && e.target.matches('.ecard')) e.target.click(); };
    root.querySelector('[data-q]').oninput = U.debounce((e) => { state.q = e.target.value; root.querySelector('[data-list]').innerHTML = listHTML(filtered()); }, 200);
    root.querySelector('[data-sort]').onchange = (e) => { state.sort = e.target.value; root.querySelector('[data-list]').innerHTML = listHTML(filtered()); };
  }
  function listHTML(list) {
    if (!list.length) return U.emptyState('car', 'Aucun véhicule', state.q ? `Aucun résultat pour « ${state.q} ».` : 'Aucun véhicule dans cette catégorie.', `<button class="btn btn-primary" data-act="add">${icon('plus')} Nouvelle entrée</button>`);
    if (state.view === 'cards') return `<div class="cards" style="padding:16px">${list.map(card).join('')}</div>`;
    return `<div class="table-wrap"><table class="tbl stack-sm"><thead><tr><th>Véhicule</th><th>Client</th><th>Entrée</th><th>Statut</th><th>Facturation</th><th class="r">Actions</th></tr></thead><tbody>
      ${list.map((v) => `<tr>
        <td class="first"><div class="row" style="gap:10px;flex-wrap:nowrap"><span class="plate">${esc(v.plate)}</span><div style="min-width:0"><div class="cell-main">${esc(v.brand)} ${esc(v.model)}</div><div class="cell-sub">${[v.year, v.km ? U.fmtNum(v.km) + ' km' : '', v.color].filter(Boolean).map(esc).join(' · ') || '—'}</div></div></div></td>
        <td data-l="Client"><div><div class="cell-main">${esc(v.owner_name)}</div><div class="cell-sub">${esc(v.owner_phone || '')}</div></div></td>
        <td data-l="Entrée" class="nowrap">${U.fmtDate(v.entry_date)}${v.exit_date ? `<div class="cell-sub">sorti ${U.fmtDate(v.exit_date)}</div>` : ''}</td>
        <td data-l="Statut">${U.badge(S.VEH_STATUS, v.status)}</td>
        <td data-l="Facturation">${payCell(v)}</td>
        <td class="acts-cell">${actions(v)}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
  function onClick(e) {
    const f = e.target.closest('[data-filter]'); if (f) { state.filter = f.dataset.filter; App.render(); return; }
    const vw = e.target.closest('[data-view]'); if (vw) { state.view = vw.dataset.view; localStorage.setItem('agp_veh_view', state.view); App.render(); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act !== 'detail' && b.closest('.ecard') && e.target.closest('[data-stop]') && !e.target.closest('button')) return;
    e.stopPropagation();
    const v = b.dataset.id ? S.vehicle(b.dataset.id) : null;
    ({ add: () => openForm(null), detail: () => openDetail(b.dataset.id), edit: () => openForm(v), dep: () => openDeparture(v), pay: () => openPayment(v), print: () => printInvoice(v), del: () => confirmDelete(v) })[b.dataset.act]();
  }

  function exportExcel() {
    const list = filtered();
    U.excel('Vehicules', [{ name: 'Véhicules', headers: ['Plaque', 'Marque', 'Modèle', 'Année', 'Km', 'Couleur', 'Client', 'Téléphone', 'Email', 'Statut', 'Entrée', 'Sortie', 'Heure sortie', 'Devis', 'Facturé', 'Payé', 'Reste dû', 'Statut paiement', 'Mode paiement', 'N° facture', 'Travaux', 'Observations'],
      rows: list.map((v) => [v.plate, v.brand, v.model, v.year || '', v.km || '', v.color || '', v.owner_name, v.owner_phone || '', v.owner_email || '', S.VEH_STATUS[v.status].l, U.fmtDate(v.entry_date), v.exit_date ? U.fmtDate(v.exit_date) : '', v.exit_time || '', U.num(v.estimate) || '', U.num(v.final_amount) || '', U.num(v.amount_paid), S.balance(v), (S.PAY_STATUS[v.payment_status] || {}).l || '', v.payment_method ? S.PAY_METHODS[v.payment_method][1] : '', v.invoice_number || '', v.work_description || '', v.notes || ''] ) }]);
  }

  S.on((w) => { if (typeof w === 'string' && w.startsWith('search:') && App.current() === 'vehicles') { state.q = w.slice(7); state.filter = ''; App.render(); } });

  Pages.vehicles = { title: 'Véhicules', icon: 'car', render, excel: exportExcel, fab: { icon: 'plus', label: 'Nouvelle entrée', action: () => openForm(null) } };
  window.VehUI = { openForm, openDetail, openDeparture, openPayment, printInvoice, feedItem };
})();
