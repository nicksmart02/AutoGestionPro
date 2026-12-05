/* ==========================================================================
   Dépenses et catégories personnalisables
   ========================================================================== */
(function () {
  const esc = U.esc;
  const state = { cat: '', period: 'month', q: '' };

  function inPeriod(date) {
    if (state.period === 'all') return true;
    const d = U.toDate(date); if (!d) return false;
    const n = new Date();
    if (state.period === 'month') return d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear();
    if (state.period === 'last') { const p = new Date(n.getFullYear(), n.getMonth() - 1, 1); return d.getMonth() === p.getMonth() && d.getFullYear() === p.getFullYear(); }
    if (state.period === 'year') return d.getFullYear() === n.getFullYear();
    if (state.period === '90') return (n - d) / 86400000 <= 90;
    return true;
  }
  function rows() {
    return S.data.expenses.filter((e) => (!state.cat || e.category_id === state.cat) && inPeriod(e.date) && (!state.q || U.matches(state.q, e.description, e.receipt_ref, (S.category(e.category_id) || {}).name, S.truckPlate(e.truck_id))))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }
  function fields() {
    return [
      { name: 'category_id', label: 'Catégorie', type: 'select', required: true, options: [['', '— Choisir —'], ...S.data.expense_categories.map((c) => [c.id, `${c.icon || ''} ${c.name}`])] },
      { name: 'amount', label: 'Montant', type: 'number', required: true, min: 0 },
      { name: 'date', label: 'Date', type: 'date', required: true },
      { name: 'payment_method', label: 'Mode de paiement', type: 'select', options: Object.entries(S.PAY_METHODS).filter(([k]) => k !== 'credit').map(([k, [em, l]]) => [k, `${em} ${l}`]) },
      { name: 'description', label: 'Description', span: 2, required: true, placeholder: 'Plein gasoil, vidange, pièce…' },
      { name: 'truck_id', label: 'Camion concerné', type: 'select', options: [['', '— Aucun —'], ...S.data.trucks.map((t) => [t.id, t.plate])] },
      { name: 'trip_id', label: 'Voyage concerné', type: 'select', options: [['', '— Aucun —'], ...S.data.trips.slice(0, 80).map((t) => [t.id, `${t.trip_number || ''} ${t.departure_location} → ${t.arrival_location}`])] },
      { name: 'receipt_ref', label: 'N° de reçu / facture fournisseur', mono: true },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 },
    ];
  }
  function openExpense(x) {
    if (!S.data.expense_categories.length) { U.toast('Créez d\'abord une catégorie de dépense.', 'warn'); return openCat(); }
    U.formModal({ title: x ? 'Modifier la dépense' : 'Nouvelle dépense', icon: 'receipt', fields: fields(), values: x || { date: U.today(), payment_method: 'cash', category_id: state.cat || '' },
      onSubmit: async (d) => {
        if (!(d.amount > 0)) { U.toast('Le montant doit être supérieur à 0', 'error'); return false; }
        const c = S.category(d.category_id) || {};
        if (x) await S.update('expenses', x.id, d); else await S.insert('expenses', { ...d, created_by: S.user.id });
        await S.log('expense', c.icon || '💸', `Dépense ${x ? 'modifiée' : 'enregistrée'} — ${c.name || ''} : ${d.description} (${U.fmtMoney(d.amount)})`, { plate: d.truck_id ? S.truckPlate(d.truck_id) : null });
        U.toast(x ? 'Dépense mise à jour' : 'Dépense enregistrée', 'success'); App.changed();
      } });
  }
  function openCat(c) {
    const F = [{ name: 'name', label: 'Nom de la catégorie', required: true, span: 2, placeholder: 'Ex. Lavage, Parking, Gardiennage…' }, { name: 'icon', label: 'Icône (emoji)', placeholder: '💰' }, { name: 'color', label: 'Couleur', type: 'color' }];
    U.formModal({ title: c ? 'Modifier la catégorie' : 'Nouvelle catégorie de dépense', icon: 'tag', fields: F, values: c || { icon: '💰', color: '#0E9F6E' },
      after: `<p class="muted" style="margin:4px 0 0;font-size:12.5px">Les catégories vous permettent d'analyser vos coûts dans les rapports.</p>`,
      onSubmit: async (d) => {
        if (S.data.expense_categories.some((x) => x.name.toLowerCase() === d.name.toLowerCase() && (!c || x.id !== c.id))) { U.toast('Cette catégorie existe déjà', 'error'); return false; }
        if (c) await S.update('expense_categories', c.id, d); else { const r = await S.insert('expense_categories', d); state.cat = r.id; }
        U.toast(c ? 'Catégorie modifiée' : 'Catégorie créée', 'success'); App.changed();
      } });
  }
  async function delCat(c) {
    if (!(await U.confirm({ danger: true, title: 'Supprimer la catégorie ?', message: `« ${c.name} » sera supprimée.`, okLabel: 'Supprimer' }))) return;
    if (S.data.expenses.some((e) => e.category_id === c.id)) return U.toast('Catégorie utilisée par des dépenses : impossible de la supprimer.', 'warn');
    try { await S.remove('expense_categories', c.id); state.cat = ''; App.changed(); U.toast('Catégorie supprimée', 'success'); } catch (e) { U.toast(U.errMsg(e), 'error'); }
  }

  function render(root) {
    const list = rows();
    const total = list.reduce((a, e) => a + U.num(e.amount), 0);
    const per = {};
    S.data.expenses.filter((e) => inPeriod(e.date)).forEach((e) => (per[e.category_id] = (per[e.category_id] || 0) + U.num(e.amount)));
    const top = Object.entries(per).sort((a, b) => b[1] - a[1])[0];
    const fuel = S.data.expense_categories.find((c) => /carbur/i.test(c.name));
    const periods = [['month', 'Ce mois'], ['last', 'Mois dernier'], ['90', '90 jours'], ['year', 'Cette année'], ['all', 'Tout']];
    root.innerHTML = `
      ${U.pageHead('receipt', 'Dépenses', 'Carburant, entretien, réparations, achats… et vos propres catégories.', `<button class="btn btn-secondary" data-act="cat-add">${icon('tag')} Nouvelle catégorie</button>`, '#E11D48')}
      <div class="kpis">
        ${U.kpi({ icon: 'receipt', tone: 'rose', label: 'Total sur la période', value: U.fmtMoney(total, { zero: true }), sub: `${list.length} dépense(s)` })}
        ${U.kpi({ icon: 'fuel', tone: 'amber', label: 'Carburant', value: U.fmtMoney(fuel ? per[fuel.id] || 0 : 0, { zero: true }), sub: 'sur la période' })}
        ${U.kpi({ icon: 'tag', tone: 'violet', label: 'Poste principal', value: top ? esc((S.category(top[0]) || {}).name || '—') : '—', sub: top ? U.fmtMoney(top[1]) : '' })}
        ${U.kpi({ icon: 'calendar', tone: 'sky', label: 'Moyenne / jour', value: U.fmtMoney(total / ({ month: new Date().getDate(), last: 30, '90': 90, year: Math.ceil((Date.now() - new Date(new Date().getFullYear(), 0, 1)) / 86400000), all: Math.max(1, U.daysBetween(S.data.expenses.reduce((m, e) => (e.date < m ? e.date : m), U.today()), U.today())) }[state.period] || 30), { zero: true }) })}
      </div>
      <div class="card mb-22">
        <div class="card-head"><h3>${icon('tag')} Catégories</h3><span class="muted" style="font-size:12.5px">Cliquez pour filtrer · double-cliquez pour modifier</span></div>
        <div class="card-body"><div class="chips" style="flex-wrap:wrap">
          <button class="chip${!state.cat ? ' on' : ''}" data-cat="">Toutes</button>
          ${S.data.expense_categories.map((c) => `<button class="chip${state.cat === c.id ? ' on' : ''}" data-cat="${c.id}" style="${state.cat === c.id ? `background:${esc(c.color)};border-color:${esc(c.color)}` : ''}">${esc(c.icon || '')} ${esc(c.name)}<span class="n">${U.fmtMoney(per[c.id] || 0, { zero: true })}</span></button>`).join('')}
          <button class="chip" data-act="cat-add">${icon('plus', 14)} Ajouter</button>
        </div>
        ${state.cat && S.category(state.cat) ? `<div class="row" style="margin-top:12px"><button class="btn btn-ghost btn-sm" data-act="cat-edit">${icon('edit')} Modifier « ${esc(S.category(state.cat).name)} »</button>${S.can('delete') ? `<button class="btn btn-ghost btn-sm" style="color:var(--rose)" data-act="cat-del">${icon('trash')} Supprimer</button>` : ''}</div>` : ''}
        </div>
      </div>
      <div class="card">
        <div class="toolbar">
          <div class="chips">${periods.map(([k, l]) => `<button class="chip${state.period === k ? ' on' : ''}" data-period="${k}">${l}</button>`).join('')}</div>
          <div class="grow"></div>
          <div class="input-icon" style="min-width:200px;flex:1;max-width:280px">${icon('search')}<input class="input" style="min-height:36px" data-q placeholder="Description, reçu, camion…" value="${esc(state.q)}"></div>
        </div>
        <div data-list>${table(list)}</div>
      </div>`;
    root.onclick = (e) => {
      const c = e.target.closest('[data-cat]'); if (c) { state.cat = c.dataset.cat; App.render(); return; }
      const p = e.target.closest('[data-period]'); if (p) { state.period = p.dataset.period; App.render(); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const x = b.dataset.id ? S.expense(b.dataset.id) : null;
      ({ edit: () => openExpense(x), del: () => delExpense(x), add: () => openExpense(null), 'cat-add': () => openCat(null), 'cat-edit': () => openCat(S.category(state.cat)), 'cat-del': () => delCat(S.category(state.cat)) })[b.dataset.act]();
    };
    root.ondblclick = (e) => { const c = e.target.closest('[data-cat]'); if (c && c.dataset.cat) openCat(S.category(c.dataset.cat)); };
    root.querySelector('[data-q]').oninput = U.debounce((e) => { state.q = e.target.value; root.querySelector('[data-list]').innerHTML = table(rows()); }, 200);
  }
  async function delExpense(x) {
    if (!(await U.confirm({ danger: true, title: 'Supprimer cette dépense ?', message: `${x.description || ''} — ${U.fmtMoney(x.amount)}`, okLabel: 'Supprimer' }))) return;
    try { await S.remove('expenses', x.id); await S.log('expense', '🗑️', `Dépense supprimée — ${x.description || ''} (${U.fmtMoney(x.amount)})`); App.changed(); U.toast('Dépense supprimée', 'success'); } catch (e) { U.toast(U.errMsg(e), 'error'); }
  }
  function table(list) {
    if (!list.length) return U.emptyState('receipt', 'Aucune dépense', 'Aucune dépense sur cette période / catégorie.', `<button class="btn btn-primary" data-act="add">${icon('plus')} Nouvelle dépense</button>`);
    const total = list.reduce((a, e) => a + U.num(e.amount), 0);
    return `<div class="table-wrap"><table class="tbl stack-sm"><thead><tr><th>Date</th><th>Catégorie</th><th>Description</th><th>Camion / voyage</th><th>Paiement</th><th class="r">Montant</th><th class="r">Actions</th></tr></thead><tbody>
      ${list.map((e) => { const c = S.category(e.category_id) || {}; const t = S.trip(e.trip_id); return `<tr>
        <td class="first nowrap"><b>${U.fmtDate(e.date)}</b></td>
        <td data-l="Catégorie"><span class="badge plain" style="background:${esc(c.color || '#64748B')}22;color:${esc(c.color || '#64748B')}">${esc(c.icon || '')} ${esc(c.name || '—')}</span></td>
        <td data-l="Description"><div><div class="cell-main">${esc(e.description || '—')}</div><div class="cell-sub">${esc(e.receipt_ref || '')}</div></div></td>
        <td data-l="Camion / voyage">${e.truck_id ? `<span class="plate">${esc(S.truckPlate(e.truck_id))}</span>` : ''} ${t ? `<span class="cell-sub">${esc(t.trip_number || '')}</span>` : ''}${!e.truck_id && !t ? '—' : ''}</td>
        <td data-l="Paiement">${e.payment_method && S.PAY_METHODS[e.payment_method] ? S.PAY_METHODS[e.payment_method].join(' ') : '—'}</td>
        <td data-l="Montant" class="r nowrap" style="font-weight:800">${U.fmtMoney(e.amount)}</td>
        <td class="acts-cell"><div class="acts"><button class="btn btn-secondary btn-icon sm" data-act="edit" data-id="${e.id}" title="Modifier">${icon('edit')}</button>
          ${S.can('delete') ? `<button class="btn btn-soft-danger btn-icon sm" data-act="del" data-id="${e.id}" title="Supprimer">${icon('trash')}</button>` : ''}</div></td></tr>`; }).join('')}
      </tbody><tfoot><tr><td colspan="5">Total (${list.length})</td><td class="r nowrap">${U.fmtMoney(total)}</td><td></td></tr></tfoot></table></div>`;
  }
  function exportExcel() {
    const list = rows();
    U.excel('Depenses', [{ name: 'Dépenses', headers: ['Date', 'Catégorie', 'Description', 'Montant', 'Mode paiement', 'Camion', 'Voyage', 'N° reçu', 'Notes'],
      rows: list.map((e) => [U.fmtDate(e.date), (S.category(e.category_id) || {}).name || '', e.description || '', U.num(e.amount), e.payment_method ? S.PAY_METHODS[e.payment_method][1] : '', e.truck_id ? S.truckPlate(e.truck_id) : '', (S.trip(e.trip_id) || {}).trip_number || '', e.receipt_ref || '', e.notes || '']) },
    { name: 'Par catégorie', headers: ['Catégorie', 'Nombre', 'Total'], rows: S.data.expense_categories.map((c) => { const l = list.filter((e) => e.category_id === c.id); return [c.name, l.length, l.reduce((a, e) => a + U.num(e.amount), 0)]; }).filter((r) => r[1]) }]);
  }
  Pages.expenses = { title: 'Dépenses', icon: 'receipt', render, excel: exportExcel,
    fab: { icon: 'plus', label: 'Ajouter', menu: [{ icon: 'receipt', label: 'Nouvelle dépense', action: () => openExpense(null) }, { icon: 'tag', label: 'Nouvelle catégorie', action: () => openCat(null) }] } };
})();
