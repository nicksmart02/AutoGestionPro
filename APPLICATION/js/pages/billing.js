/* ==========================================================================
   Paiements & factures (atelier)
   ========================================================================== */
(function () {
  const esc = U.esc;
  const state = { filter: 'open', q: '' };

  function rows() {
    let list = S.data.vehicles.filter((v) => v.status === 'departed' || U.num(v.final_amount) > 0);
    if (state.filter === 'open') list = list.filter((v) => S.balance(v) > 0);
    else if (state.filter === 'paid') list = list.filter((v) => v.payment_status === 'paid');
    else if (state.filter === 'partial') list = list.filter((v) => v.payment_status === 'partial');
    if (state.q) list = list.filter((v) => U.matches(state.q, v.plate, v.owner_name, v.invoice_number, v.brand, v.model));
    return list.sort((a, b) => String(b.exit_date || '').localeCompare(String(a.exit_date || '')));
  }

  function render(root, params) {
    if (params && params.filter) state.filter = params.filter;
    const all = S.data.vehicles.filter((v) => v.status === 'departed' || U.num(v.final_amount) > 0);
    const billed = all.reduce((a, v) => a + U.num(v.final_amount), 0);
    const paid = all.reduce((a, v) => a + U.num(v.amount_paid), 0);
    const due = all.reduce((a, v) => a + S.balance(v), 0);
    const rate = billed ? Math.round((paid / billed) * 100) : 100;
    const list = rows();
    const byMethod = {};
    all.forEach((v) => { if (U.num(v.amount_paid) > 0 && v.payment_method) byMethod[v.payment_method] = (byMethod[v.payment_method] || 0) + U.num(v.amount_paid); });
    root.innerHTML = `
      ${U.pageHead('banknote', 'Paiements', 'Suivi des factures atelier, des encaissements et des créances clients.', '', '#7C3AED')}
      <div class="kpis">
        ${U.kpi({ icon: 'receipt', tone: 'sky', label: 'Total facturé', value: U.fmtMoney(billed, { zero: true }), sub: `${all.length} facture(s)` })}
        ${U.kpi({ icon: 'check-circle', tone: 'green', label: 'Encaissé', value: U.fmtMoney(paid, { zero: true }), sub: `Taux de recouvrement : ${rate} %` })}
        ${U.kpi({ icon: 'wallet', tone: 'rose', label: 'Reste à encaisser', value: U.fmtMoney(due, { zero: true }), sub: `${all.filter((v) => S.balance(v) > 0).length} client(s) concerné(s)` })}
        ${U.kpi({ icon: 'coins', tone: 'violet', label: 'Mode le plus utilisé', value: Object.keys(byMethod).length ? S.PAY_METHODS[Object.entries(byMethod).sort((a, b) => b[1] - a[1])[0][0]][1] : '—', sub: Object.entries(byMethod).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${S.PAY_METHODS[k][0]} ${U.fmtMoney(n)}`).join(' · ') || 'Aucun paiement' })}
      </div>
      <div class="card">
        <div class="toolbar">
          <div class="chips">${[['open', 'À encaisser'], ['partial', 'Partiels'], ['paid', 'Soldées'], ['all', 'Toutes']].map(([k, l]) => `<button class="chip${state.filter === k ? ' on' : ''}" data-filter="${k}">${l}</button>`).join('')}</div>
          <div class="grow"></div>
          <div class="input-icon" style="min-width:200px;flex:1;max-width:280px">${icon('search')}<input class="input" style="min-height:36px" data-q placeholder="Client, plaque, n° facture…" value="${esc(state.q)}"></div>
        </div>
        <div data-list>${table(list)}</div>
      </div>`;
    root.onclick = (e) => {
      const f = e.target.closest('[data-filter]'); if (f) { state.filter = f.dataset.filter; App.render(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const v = S.vehicle(b.dataset.id);
      if (b.dataset.act === 'pay') VehUI.openPayment(v);
      if (b.dataset.act === 'print') VehUI.printInvoice(v);
      if (b.dataset.act === 'detail') VehUI.openDetail(v.id);
    };
    root.querySelector('[data-q]').oninput = U.debounce((e) => { state.q = e.target.value; root.querySelector('[data-list]').innerHTML = table(rows()); }, 200);
  }
  function table(list) {
    if (!list.length) return U.emptyState('check-circle', state.filter === 'open' ? 'Aucune facture en attente' : 'Aucune facture', state.filter === 'open' ? 'Tous les clients sont à jour. Bravo !' : '');
    const tot = list.reduce((a, v) => [a[0] + U.num(v.final_amount), a[1] + U.num(v.amount_paid), a[2] + S.balance(v)], [0, 0, 0]);
    return `<div class="table-wrap"><table class="tbl stack-sm"><thead><tr><th>Facture</th><th>Client</th><th>Véhicule</th><th class="r">Facturé</th><th class="r">Payé</th><th class="r">Reste</th><th>Statut</th><th class="r">Actions</th></tr></thead><tbody>
      ${list.map((v) => `<tr>
        <td class="first"><div class="cell-main mono" style="font-size:12.5px">${esc(v.invoice_number || '—')}</div><div class="cell-sub">${U.fmtDate(v.exit_date)}</div></td>
        <td data-l="Client"><div><div class="cell-main">${esc(v.owner_name)}</div><div class="cell-sub">${esc(v.owner_phone || '')}</div></div></td>
        <td data-l="Véhicule"><span class="plate">${esc(v.plate)}</span> <span class="cell-sub">${esc(v.brand)} ${esc(v.model)}</span></td>
        <td data-l="Facturé" class="r nowrap">${U.fmtMoney(v.final_amount, { zero: true })}</td>
        <td data-l="Payé" class="r nowrap" style="color:var(--primary)">${U.fmtMoney(v.amount_paid, { zero: true })}</td>
        <td data-l="Reste" class="r nowrap" style="font-weight:800;color:${S.balance(v) > 0 ? 'var(--rose)' : 'inherit'}">${U.fmtMoney(S.balance(v), { zero: true })}</td>
        <td data-l="Statut">${U.badge(S.PAY_STATUS, v.payment_status)}${v.payment_method ? `<div class="cell-sub">${S.PAY_METHODS[v.payment_method].join(' ')}</div>` : ''}</td>
        <td class="acts-cell"><div class="acts">
          ${S.balance(v) > 0 ? `<button class="btn btn-violet btn-sm" data-act="pay" data-id="${v.id}">${icon('banknote')} Encaisser</button>` : ''}
          <button class="btn btn-secondary btn-icon sm" data-act="print" data-id="${v.id}" title="Imprimer la facture">${icon('printer')}</button>
          <button class="btn btn-secondary btn-icon sm" data-act="detail" data-id="${v.id}" title="Fiche véhicule">${icon('eye')}</button></div></td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="3">Total (${list.length})</td><td class="r nowrap">${U.fmtMoney(tot[0], { zero: true })}</td><td class="r nowrap">${U.fmtMoney(tot[1], { zero: true })}</td><td class="r nowrap">${U.fmtMoney(tot[2], { zero: true })}</td><td colspan="2"></td></tr></tfoot></table></div>`;
  }
  function exportExcel() {
    U.excel('Paiements', [{ name: 'Paiements', headers: ['N° facture', 'Date sortie', 'Client', 'Téléphone', 'Plaque', 'Véhicule', 'Facturé', 'Payé', 'Reste dû', 'Statut', 'Mode'],
      rows: rows().map((v) => [v.invoice_number || '', U.fmtDate(v.exit_date), v.owner_name, v.owner_phone || '', v.plate, `${v.brand} ${v.model}`, U.num(v.final_amount), U.num(v.amount_paid), S.balance(v), (S.PAY_STATUS[v.payment_status] || {}).l || '', v.payment_method ? S.PAY_METHODS[v.payment_method][1] : '']) }]);
  }
  Pages.billing = { title: 'Paiements', icon: 'banknote', render, excel: exportExcel, fab: null };
})();
